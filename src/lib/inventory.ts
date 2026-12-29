import "server-only";
import { createHash, randomUUID } from "node:crypto";
import type { PoolConnection } from "mysql2/promise";
import { isDeliveryFee } from "./bill";
import { BRAND } from "./brand";
import { STOCK_HOME, isUnit, optionStockKey, stockKey, type RecipeKind, type RecipeRow, type StockData, type StockMove, type StockRow, type Unit } from "./inventory-rules";
import { seedIngredients, seedRecipes } from "./inventory-seed";
import { db, getSetting, q } from "./pos";
import { callSister, sisterReady } from "./sister";

/**
 * One inventory for both restaurants, kept in the database of STOCK_HOME (Casa Aji). Every operation is a StockOp: that
 * app runs it directly, and the other one sends it through the signed calls between the two apps (src/lib/sister.ts).
 *
 * - Projected stock: a starting amount (base) plus purchases, minus waste, minus the recipe of every dish sent to the
 *   kitchen. The app that has the bill reports the dishes (pushStock), again and again until the inventory confirms, and
 *   each dish counts once. Only moves after the base count, so a sale reported late never spoils a newer count.
 * - Manual inventory: what the chefs count. The first count of an ingredient is its base; later ones are kept next to the
 *   projection, to see the difference, until someone decides to start again from the count ("base").
 */

const HOME = BRAND.key === STOCK_HOME;

/** A problem the person can read and fix. */
export class StockError extends Error {}

type Who = { brand: string; by: string };
type Sale = { id: string; brand: string; name: string; qty: number; options: { name: string; qty: number }[]; at: number; /** Cancelled before anyone cooked it */ gone: boolean };
type MenuItem = { kind: RecipeKind; id: string; name: string; category: string | null };
export type IngredientInput = { id: string | null; name: string; nameEn: string; category: string; unit: Unit; min: number | null };
export type StockOp =
  | { do: "list"; recipes: boolean }
  | { do: "sales"; items: Sale[] }
  | { do: "menu"; brand: string; items: MenuItem[] }
  | { do: "count"; who: Who; items: { id: string; qty: number }[] }
  | { do: "base"; id: string }
  | { do: "move"; who: Who; id: string; kind: "in" | "waste"; qty: number; note: string }
  | { do: "undoMove"; id: string }
  | { do: "moves"; id: string }
  | { do: "ingredient"; input: IngredientInput }
  | { do: "removeIngredient"; id: string }
  | { do: "recipe"; who: Who; kind: RecipeKind; key: string; name: string; lines: { id: string; qty: number }[] };

/** Runs an operation where the inventory lives. */
export async function stock<T = unknown>(op: StockOp, timeout = 8000): Promise<T> {
  if (HOME) return (await run(op)) as T;
  if (!sisterReady()) throw new Error("El inventario todavía no está conectado con la otra app.");
  const r = await callSister<{ result?: T; error?: string }>({ op: "stock", stock: op }, timeout);
  if (r.error) throw new StockError(r.error);
  return r.result as T;
}

/** Asked by the other app. */
export async function stockForSister(op: StockOp): Promise<{ result?: unknown; error?: string }> {
  if (!HOME) return { error: "El inventario se guarda en la otra app." };
  try { return { result: (await run(op)) ?? null }; }
  catch (e) { if (e instanceof StockError) return { error: e.message }; throw e; }
}

async function run(op: StockOp): Promise<unknown> {
  await seedInventory();
  switch (op.do) {
    case "list": return list(op.recipes);
    case "sales": return saveSales(op.items);
    case "menu": return saveMenu(op.brand, op.items);
    case "count": return saveCount(op.who, op.items);
    case "base": return startFromCount(op.id);
    case "move": return addMove(op);
    case "undoMove": return undoMove(op.id);
    case "moves": return moves(op.id);
    case "ingredient": return saveIngredient(op.input);
    case "removeIngredient": return removeIngredient(op.id);
    case "recipe": return saveRecipe(op);
  }
}

// ───────── First ingredients and recipes ─────────
let seeded: Promise<void> | null = null;
function seedInventory() {
  seeded ??= (async () => {
    if (await getSetting("inventory_seed_v1")) return;
    const ingredients = seedIngredients().map((i, n) => [i.key, i.name, i.nameEn, i.category, i.unit, n]);
    const recipes = seedRecipes().map((r) => ({ ...r, key: keyOf(r) }));
    // INSERT IGNORE: the same thing twice is harmless when two processes start at once
    await db().query("INSERT IGNORE INTO inv_ingredients (id, name, name_en, category, unit, sort_index) VALUES ?", [ingredients]);
    const lines = recipes.flatMap((r) => r.lines.map(([id, qty]) => [r.kind, r.key, id, qty]));
    for (let i = 0; i < lines.length; i += 500) await db().query("INSERT IGNORE INTO inv_recipe_lines (kind, rkey, ingredient_id, qty) VALUES ?", [lines.slice(i, i + 500)]);
    await db().query("INSERT IGNORE INTO inv_recipes (kind, rkey, name, approx) VALUES ?", [recipes.map((r) => [r.kind, r.key, r.name, 1])]);
    await db().query("INSERT IGNORE INTO settings (k, v) VALUES ('inventory_seed_v1', NOW())");
  })().catch((e) => { seeded = null; throw e; });
  return seeded;
}

const keyOf = (x: { kind: RecipeKind; name: string }) => (x.kind === "option" ? optionStockKey(x.name) : stockKey(x.name));

async function transaction<T>(fn: (c: PoolConnection) => Promise<T>): Promise<T> {
  const c = await db().getConnection();
  try { await c.beginTransaction(); const r = await fn(c); await c.commit(); return r; }
  catch (e) { await c.rollback(); throw e; }
  finally { c.release(); }
}
const rows = async <T>(c: PoolConnection, sql: string, params: unknown[]) => ((await c.query(sql, params)) as unknown as [T[]])[0];

// ───────── Sales → ingredients ─────────
type Missing = { kind: RecipeKind; name: string };
type SaleRow = { id: string; brand: string; name: string; qty: number; options: { name: string; qty: number }[]; at: number };

/** Writes what a dish used, replacing what was written for it before. Returns the names without a recipe. */
async function deduct(c: PoolConnection, s: SaleRow): Promise<Missing[]> {
  const wanted = [{ kind: "dish" as RecipeKind, key: stockKey(s.name), name: s.name, times: s.qty },
    ...s.options.map((o) => ({ kind: "option" as RecipeKind, key: optionStockKey(o.name), name: o.name, times: s.qty * o.qty }))];
  const keys = [...new Set(wanted.map((w) => w.key))];
  const known = new Set((await rows<{ kind: string; rkey: string }>(c, "SELECT kind, rkey FROM inv_recipes WHERE rkey IN (?)", [keys])).map((r) => `${r.kind}:${r.rkey}`));
  const lines = await rows<{ kind: string; rkey: string; ingredient_id: string; qty: string }>(c, "SELECT kind, rkey, ingredient_id, qty FROM inv_recipe_lines WHERE rkey IN (?)", [keys]);
  const used = new Map<string, number>(), missing: Missing[] = [];
  for (const w of wanted) {
    // A drink chosen in a promo uses the recipe of that drink on the menu
    const kind = known.has(`${w.kind}:${w.key}`) ? w.kind : w.kind === "option" && known.has(`dish:${w.key}`) ? "dish" : null;
    if (!kind) { missing.push({ kind: w.kind, name: w.name }); continue; }
    for (const l of lines) if (l.kind === kind && l.rkey === w.key) used.set(l.ingredient_id, (used.get(l.ingredient_id) ?? 0) + Number(l.qty) * w.times);
  }
  await c.query("DELETE FROM inv_moves WHERE ref=? AND kind='sale'", [s.id]);
  const out = [...used].filter(([, n]) => n > 0);
  if (out.length) await c.query(`INSERT INTO inv_moves (id, ingredient_id, kind, qty, brand, ref, at) VALUES ${out.map(() => "(?,?,'sale',?,?,?,FROM_UNIXTIME(?))").join(",")}`,
    out.flatMap(([id, n]) => [randomUUID(), id, -Math.round(n * 100) / 100, s.brand, s.id, s.at]));
  return missing;
}

async function saveSales(items: Sale[]) {
  for (const s of items) await transaction(async (c) => {
    if (s.gone) {
      await c.query("UPDATE inv_sales SET returned=1 WHERE id=?", [s.id]);
      await c.query("DELETE FROM inv_moves WHERE ref=? AND kind='sale'", [s.id]);
      return;
    }
    const [r] = await c.query("INSERT IGNORE INTO inv_sales (id, brand, name, qty, options, sold_at) VALUES (?,?,?,?,?,FROM_UNIXTIME(?))",
      [s.id, s.brand, s.name, s.qty, JSON.stringify(s.options), s.at]) as unknown as [{ affectedRows: number }];
    if (!r.affectedRows) return; // already counted
    const missing = await deduct(c, s);
    if (missing.length) await c.query("UPDATE inv_sales SET missing=? WHERE id=?", [JSON.stringify(missing), s.id]);
  });
  void tidy();
  return true;
}

let tidied = 0;
/** Sales older than 60 days are added into the base and their detail is deleted, so the inventory stays fast. */
async function tidy() {
  if (Date.now() - tidied < 24 * 3600_000) return;
  tidied = Date.now();
  try {
    const until = Math.floor(Date.now() / 1000) - 60 * 86400;
    await db().query(`UPDATE inv_ingredients i SET i.base_qty=i.base_qty + (SELECT COALESCE(SUM(m.qty),0) FROM inv_moves m WHERE m.ingredient_id=i.id AND m.at > i.base_at AND m.at <= FROM_UNIXTIME(?)), i.base_at=FROM_UNIXTIME(?)
      WHERE i.base_at < FROM_UNIXTIME(?)`, [until, until, until]);
    await db().query("DELETE FROM inv_moves WHERE kind='sale' AND at <= FROM_UNIXTIME(?)", [until]);
    await db().query("DELETE FROM inv_sales WHERE sold_at <= FROM_UNIXTIME(?)", [until]);
  } catch (e) { console.error("inventory tidy", (e as Error).message); }
}

/** Menu of one restaurant. A renamed dish takes its recipe along (the old name keeps it too: the other restaurant may use it). */
async function saveMenu(brand: string, items: MenuItem[]) {
  await transaction(async (c) => {
    const old = new Map((await rows<{ kind: string; item_id: string; rkey: string }>(c, "SELECT kind, item_id, rkey FROM inv_dishes WHERE brand=?", [brand])).map((r) => [`${r.kind}:${r.item_id}`, r.rkey]));
    const now = items.map((i) => ({ ...i, key: keyOf(i) }));
    for (const i of now) {
      const before = old.get(`${i.kind}:${i.id}`);
      if (!before || before === i.key) continue;
      const [r] = await c.query("INSERT IGNORE INTO inv_recipes (kind, rkey, name, approx, updated_by, updated_at) SELECT kind, ?, ?, approx, updated_by, updated_at FROM inv_recipes WHERE kind=? AND rkey=?",
        [i.key, i.name, i.kind, before]) as unknown as [{ affectedRows: number }];
      if (r.affectedRows) await c.query("INSERT IGNORE INTO inv_recipe_lines (kind, rkey, ingredient_id, qty) SELECT kind, ?, ingredient_id, qty FROM inv_recipe_lines WHERE kind=? AND rkey=?", [i.key, i.kind, before]);
    }
    await c.query("DELETE FROM inv_dishes WHERE brand=?", [brand]);
    for (let i = 0; i < now.length; i += 500)
      await c.query("INSERT IGNORE INTO inv_dishes (brand, kind, item_id, rkey, name, category) VALUES ?", [now.slice(i, i + 500).map((x) => [brand, x.kind, x.id, x.key, x.name, x.category])]);
  });
  return true;
}

// ───────── Counting, purchases and waste ─────────
const PROJECTED = "i.base_qty + (SELECT COALESCE(SUM(m.qty),0) FROM inv_moves m WHERE m.ingredient_id=i.id AND m.at > i.base_at)";
const cleanQty = (n: unknown) => {
  const v = Math.round(Number(n) * 100) / 100;
  if (!Number.isFinite(v) || v < 0 || v > 9_999_999) throw new StockError("Revisa la cantidad.");
  return v;
};
const text = (s: unknown, max: number) => String(s ?? "").trim().replace(/\s+/g, " ").slice(0, max);

async function saveCount(who: Who, items: { id: string; qty: number }[]) {
  if (!items.length) throw new StockError("Anota al menos un ingrediente.");
  await transaction(async (c) => {
    const [{ now }] = await rows<{ now: Date }>(c, "SELECT NOW() AS now", []);
    for (const x of items.slice(0, 1000)) {
      const qty = cleanQty(x.qty);
      const [i] = await rows<{ projected: string | null }>(c, `SELECT ${PROJECTED} AS projected FROM inv_ingredients i WHERE i.id=? AND i.active=1 FOR UPDATE`, [x.id]);
      if (!i) continue;
      await c.query("INSERT INTO inv_counts (id, ingredient_id, qty, expected, brand, staff_name, at) VALUES (?,?,?,?,?,?,?)", [randomUUID(), x.id, qty, i.projected, who.brand, who.by, now]);
      if (i.projected == null) await c.query("UPDATE inv_ingredients SET base_qty=?, base_at=? WHERE id=?", [qty, now, x.id]);
    }
  });
  return true;
}

/** The projection starts again from the last hand count (what was sold after it is still deducted). */
async function startFromCount(id: string) {
  const [n] = await q<{ qty: string; at: Date }>("SELECT qty, at FROM inv_counts WHERE ingredient_id=? ORDER BY seq DESC LIMIT 1", [id]);
  if (!n) throw new StockError("Todavía no hay un conteo de este ingrediente.");
  await db().query("UPDATE inv_ingredients SET base_qty=?, base_at=? WHERE id=?", [n.qty, n.at, id]);
  return true;
}

async function addMove(op: Extract<StockOp, { do: "move" }>) {
  const qty = cleanQty(op.qty);
  if (!qty) throw new StockError("Revisa la cantidad.");
  if (op.kind !== "in" && op.kind !== "waste") throw new StockError("Revisa la cantidad.");
  const [i] = await q("SELECT id FROM inv_ingredients WHERE id=? AND active=1", [op.id]);
  if (!i) throw new StockError("Ese ingrediente ya no existe.");
  await db().query("INSERT INTO inv_moves (id, ingredient_id, kind, qty, brand, note, staff_name, at) VALUES (?,?,?,?,?,?,?,NOW())",
    [randomUUID(), op.id, op.kind, op.kind === "in" ? qty : -qty, op.who.brand, text(op.note, 200) || null, op.who.by]);
  return true;
}

async function undoMove(id: string) {
  await db().query("DELETE FROM inv_moves WHERE id=? AND kind IN ('in','waste')", [id]);
  return true;
}

async function moves(id: string): Promise<StockMove[]> {
  return (await q<{ id: string; kind: string; qty: string; brand: string; note: string | null; staff_name: string | null; at: Date }>(`
    SELECT m.id, m.kind, m.qty, m.brand, IF(m.kind='sale', CONCAT(s.qty, '× ', s.name), m.note) AS note, m.staff_name, m.at
    FROM inv_moves m LEFT JOIN inv_sales s ON s.id=m.ref WHERE m.ingredient_id=? ORDER BY m.at DESC, m.id LIMIT 40`, [id]))
    .map((m) => ({ id: m.id, kind: m.kind, qty: Number(m.qty), brand: m.brand, note: m.note, by: m.staff_name, at: new Date(m.at).toISOString() }));
}

// ───────── Ingredients and recipes ─────────
async function saveIngredient(x: IngredientInput) {
  const name = text(x.name, 120), nameEn = text(x.nameEn, 120) || null, category = text(x.category, 60) || "Otros";
  const min = x.min == null ? null : cleanQty(x.min);
  if (!name) throw new StockError("Escribe el nombre del ingrediente.");
  if (!isUnit(x.unit)) throw new StockError("Elige cómo se mide.");
  const [same] = await q<{ id: string; active: number; unit: string }>("SELECT id, active, unit FROM inv_ingredients WHERE name=? AND id<>? ORDER BY active DESC LIMIT 1", [name, x.id ?? ""]);
  if (same?.active) throw new StockError("Ya existe un ingrediente con ese nombre.");
  // The unit of an ingredient never changes: its recipes and counts are written in it
  if (x.id) await db().query("UPDATE inv_ingredients SET name=?, name_en=?, category=?, min_qty=? WHERE id=?", [name, nameEn, category, min, x.id]);
  else if (same && same.unit === x.unit) await db().query("UPDATE inv_ingredients SET active=1, name_en=?, category=?, min_qty=? WHERE id=?", [nameEn, category, min, same.id]);
  else await db().query("INSERT INTO inv_ingredients (id, name, name_en, category, unit, min_qty, sort_index) VALUES (?,?,?,?,?,?,9999)", [randomUUID(), name, nameEn, category, x.unit, min]);
  return true;
}

async function removeIngredient(id: string) {
  const used = await q<{ name: string }>("SELECT r.name FROM inv_recipe_lines l JOIN inv_recipes r ON r.kind=l.kind AND r.rkey=l.rkey WHERE l.ingredient_id=? ORDER BY r.name LIMIT 4", [id]);
  if (used.length) throw new StockError(`Todavía está en recetas: ${used.slice(0, 3).map((u) => u.name).join(", ")}${used.length > 3 ? "…" : ""}. Sácalo de ahí primero.`);
  await db().query("UPDATE inv_ingredients SET active=0 WHERE id=?", [id]);
  return true;
}

async function saveRecipe(op: Extract<StockOp, { do: "recipe" }>) {
  const kind: RecipeKind = op.kind === "option" ? "option" : "dish", key = stockKey(op.key), name = text(op.name, 255);
  if (!key || !name) throw new StockError("Ese plato ya no existe.");
  const lines = new Map<string, number>();
  for (const l of op.lines) { const n = cleanQty(l.qty); if (n) lines.set(l.id, (lines.get(l.id) ?? 0) + n); }
  if (lines.size) {
    const found = await q("SELECT id FROM inv_ingredients WHERE id IN (?)", [[...lines.keys()]]);
    if (found.length !== lines.size) throw new StockError("Ese ingrediente ya no existe.");
  }
  await transaction(async (c) => {
    await c.query("INSERT INTO inv_recipes (kind, rkey, name, approx, updated_by, updated_at) VALUES (?,?,?,0,?,NOW()) ON DUPLICATE KEY UPDATE approx=0, updated_by=VALUES(updated_by), updated_at=NOW()", [kind, key, name, op.who.by]);
    await c.query("DELETE FROM inv_recipe_lines WHERE kind=? AND rkey=?", [kind, key]);
    if (lines.size) await c.query("INSERT INTO inv_recipe_lines (kind, rkey, ingredient_id, qty) VALUES ?", [[...lines].map(([id, n]) => [kind, key, id, n])]);
    // What was sold while it had no recipe is deducted now
    const waiting = await rows<{ id: string; brand: string; name: string; qty: number; options: string; missing: string; at: number }>(c,
      "SELECT id, brand, name, qty, options, missing, UNIX_TIMESTAMP(sold_at) AS at FROM inv_sales WHERE missing IS NOT NULL AND returned=0 FOR UPDATE", []);
    for (const s of waiting) {
      if (!(JSON.parse(s.missing) as Missing[]).some((m) => keyOf(m) === key)) continue;
      const missing = await deduct(c, { ...s, options: JSON.parse(s.options), at: Number(s.at) });
      await c.query("UPDATE inv_sales SET missing=? WHERE id=?", [missing.length ? JSON.stringify(missing) : null, s.id]);
    }
  });
  return true;
}

// ───────── What the screens show ─────────
async function list(withRecipes: boolean): Promise<StockData> {
  const [ingredients, used, counts, startedAt] = await Promise.all([
    q<{ id: string; name: string; name_en: string | null; category: string; unit: Unit; min_qty: string | null; base_at: Date | null; projected: string | null }>(
      `SELECT i.id, i.name, i.name_en, i.category, i.unit, i.min_qty, i.base_at, ${PROJECTED} AS projected FROM inv_ingredients i WHERE i.active=1 ORDER BY i.sort_index, i.name`),
    q<{ ingredient_id: string; n: string }>("SELECT ingredient_id, -SUM(qty) AS n FROM inv_moves WHERE kind='sale' AND at >= NOW() - INTERVAL 7 DAY GROUP BY ingredient_id"),
    q<{ ingredient_id: string; qty: string; expected: string | null; staff_name: string | null; at: Date }>(
      "SELECT c.ingredient_id, c.qty, c.expected, c.staff_name, c.at FROM inv_counts c JOIN (SELECT ingredient_id, MAX(seq) AS seq FROM inv_counts GROUP BY ingredient_id) x ON x.seq=c.seq"),
    getSetting("stock_since"),
  ]);
  const use = new Map(used.map((u) => [u.ingredient_id, Number(u.n)])), last = new Map(counts.map((c) => [c.ingredient_id, c]));
  const list = ingredients.map((i): StockRow => {
    const c = last.get(i.id);
    return {
      id: i.id, name: i.name, nameEn: i.name_en, category: i.category, unit: i.unit, min: i.min_qty == null ? null : Number(i.min_qty),
      projected: i.projected == null ? null : Number(i.projected), used7: use.get(i.id) ?? 0,
      count: c ? { qty: Number(c.qty), expected: c.expected == null ? null : Number(c.expected), at: new Date(c.at).toISOString(), by: c.staff_name } : null,
      based: !!c && !!i.base_at && new Date(i.base_at) >= new Date(c.at),
    };
  });
  return { rows: list, recipes: withRecipes ? await recipes() : [], startedAt: startedAt ? new Date(Number(startedAt) * 1000).toISOString() : null };
}

async function recipes(): Promise<RecipeRow[]> {
  const [saved, lines, menu, sales] = await Promise.all([
    q<{ kind: RecipeKind; rkey: string; name: string; approx: number; updated_by: string | null }>("SELECT kind, rkey, name, approx, updated_by FROM inv_recipes"),
    q<{ kind: string; rkey: string; ingredient_id: string; qty: string }>("SELECT l.kind, l.rkey, l.ingredient_id, l.qty FROM inv_recipe_lines l JOIN inv_ingredients i ON i.id=l.ingredient_id ORDER BY i.sort_index, i.name"),
    q<{ brand: string; kind: RecipeKind; rkey: string; name: string; category: string | null }>("SELECT brand, kind, rkey, name, category FROM inv_dishes"),
    q<{ missing: string; qty: number }>("SELECT missing, qty FROM inv_sales WHERE missing IS NOT NULL AND returned=0 AND sold_at >= NOW() - INTERVAL 30 DAY"),
  ]);
  const out = new Map<string, RecipeRow>();
  const row = (kind: RecipeKind, key: string, name: string) => {
    const id = `${kind}:${key}`;
    if (!out.has(id)) out.set(id, { kind, key, name, brands: [], category: null, lines: null, approx: false, by: null, missed: 0 });
    return out.get(id)!;
  };
  for (const r of saved) Object.assign(row(r.kind, r.rkey, r.name), { lines: [], approx: !!r.approx, by: r.updated_by });
  for (const l of lines) out.get(`${l.kind}:${l.rkey}`)?.lines?.push({ id: l.ingredient_id, qty: Number(l.qty) });
  for (const m of menu) {
    // A drink offered as a choice already has the recipe of the drink
    if (m.kind === "option" && !out.has(`option:${m.rkey}`) && out.get(`dish:${m.rkey}`)?.lines) continue;
    const r = row(m.kind, m.rkey, m.name);
    if (!r.brands.includes(m.brand)) r.brands.push(m.brand);
    r.category ??= m.category;
  }
  // Also what was sold with a name that is not on the menu (for example, written differently in a delivery app)
  for (const s of sales) for (const m of JSON.parse(s.missing) as Missing[]) {
    const r = row(m.kind, keyOf(m), m.name);
    if (!r.lines) r.missed += s.qty;
  }
  // Recipes of dishes neither restaurant sells are not shown (they stay saved, in case the dish comes back)
  return [...out.values()].filter((r) => r.brands.length || r.missed || !menu.length).sort((a, b) => a.name.localeCompare(b.name, "es"));
}

// ───────── This restaurant → the inventory ─────────
let menuSent = "", menuAt = 0;
async function pushMenu() {
  if (Date.now() - menuAt < 60_000) return;
  menuAt = Date.now();
  const [dishes, options] = await Promise.all([
    q<{ id: string; name: string; category: string | null }>(`SELECT p.id, p.name,
      (SELECT c.name FROM product_categories pc JOIN categories c ON c.id=pc.category_id WHERE pc.product_id=p.id ORDER BY c.sort_index LIMIT 1) AS category FROM products p WHERE p.active=1 ORDER BY p.id`),
    q<{ id: string; name: string }>(`SELECT o.id, o.name FROM modifier_options o JOIN modifier_groups g ON g.id=o.group_id WHERE o.active=1 AND g.active=1 AND g.name NOT LIKE '%pica%'
      AND EXISTS (SELECT 1 FROM product_modifier_groups pm JOIN products p ON p.id=pm.product_id AND p.active=1 WHERE pm.group_id=g.id) ORDER BY o.id`),
  ]);
  if (!dishes.length) return;
  const items: MenuItem[] = [...dishes.map((d) => ({ kind: "dish" as const, ...d })), ...options.map((o) => ({ kind: "option" as const, ...o, category: null }))];
  const hash = createHash("sha256").update(JSON.stringify(items)).digest("hex");
  if (hash === menuSent) return;
  await stock({ do: "menu", brand: BRAND.key, items }, 15_000);
  menuSent = hash;
}

/** Reports the dishes of this app's bills (also those the other restaurant cooks). Repeated until the inventory confirms. */
export async function pushStock() {
  // Only what is sold from the day the inventory exists
  let since = await getSetting("stock_since");
  if (!since) {
    await db().query("INSERT IGNORE INTO settings (k, v) VALUES ('stock_since', UNIX_TIMESTAMP())");
    since = await getSetting("stock_since");
  }
  await pushMenu();
  for (let round = 0; round < 5; round++) {
    // A dish cancelled while the kitchen had not started gives its ingredients back; one already being cooked used them
    const items = await q<{ id: string; brand: string | null; name: string; quantity: number; at: number; stock_sent: string | null; gone: number }>(`
      SELECT i.id, i.brand, COALESCE(p.name, i.name) AS name, i.quantity, UNIX_TIMESTAMP(i.sent_to_kitchen_at) AS at, i.stock_sent,
        ((i.voided_at IS NOT NULL OR t.status='voided') AND i.kitchen_status='new') AS gone
      FROM tab_items i JOIN tabs t ON t.id=i.tab_id LEFT JOIN products p ON p.id=i.product_id
      WHERE i.sent_to_kitchen_at >= FROM_UNIXTIME(?) AND (i.stock_sent IS NULL OR i.stock_sent='sold')
      HAVING stock_sent IS NULL OR gone=1 ORDER BY at LIMIT 50`, [Number(since)]);
    if (!items.length) return;
    const report = items.filter((i) => !isDeliveryFee(i.name) && !(i.gone && !i.stock_sent));
    if (report.length) {
      const mods = await q<{ tab_item_id: string; name: string; quantity: number }>(`SELECT m.tab_item_id, m.name, m.quantity FROM tab_item_modifiers m
        WHERE m.tab_item_id IN (?) AND COALESCE(m.group_name,'') NOT LIKE '%pica%'`, [report.map((i) => i.id)]);
      await stock({ do: "sales", items: report.map((i): Sale => ({
        id: i.id, brand: i.brand ?? BRAND.key, name: i.name, qty: i.quantity, at: Number(i.at), gone: !!i.gone,
        options: mods.filter((m) => m.tab_item_id === i.id).map((m) => ({ name: m.name, qty: m.quantity })),
      })) }, 15_000);
    }
    for (const [state, ids] of [["void", items.filter((i) => i.gone)], ["sold", items.filter((i) => !i.gone)]] as const)
      if (ids.length) await db().query("UPDATE tab_items SET stock_sent=? WHERE id IN (?)", [state, ids.map((i) => i.id)]);
    if (items.length < 50) return;
  }
}
