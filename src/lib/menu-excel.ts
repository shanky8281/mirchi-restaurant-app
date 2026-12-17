// The menu as an Excel file: download it (Menú → Excel), change prices, names, availability or add dishes in
// Excel, and upload it again to update everything at once. Rows are matched by the ID column; rows without an ID
// are new (or match a dish with the same name in the same category). Dishes not in the file are left as they are.
import { randomUUID } from "node:crypto";
import type mysql from "mysql2/promise";
import { readXlsx, writeXlsx, type Cell, type SheetIn } from "./xlsx";
import { getMenuRoles } from "./pos";

type Conn = Pick<mysql.Connection, "query">;
export type PriceList = { id: string; label: string };

const P = { sheet: "Productos", cat: "Categoría", name: "Producto", desc: "Descripción", note: "Nota para cocina", groups: "Grupos de opciones", del: "Eliminar", id: "ID (no cambiar)" };
const O = { sheet: "Opciones", group: "Grupo", min: "Mínimo", max: "Máximo", name: "Opción", del: "Eliminar", id: "ID (no cambiar)" };
/** The price lists shown in the Excel: Mesa and Delivery (the ones chosen in Menú → Listas). */
export async function priceLists(): Promise<PriceList[]> {
  const roles = await getMenuRoles();
  return [
    roles.mesa ? { id: roles.mesa, label: "Mesa" } : null,
    roles.delivery && roles.delivery !== roles.mesa ? { id: roles.delivery, label: "Delivery" } : null,
  ].filter((x): x is PriceList => !!x);
}

const priceCol = (l: PriceList) => `Precio ${l.label}`;
const availCol = (l: PriceList) => `Disponible ${l.label}`;

async function rows<T>(db: Conn, sql: string, params: unknown[] = []): Promise<T[]> {
  const [r] = await db.query(sql, params);
  return r as T[];
}

type PriceRow = { id: string; menu_id: string; price: number; available: number };

async function loadMenu(db: Conn) {
  const [cats, products, pcats, pprices, groups, pgroups, options, oprices] = await Promise.all([
    rows<{ id: string; name: string }>(db, "SELECT id, name FROM categories ORDER BY sort_index, name"),
    rows<{ id: string; name: string; description: string | null; kitchen_note: string | null; sort_index: number; active: number }>(db,
      "SELECT id, name, description, kitchen_note, sort_index, active FROM products ORDER BY sort_index, name"),
    rows<{ product_id: string; category_id: string }>(db, "SELECT product_id, category_id FROM product_categories"),
    rows<PriceRow>(db, "SELECT product_id AS id, menu_id, price, available FROM product_prices"),
    rows<{ id: string; name: string; min_select: number; max_select: number | null }>(db,
      "SELECT id, name, min_select, max_select FROM modifier_groups WHERE active=1 ORDER BY name"),
    rows<{ product_id: string; group_id: string }>(db, "SELECT product_id, group_id FROM product_modifier_groups ORDER BY sort_index"),
    rows<{ id: string; group_id: string; name: string }>(db,
      "SELECT id, group_id, name FROM modifier_options WHERE active=1 ORDER BY sort_index, name"),
    rows<PriceRow>(db, "SELECT option_id AS id, menu_id, price, available FROM modifier_option_prices"),
  ]);
  const catOf = new Map<string, string>();
  for (const r of pcats) if (!catOf.has(r.product_id)) catOf.set(r.product_id, r.category_id);
  const priceMap = (list: PriceRow[]) => {
    const m = new Map<string, PriceRow>();
    for (const r of list) m.set(`${r.id}:${r.menu_id}`, r);
    return m;
  };
  const groupsOf = new Map<string, string[]>();
  const activeGroups = new Set(groups.map((g) => g.id));
  for (const r of pgroups) if (activeGroups.has(r.group_id)) groupsOf.set(r.product_id, [...(groupsOf.get(r.product_id) ?? []), r.group_id]);
  return { cats, products: products.filter((p) => p.active), allProducts: products, catOf, pprices: priceMap(pprices), groups, groupsOf, options, oprices: priceMap(oprices) };
}

const priceCells = (lists: PriceList[], prices: Map<string, PriceRow>, id: string): Cell[] => lists.flatMap((l) => {
  const p = prices.get(`${id}:${l.id}`);
  return p ? [Number(p.price), p.available ? "SI" : "NO"] : [null, null];
});

function instructions(lists: PriceList[]): SheetIn {
  const L = lists.map((l) => l.label).join(" y ");
  return {
    name: "Instrucciones",
    widths: [110],
    rows: [
      ["Cómo usar este archivo"],
      ["1. Cambia lo que quieras en las hojas Productos y Opciones: nombres, descripciones, precios, disponibilidad o categoría."],
      ["2. Para agregar un plato nuevo, escribe una fila nueva y deja la columna ID vacía. Si la categoría no existe, se crea."],
      ["3. No cambies ni copies la columna ID: así la app sabe qué plato es cada fila."],
      [`4. Precios (${L}): solo el número, sin $ ni puntos (ej. 12990). Si dejas el precio vacío, el plato no se vende en esa lista.`],
      ["5. Disponible: SI o NO (NO = agotado / no se muestra). Vacío = SI."],
      ["6. Grupos de opciones: nombres de los grupos de la hoja Opciones, separados por ; (ej. Nivel de picante; Acompañamiento)."],
      ["7. Eliminar: escribe SI para quitar ese plato u opción del menú."],
      ["8. Los platos que borres del archivo NO se eliminan de la app: solo se cambian las filas que están aquí."],
      ["9. Guarda como Excel (.xlsx) y súbelo en la app: Menú → Excel → Subir Excel. La app muestra los cambios antes de aplicarlos."],
      ["Las fotos no van en el Excel: se cambian en la app, en cada plato."],
    ],
  };
}

/** Builds the menu workbook. With template=true, only the headers and two example rows. */
export async function menuWorkbook(db: Conn, lists: PriceList[], template = false): Promise<Buffer> {
  const pHead = [P.cat, P.name, P.desc, P.note, ...lists.flatMap((l) => [priceCol(l), availCol(l)]), P.groups, P.del, P.id];
  const oHead = [O.group, O.min, O.max, O.name, ...lists.flatMap((l) => [priceCol(l), availCol(l)]), O.del, O.id];
  const pWidths = [24, 34, 50, 26, ...lists.flatMap(() => [14, 14]), 36, 10, 38];
  const oWidths = [30, 10, 10, 32, ...lists.flatMap(() => [14, 14]), 10, 38];
  let pRows: Cell[][], oRows: Cell[][];
  if (template) {
    pRows = [
      ["Entradas", "Samosa (ejemplo)", "2 unidades rellenas de papa y arvejas", "", ...lists.flatMap(() => [4990, "SI"]), "", "", ""],
      ["Platos de fondo", "Pollo Tikka Masala (ejemplo)", "Pollo en salsa cremosa de tomate", "Sin cilantro si lo piden", ...lists.flatMap(() => [12990, "SI"]), "Nivel de picante (ejemplo)", "", ""],
    ];
    oRows = [
      ["Nivel de picante (ejemplo)", 1, 1, "Suave", ...lists.flatMap(() => [0, "SI"]), "", ""],
      ["Nivel de picante (ejemplo)", 1, 1, "Picante", ...lists.flatMap(() => [0, "SI"]), "", ""],
    ];
  } else {
    const m = await loadMenu(db);
    const catName = new Map(m.cats.map((c) => [c.id, c.name]));
    const catOrder = new Map(m.cats.map((c, i) => [c.id, i]));
    const groupName = new Map(m.groups.map((g) => [g.id, g.name]));
    const sorted = [...m.products].sort((a, b) => (catOrder.get(m.catOf.get(a.id) ?? "") ?? 1e9) - (catOrder.get(m.catOf.get(b.id) ?? "") ?? 1e9));
    pRows = sorted.map((p) => [
      catName.get(m.catOf.get(p.id) ?? "") ?? "", p.name, p.description ?? "", p.kitchen_note ?? "",
      ...priceCells(lists, m.pprices, p.id),
      (m.groupsOf.get(p.id) ?? []).map((g) => groupName.get(g)).filter(Boolean).join("; "), "", p.id,
    ]);
    oRows = m.groups.flatMap((g) => m.options.filter((o) => o.group_id === g.id).map((o) => [
      g.name, Number(g.min_select) || 0, g.max_select == null ? null : Number(g.max_select), o.name,
      ...priceCells(lists, m.oprices, o.id), "", o.id,
    ]));
  }
  return writeXlsx([
    { name: P.sheet, rows: [pHead, ...pRows], widths: pWidths },
    { name: O.sheet, rows: [oHead, ...oRows], widths: oWidths },
    instructions(lists),
  ]);
}

/* ---------- import ---------- */

export type ImportSummary = {
  ok: boolean;
  applied: boolean;
  created: string[]; updated: string[]; deleted: string[]; newCategories: string[]; newGroups: string[];
  errors: string[];
  unchanged: number;
};

const norm = (s: string) => s.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ");
const yes = (s: string) => /^(si|sí|s|yes|y|x|1|true|verdadero)$/i.test(s.trim());
const no = (s: string) => /^(no|n|0|false|falso)$/i.test(s.trim());

/** "12990", "$12.990", "12,990", "12990.0" → 12990. Empty → null. Anything else → NaN. */
export function parsePrice(raw: string): number | null {
  const s = raw.replace(/[$\s]/g, "").replace(/clp/i, "");
  if (!s) return null;
  if (/^\d{1,3}([.,]\d{3})+$/.test(s)) return Number(s.replace(/[.,]/g, ""));
  if (/^\d+([.,]\d+)?$/.test(s)) return Math.round(Number(s.replace(",", ".")));
  return NaN;
}

/** Turns a sheet into objects keyed by header, with the Excel row number. Blank rows are skipped. */
function table(sheet: string[][] | undefined) {
  if (!sheet?.length) return null;
  const head = (sheet[0] ?? []).map((h) => norm(h ?? ""));
  return sheet.slice(1).map((r, i) => ({
    line: i + 2,
    get: (col: string) => {
      const k = head.indexOf(norm(col));
      return k < 0 ? "" : String(r[k] ?? "").trim();
    },
    has: (col: string) => head.includes(norm(col)),
    blank: r.every((c) => !String(c ?? "").trim()),
  })).filter((r) => !r.blank);
}

/**
 * Reads the uploaded workbook and applies it inside a transaction. With apply=false, everything is rolled back:
 * the summary says what would change. If any row has an error, nothing is saved.
 */
export async function importMenuWorkbook(conn: mysql.Connection, file: Buffer, lists: PriceList[], apply: boolean): Promise<ImportSummary> {
  const s: ImportSummary = { ok: false, applied: false, created: [], updated: [], deleted: [], newCategories: [], newGroups: [], errors: [], unchanged: 0 };
  let book: Map<string, string[][]>;
  try {
    book = readXlsx(file);
  } catch (e) {
    s.errors.push((e as Error).message);
    return s;
  }
  const findSheet = (name: string) => [...book.entries()].find(([k]) => norm(k) === norm(name))?.[1];
  const pTable = table(findSheet(P.sheet) ?? (book.size === 1 ? [...book.values()][0] : undefined));
  const oTable = table(findSheet(O.sheet));
  if (!pTable && !oTable) {
    s.errors.push(`No encontré las hojas "${P.sheet}" ni "${O.sheet}". Usa el archivo descargado de la app o la plantilla.`);
    return s;
  }
  if (pTable?.length && !pTable[0].has(P.name)) s.errors.push(`La hoja ${P.sheet} necesita la columna "${P.name}".`);
  if (oTable?.length && !oTable[0].has(O.name)) s.errors.push(`La hoja ${O.sheet} necesita la columna "${O.name}".`);
  if (s.errors.length) return s;

  await conn.beginTransaction();
  try {
    const m = await loadMenu(conn);
    const q = (sql: string, params: unknown[] = []) => conn.query(sql, params);

    /* categories by name (created on first use) */
    const catByName = new Map(m.cats.map((c) => [norm(c.name), c.id]));
    let catSort = Number((await rows<{ n: number }>(conn, "SELECT COALESCE(MAX(sort_index),0)+1 AS n FROM categories"))[0].n);
    const categoryId = async (name: string) => {
      const found = catByName.get(norm(name));
      if (found) return found;
      const id = randomUUID();
      await q("INSERT INTO categories (id, name, sort_index, local_edit) VALUES (?,?,?,1)", [id, name.trim(), catSort++]);
      catByName.set(norm(name), id);
      s.newCategories.push(name.trim());
      return id;
    };

    /* groups by name (created on first use from the Opciones sheet) */
    const groupById = new Map(m.groups.map((g) => [g.id, g]));
    const groupByName = new Map<string, string>();
    for (const g of m.groups) if (!groupByName.has(norm(g.name))) groupByName.set(norm(g.name), g.id);

    /* prices: one function for dishes and options */
    const readPrices = (r: NonNullable<typeof pTable>[number], what: string) => {
      const out: { menuId: string; price: number | null; available: boolean }[] = [];
      for (const l of lists) {
        if (!r.has(priceCol(l))) continue;
        const price = parsePrice(r.get(priceCol(l)));
        if (Number.isNaN(price) || (price != null && price < 0)) {
          s.errors.push(`${what}, fila ${r.line}: el precio ${l.label} "${r.get(priceCol(l))}" no es un número.`);
          continue;
        }
        const av = r.get(availCol(l));
        if (av && !yes(av) && !no(av)) s.errors.push(`${what}, fila ${r.line}: Disponible ${l.label} debe ser SI o NO (dice "${av}").`);
        out.push({ menuId: l.id, price, available: !no(av) });
      }
      return out;
    };
    const writePrices = async (table: "product_prices" | "modifier_option_prices", key: "product_id" | "option_id", id: string,
      current: Map<string, PriceRow>, prices: ReturnType<typeof readPrices>) => {
      const what: string[] = [];
      const label = (menuId: string) => lists.find((l) => l.id === menuId)?.label ?? "";
      for (const p of prices) {
        const old = current.get(`${id}:${p.menuId}`);
        if (p.price == null) {
          // empty price: not sold in this list (the old price is kept, hidden)
          if (old && old.available) { await q(`UPDATE ${table} SET available=0 WHERE ${key}=? AND menu_id=?`, [id, p.menuId]); what.push(`sin precio ${label(p.menuId)}`); }
          continue;
        }
        if (old && Number(old.price) === p.price && !!old.available === p.available) continue;
        await q(`INSERT INTO ${table} (${key}, menu_id, price, available) VALUES (?,?,?,?)
          ON DUPLICATE KEY UPDATE price=VALUES(price), available=VALUES(available)`, [id, p.menuId, p.price, p.available ? 1 : 0]);
        if (!old || Number(old.price) !== p.price) what.push(`${label(p.menuId)} ${old ? `$${Number(old.price)} → ` : ""}$${p.price}`);
        if (old && !!old.available !== p.available) what.push(`${label(p.menuId)} ${p.available ? "disponible" : "agotado"}`);
      }
      return what;
    };

    /* ---------- Opciones first, so new groups can be used by dishes ---------- */
    const optionById = new Map(m.options.map((o) => [o.id, o]));
    const optionSort = new Map<string, number>();
    const groupLimitsDone = new Set<string>();
    for (const r of oTable ?? []) {
      const name = r.get(O.name), groupName = r.get(O.group), id = r.get(O.id);
      const label = `Opciones, fila ${r.line}`;
      const old = id ? optionById.get(id) : undefined;
      if (id && !old) { s.errors.push(`${label}: no existe una opción con ese ID (¿se copió la fila? deja el ID vacío para una opción nueva).`); continue; }
      if (yes(r.get(O.del))) {
        if (old) { await q("UPDATE modifier_options SET active=0, local_edit=1 WHERE id=?", [old.id]); s.deleted.push(`Opción ${old.name}`); }
        continue;
      }
      if (!name) { s.errors.push(`${label}: falta el nombre de la opción.`); continue; }
      if (!groupName && !old) { s.errors.push(`${label}: falta el grupo de "${name}".`); continue; }
      // group
      let groupId = groupName ? groupByName.get(norm(groupName)) : old!.group_id;
      if (old && groupName && norm(groupById.get(old.group_id)?.name ?? "") === norm(groupName)) groupId = old.group_id;
      const minRaw = r.get(O.min), maxRaw = r.get(O.max);
      const min = minRaw ? Number(minRaw) : 0, max = maxRaw ? Number(maxRaw) : null;
      if (!Number.isInteger(min) || min < 0 || (max != null && (!Number.isInteger(max) || max < 0))) { s.errors.push(`${label}: Mínimo y Máximo deben ser números enteros.`); continue; }
      if (max != null && max > 0 && min > max) { s.errors.push(`${label}: el mínimo no puede ser mayor que el máximo.`); continue; }
      const maxDb = max == null || max <= 0 ? null : max;
      if (!groupId) {
        groupId = randomUUID();
        await q("INSERT INTO modifier_groups (id, name, min_select, max_select, optional, local_edit, active) VALUES (?,?,?,?,?,1,1)",
          [groupId, groupName.trim(), min, maxDb, min === 0 ? 1 : 0]);
        groupById.set(groupId, { id: groupId, name: groupName.trim(), min_select: min, max_select: maxDb });
        groupByName.set(norm(groupName), groupId);
        groupLimitsDone.add(groupId);
        s.newGroups.push(groupName.trim());
      } else if (!groupLimitsDone.has(groupId) && (r.has(O.min) || r.has(O.max))) {
        groupLimitsDone.add(groupId);
        const g = groupById.get(groupId)!;
        if (Number(g.min_select) !== min || (g.max_select == null ? null : Number(g.max_select)) !== maxDb) {
          await q("UPDATE modifier_groups SET min_select=?, max_select=?, optional=?, local_edit=1 WHERE id=?", [min, maxDb, min === 0 ? 1 : 0, groupId]);
          s.updated.push(`Grupo ${g.name}: mínimo ${min}, máximo ${maxDb ?? "sin límite"}`);
        }
      }
      const prices = readPrices(r, "Opciones");
      // a new row with the same name in the same group updates that option (no duplicates)
      const same = !old ? m.options.find((o) => o.group_id === groupId && norm(o.name) === norm(name)) : undefined;
      if (same) {
        if (same.name !== name) await q("UPDATE modifier_options SET name=?, local_edit=1 WHERE id=?", [name, same.id]);
        const what = await writePrices("modifier_option_prices", "option_id", same.id, m.oprices, prices);
        if (same.name !== name) what.unshift("nombre");
        if (what.length) s.updated.push(`Opción ${name}: ${what.join(", ")}`); else s.unchanged++;
        continue;
      }
      if (old) {
        const what: string[] = [];
        if (old.name !== name || old.group_id !== groupId) {
          await q("UPDATE modifier_options SET name=?, group_id=?, local_edit=1 WHERE id=?", [name, groupId, old.id]);
          if (old.name !== name) what.push(`nombre (antes ${old.name})`);
          if (old.group_id !== groupId) what.push(`pasa al grupo ${groupById.get(groupId)?.name}`);
        }
        what.push(...await writePrices("modifier_option_prices", "option_id", old.id, m.oprices, prices));
        if (what.length) s.updated.push(`Opción ${name}: ${what.join(", ")}`); else s.unchanged++;
      } else {
        const newId = randomUUID();
        if (!optionSort.has(groupId)) {
          const [[x]] = await conn.query("SELECT COALESCE(MAX(sort_index),0) AS n FROM modifier_options WHERE group_id=?", [groupId]) as unknown as [[{ n: number }]];
          optionSort.set(groupId, Number(x.n));
        }
        optionSort.set(groupId, optionSort.get(groupId)! + 1);
        await q("INSERT INTO modifier_options (id, group_id, name, max_qty, sort_index, local_edit, active) VALUES (?,?,?,1,?,1,1)",
          [newId, groupId, name, optionSort.get(groupId)]);
        await writePrices("modifier_option_prices", "option_id", newId, new Map(), prices);
        m.options.push({ id: newId, group_id: groupId, name });
        s.created.push(`Opción ${name} (${groupById.get(groupId)?.name})`);
      }
    }

    /* ---------- Productos ---------- */
    const productById = new Map(m.allProducts.map((p) => [p.id, p]));
    const groupNameOf = (gid: string) => groupById.get(gid)?.name ?? "";
    let sort = Math.max(0, ...m.products.map((p) => Number(p.sort_index) || 0));
    for (const r of pTable ?? []) {
      const name = r.get(P.name), id = r.get(P.id), catName = r.get(P.cat);
      const label = `Productos, fila ${r.line}`;
      let old = id ? productById.get(id) : undefined;
      if (id && !old) { s.errors.push(`${label}: no existe un plato con ese ID (¿se copió la fila? deja el ID vacío para un plato nuevo).`); continue; }
      if (yes(r.get(P.del))) {
        if (old?.active) { await q("UPDATE products SET active=0, local_edit=1 WHERE id=?", [old.id]); s.deleted.push(old.name); }
        continue;
      }
      if (old && !old.active) {
        // a dish removed earlier is back in the file: put it back on the menu
        await q("UPDATE products SET active=1, local_edit=1 WHERE id=?", [old.id]);
        s.created.push(`${name || old.name} (vuelve al menú)`);
      }
      if (!name) { s.errors.push(`${label}: falta el nombre del producto.`); continue; }
      if (!catName && !old) { s.errors.push(`${label}: falta la categoría de "${name}".`); continue; }
      const catId = catName ? await categoryId(catName) : m.catOf.get(old!.id) ?? "";
      // a new row with the same name and category as an existing dish updates that dish (no duplicates)
      const restored = !!old && !old.active;
      if (!old) old = m.products.find((p) => norm(p.name) === norm(name) && m.catOf.get(p.id) === catId);
      const prices = readPrices(r, "Productos");
      // choice groups: only changed when the text differs from what the dish has now
      let groupIds: string[] | null = null;
      if (r.has(P.groups)) {
        const text = r.get(P.groups);
        const current = (old ? m.groupsOf.get(old.id) ?? [] : []).map(groupNameOf);
        const wanted = text.split(/[;\n]/).map((x) => x.trim()).filter(Boolean);
        if (wanted.map(norm).join(";") !== current.map(norm).join(";")) {
          groupIds = [];
          for (const g of wanted) {
            const gid = groupByName.get(norm(g));
            if (!gid) s.errors.push(`${label}: el grupo de opciones "${g}" no existe. Agrégalo en la hoja Opciones.`);
            else if (!groupIds.includes(gid)) groupIds.push(gid);
          }
        }
      }
      const desc = r.has(P.desc) ? r.get(P.desc) || null : old?.description ?? null;
      const note = r.has(P.note) ? r.get(P.note) || null : old?.kitchen_note ?? null;
      let pid: string;
      const what: string[] = [];
      if (old) {
        pid = old.id;
        if (old.name !== name || (old.description ?? null) !== desc || (old.kitchen_note ?? null) !== note) {
          await q("UPDATE products SET name=?, description=?, kitchen_note=?, local_edit=1 WHERE id=?", [name, desc, note, pid]);
          if (old.name !== name) what.push(`nombre (antes ${old.name})`);
          if ((old.description ?? null) !== desc) what.push("descripción");
          if ((old.kitchen_note ?? null) !== note) what.push("nota para cocina");
        }
        if (catId && m.catOf.get(pid) !== catId) {
          await q("DELETE FROM product_categories WHERE product_id=?", [pid]);
          await q("INSERT INTO product_categories (product_id, category_id) VALUES (?,?)", [pid, catId]);
          what.push(`pasa a ${catName}`);
        }
      } else {
        pid = randomUUID();
        await q("INSERT INTO products (id, name, description, kitchen_note, sort_index, active, local_edit) VALUES (?,?,?,?,?,1,1)", [pid, name, desc, note, ++sort]);
        await q("INSERT INTO product_categories (product_id, category_id) VALUES (?,?)", [pid, catId]);
        m.catOf.set(pid, catId);
        m.products.push({ id: pid, name, description: desc, kitchen_note: note, sort_index: sort, active: 1 });
      }
      what.push(...await writePrices("product_prices", "product_id", pid, old ? m.pprices : new Map(), prices));
      if (groupIds) {
        await q("DELETE FROM product_modifier_groups WHERE product_id=?", [pid]);
        for (let i = 0; i < groupIds.length; i++) await q("INSERT IGNORE INTO product_modifier_groups (product_id, group_id, sort_index) VALUES (?,?,?)", [pid, groupIds[i], i]);
        what.push("grupos de opciones");
      }
      if (!old) s.created.push(name);
      else if (restored) continue;
      else if (what.length) { await q("UPDATE products SET local_edit=1 WHERE id=?", [pid]); s.updated.push(`${name}: ${what.join(", ")}`); }
      else s.unchanged++;
    }

    s.ok = s.errors.length === 0;
    if (apply && s.ok) { await conn.commit(); s.applied = true; } else await conn.rollback();
  } catch (e) {
    await conn.rollback().catch(() => {});
    s.errors.push((e as Error).message);
    s.ok = false;
  }
  return s;
}
