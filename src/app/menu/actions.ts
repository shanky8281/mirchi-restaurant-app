"use server";

import { randomUUID } from "node:crypto";
import { pushUberItems } from "@/lib/uber-menu";
import { getMenuRoles } from "@/lib/pos";
import { setSetting as setUberSetting } from "@/lib/uber";
import { refresh } from "next/cache";
import { db, q } from "@/lib/pos";
import { ensureColumnsOnce } from "@/lib/migrate";
import { dietText } from "@/lib/diet";
import { saveRemoteImage } from "@/lib/local-images";
import { importMenuWorkbook, priceLists, type ImportSummary } from "@/lib/menu-excel";
import { guardAction } from "@/lib/auth";

export type ProductInput = {
  id?: string;
  name: string;
  nameEn?: string; // English, shown on the websites (empty = the Spanish text)
  description?: string;
  descriptionEn?: string;
  kitchenNote?: string;
  imageUrl?: string;
  diet?: string[];
  categoryId: string;
  sub?: string; // subcategory ("" = none)
  prices: Record<string, { price: number; available: boolean }>; // by menu id
  groupIds?: string[]; // choice groups, in order (undefined = leave as they are)
};

/** A dish's Delivery price or availability changed: tell Uber now (in the background; a failure never blocks saving). */
async function syncUberItems(changed: { id: string; prices?: Record<string, unknown> }[]) {
  const { delivery } = await getMenuRoles();
  const ids = changed.filter((p) => delivery && p.prices && delivery in p.prices).map((p) => p.id);
  if (ids.length) void pushUberItems(ids).catch((e) =>
    setUberSetting("uber_last_error", JSON.stringify({ at: new Date().toISOString(), message: `Precio/agotado en Uber: ${(e as Error).message}` })).catch(() => null));
}

const clean = (s?: string) => (s ?? "").trim() || null;

/** Server action errors are hidden in production builds, so actions return the message instead of throwing. */
export type Result = { ok: true; id?: string } | { ok: false; error: string };
async function run(fn: () => Promise<string | void>): Promise<Result> {
  try {
    await ensureColumnsOnce(db());
    const id = await fn();
    refresh();
    return { ok: true, id: id ?? undefined };
  } catch (e) {
    return { ok: false, error: (e as Error).message || "No se pudo guardar." };
  }
}

export async function saveProduct(input: ProductInput) { return run(async () => {
  await guardAction("menu");
  const name = input.name.trim();
  if (!name) throw new Error("El producto necesita un nombre.");
  if (!input.categoryId) throw new Error("Elige una categoría.");
  for (const [, v] of Object.entries(input.prices)) {
    if (!Number.isFinite(v.price) || v.price < 0) throw new Error("Revisa los precios: deben ser números positivos.");
  }
  const id = input.id ?? randomUUID();
  // Photos are kept on our own server: a pasted link is downloaded and saved now
  let imageUrl = clean(input.imageUrl);
  if (imageUrl && /^https?:\/\//i.test(imageUrl)) {
    imageUrl = await saveRemoteImage(db(), imageUrl);
    if (!imageUrl) throw new Error("No se pudo descargar la foto de ese enlace. Súbela desde tu equipo.");
  }
  if (imageUrl && !/^\/img\/[0-9a-f-]{36}$/.test(imageUrl)) throw new Error("La foto no es válida. Súbela desde tu equipo.");
  if (input.id) {
    await db().query("UPDATE products SET name=?, name_en=?, description=?, description_en=?, kitchen_note=?, image_url=?, diet=?, local_edit=1 WHERE id=?",
      [name, clean(input.nameEn), clean(input.description), clean(input.descriptionEn), clean(input.kitchenNote), imageUrl, dietText(input.diet ?? []), id]);
  } else {
    const [[max]] = await db().query("SELECT COALESCE(MAX(sort_index),0)+1 AS n FROM products") as unknown as [[{ n: number }]];
    await db().query("INSERT INTO products (id, name, name_en, description, description_en, kitchen_note, image_url, diet, sort_index, active, local_edit) VALUES (?,?,?,?,?,?,?,?,?,1,1)",
      [id, name, clean(input.nameEn), clean(input.description), clean(input.descriptionEn), clean(input.kitchenNote), imageUrl, dietText(input.diet ?? []), max.n]);
  }
  if (input.sub !== undefined) await db().query("UPDATE products SET sub=? WHERE id=?", [clean(input.sub), id]);
  await db().query("DELETE FROM product_categories WHERE product_id=?", [id]);
  await db().query("INSERT INTO product_categories (product_id, category_id) VALUES (?,?)", [id, input.categoryId]);
  for (const [menuId, v] of Object.entries(input.prices)) {
    await db().query(`INSERT INTO product_prices (product_id, menu_id, price, available) VALUES (?,?,?,?)
      ON DUPLICATE KEY UPDATE price=VALUES(price), available=VALUES(available)`, [id, menuId, Math.round(v.price), v.available ? 1 : 0]);
  }
  if (input.groupIds) {
    await db().query("DELETE FROM product_modifier_groups WHERE product_id=?", [id]);
    for (let i = 0; i < input.groupIds.length; i++) {
      await db().query("INSERT IGNORE INTO product_modifier_groups (product_id, group_id, sort_index) VALUES (?,?,?)", [id, input.groupIds[i], i]);
    }
  }
  if (input.id) await syncUberItems([{ id, prices: input.prices }]);
  return id;
}); }

export type MenuChanges = {
  products: { id: string; name?: string; sub?: string; prices?: Record<string, { price: number; available: boolean }> }[]; // only what changed
  deleted: string[];
  orders: string[][]; // one list of dish ids per re-ordered category, in the new order
};

/** "Guardar todo": every pending change of the dish list, all or nothing. */
export async function saveMenuChanges(input: MenuChanges) { return run(async () => {
  await guardAction("menu");
  for (const p of input.products) {
    if (p.name !== undefined && !p.name.trim()) throw new Error("Hay un plato sin nombre. Escríbelo y guarda de nuevo.");
    for (const v of Object.values(p.prices ?? {}))
      if (!Number.isFinite(v.price) || v.price < 0) throw new Error("Revisa los precios: deben ser números positivos.");
  }
  const conn = await db().getConnection();
  try {
    await conn.beginTransaction();
    for (const p of input.products) {
      if (p.name !== undefined) await conn.query("UPDATE products SET name=? WHERE id=?", [p.name.trim(), p.id]);
      if (p.sub !== undefined) await conn.query("UPDATE products SET sub=? WHERE id=?", [clean(p.sub), p.id]);
      for (const [menuId, v] of Object.entries(p.prices ?? {})) {
        await conn.query(`INSERT INTO product_prices (product_id, menu_id, price, available) VALUES (?,?,?,?)
          ON DUPLICATE KEY UPDATE price=VALUES(price), available=VALUES(available)`, [p.id, menuId, Math.round(v.price), v.available ? 1 : 0]);
      }
      await conn.query("UPDATE products SET local_edit=1 WHERE id=?", [p.id]);
    }
    // New dishes get the highest number, so they stay at the end of their category
    for (const ids of input.orders) if (ids.length)
      await conn.query("UPDATE products SET sort_index=FIELD(id, ?), local_edit=1 WHERE id IN (?)", [ids, ids]);
    if (input.deleted.length) await conn.query("UPDATE products SET active=0, local_edit=1 WHERE id IN (?)", [input.deleted]);
    await conn.commit();
    await syncUberItems(input.products);
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}); }

/** Removes the product from the menu (kept in old bills and reports). */
export async function deleteProduct(productId: string) { return run(async () => {
  await guardAction("menu");
  await db().query("UPDATE products SET active=0, local_edit=1 WHERE id=?", [productId]);
}); }

/** A subcategory in the category's window: its name when the window opened (null = new) and now. */
export type SubInput = { was: string | null; name: string };

export async function saveCategory(id: string | null, name: string, nameEn: string, subs: SubInput[] = []) { return run(async () => {
  await guardAction("menu");
  const n = name.trim();
  if (!n) throw new Error("La categoría necesita un nombre.");
  const list = subs.map((s) => ({ was: s.was, name: s.name.replace(/\s+/g, " ").trim() })).filter((s) => s.name), names = list.map((s) => s.name);
  if (new Set(names.map((s) => s.toLowerCase())).size !== names.length) throw new Error("Hay dos subcategorías con el mismo nombre.");
  if (names.some((s) => s.length > 80) || names.join("\n").length > 1000) throw new Error("Los nombres de las subcategorías son muy largos.");
  const subText = names.join("\n") || null;
  if (id) {
    const conn = await db().getConnection();
    try {
      await conn.beginTransaction();
      await conn.query("UPDATE categories SET name=?, name_en=?, subs=?, local_edit=1 WHERE id=?", [n, clean(nameEn), subText, id]);
      // The dishes follow the new names, all in one step (so two names can be swapped); those of a deleted one are left without
      const kept = list.filter((s) => s.was !== null);
      await conn.query(`UPDATE products SET sub=${kept.length ? `CASE sub ${"WHEN ? THEN ? ".repeat(kept.length)}ELSE NULL END` : "NULL"}
        WHERE sub IS NOT NULL AND id IN (SELECT product_id FROM product_categories WHERE category_id=?)`, [...kept.flatMap((s) => [s.was, s.name]), id]);
      await conn.commit();
    } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
    return id;
  }
  const newId = randomUUID();
  const [max] = await q<{ n: number }>("SELECT COALESCE(MAX(sort_index),0)+1 AS n FROM categories");
  await db().query("INSERT INTO categories (id, name, name_en, subs, sort_index, local_edit) VALUES (?,?,?,?,?,1)", [newId, n, clean(nameEn), subText, max.n]);
  return newId;
}); }

/** Deletes a category. With withDishes, its dishes are removed too (hidden, like "Eliminar plato"), unless they also belong to another category. */
export async function deleteCategory(id: string, withDishes = false) { return run(async () => {
  await guardAction("menu");
  const [used] = await q<{ n: number }>(`SELECT COUNT(*) AS n FROM product_categories pc JOIN products p ON p.id=pc.product_id
    WHERE pc.category_id=? AND p.active=1`, [id]);
  if (used.n > 0 && !withDishes) throw new Error(`Esta categoría tiene ${used.n} productos. Muévelos o elimínalos primero.`);
  if (used.n > 0) {
    await db().query(`UPDATE products p SET p.active=0, p.local_edit=1 WHERE p.id IN (SELECT product_id FROM (SELECT product_id FROM product_categories WHERE category_id=?) x)
      AND NOT EXISTS (SELECT 1 FROM product_categories o WHERE o.product_id=p.id AND o.category_id<>?)`, [id, id]);
  }
  await db().query("DELETE FROM category_schedules WHERE category_id=?", [id]);
  await db().query("DELETE FROM product_categories WHERE category_id=?", [id]);
  await db().query("DELETE FROM categories WHERE id=?", [id]);
}); }

/** Switch a category on or off everywhere: tables, website, chatbot and Uber menu. Its hours and web visibility are kept for when it is back on. */
export async function setCategoryActive(id: string, on: boolean) { return run(async () => {
  await guardAction("menu");
  await db().query("UPDATE categories SET active=?, local_edit=1 WHERE id=?", [on ? 1 : 0, id]);
}); }

/** Show or hide a category on the customer website (carta, pedir) and delivery. Hidden = schedule "never" for delivery. */
export async function setCategoryOnWeb(id: string, show: boolean) { return run(async () => {
  await guardAction("menu");
  await db().query(`INSERT INTO category_schedules (category_id, channel, mode) VALUES (?, 'delivery', ?)
    ON DUPLICATE KEY UPDATE mode=VALUES(mode)`, [id, show ? "always" : "never"]);
}); }

/** Move a category one place up or down in the menu order. */
export async function moveCategory(id: string, direction: -1 | 1) { return run(async () => {
  await guardAction("menu");
  const cats = await q<{ id: string }>("SELECT id FROM categories ORDER BY sort_index, name");
  const i = cats.findIndex((c) => c.id === id), j = i + direction;
  if (i < 0 || j < 0 || j >= cats.length) return;
  [cats[i], cats[j]] = [cats[j], cats[i]];
  for (let k = 0; k < cats.length; k++) await db().query("UPDATE categories SET sort_index=? WHERE id=?", [k, cats[k].id]);
  await db().query("UPDATE categories SET local_edit=1 WHERE id IN (?)", [[cats[i].id, cats[j].id]]);
}); }

/* ---------- choices (modifier groups and options) ---------- */

export type GroupInput = { id?: string; name: string; nameEn: string; min: number; max: number | null };

export async function saveGroup(input: GroupInput) { return run(async () => {
  await guardAction("menu");
  const name = input.name.trim();
  if (!name) throw new Error("El grupo necesita un nombre.");
  const min = Math.max(0, Math.round(input.min || 0));
  const max = input.max == null || input.max <= 0 ? null : Math.round(input.max);
  if (max != null && min > max) throw new Error("El mínimo no puede ser mayor que el máximo.");
  if (input.id) {
    await db().query("UPDATE modifier_groups SET name=?, name_en=?, min_select=?, max_select=?, optional=?, local_edit=1 WHERE id=?",
      [name, clean(input.nameEn), min, max, min === 0 ? 1 : 0, input.id]);
    return input.id;
  }
  const id = randomUUID();
  await db().query("INSERT INTO modifier_groups (id, name, name_en, min_select, max_select, optional, local_edit, active) VALUES (?,?,?,?,?,?,1,1)",
    [id, name, clean(input.nameEn), min, max, min === 0 ? 1 : 0]);
  return id;
}); }

/** Removes the group from every dish (old bills keep what was chosen). */
export async function deleteGroup(id: string) { return run(async () => {
  await guardAction("menu");
  await db().query("UPDATE modifier_groups SET active=0, local_edit=1 WHERE id=?", [id]);
  await db().query("UPDATE products SET local_edit=1 WHERE id IN (SELECT product_id FROM product_modifier_groups WHERE group_id=?)", [id]);
  await db().query("DELETE FROM product_modifier_groups WHERE group_id=?", [id]);
}); }

export type OptionInput = {
  id?: string; groupId: string; name: string; nameEn: string;
  prices: Record<string, { price: number; available: boolean }>; // by menu id
};

export async function saveOption(input: OptionInput) { return run(async () => {
  await guardAction("menu");
  const name = input.name.trim();
  if (!name) throw new Error("La opción necesita un nombre.");
  for (const v of Object.values(input.prices)) {
    if (!Number.isFinite(v.price) || v.price < 0) throw new Error("Revisa los precios: deben ser números positivos.");
  }
  const id = input.id ?? randomUUID();
  if (input.id) {
    await db().query("UPDATE modifier_options SET name=?, name_en=?, local_edit=1 WHERE id=?", [name, clean(input.nameEn), id]);
  } else {
    const [max] = await q<{ n: number }>("SELECT COALESCE(MAX(sort_index),0)+1 AS n FROM modifier_options WHERE group_id=?", [input.groupId]);
    await db().query("INSERT INTO modifier_options (id, group_id, name, name_en, max_qty, sort_index, local_edit, active) VALUES (?,?,?,?,1,?,1,1)",
      [id, input.groupId, name, clean(input.nameEn), max.n]);
  }
  for (const [menuId, v] of Object.entries(input.prices)) {
    await db().query(`INSERT INTO modifier_option_prices (option_id, menu_id, price, available) VALUES (?,?,?,?)
      ON DUPLICATE KEY UPDATE price=VALUES(price), available=VALUES(available)`, [id, menuId, Math.round(v.price), v.available ? 1 : 0]);
  }
  return id;
}); }

export async function deleteOption(id: string) { return run(async () => {
  await guardAction("menu");
  await db().query("UPDATE modifier_options SET active=0, local_edit=1 WHERE id=?", [id]);
}); }

/** Sets which choice groups a dish asks for, in this order. */
export async function setProductGroups(productId: string, groupIds: string[]) { return run(async () => {
  await guardAction("menu");
  await db().query("DELETE FROM product_modifier_groups WHERE product_id=?", [productId]);
  for (let i = 0; i < groupIds.length; i++) {
    await db().query("INSERT IGNORE INTO product_modifier_groups (product_id, group_id, sort_index) VALUES (?,?,?)", [productId, groupIds[i], i]);
  }
  await db().query("UPDATE products SET local_edit=1 WHERE id=?", [productId]);
}); }

/* ---------- Excel (mass update) ---------- */

/** Uploads the menu Excel. apply=false only checks it and says what would change; apply=true saves it. */
export async function importMenuExcel(form: FormData, apply: boolean): Promise<ImportSummary> {
  await guardAction("menu");
  const empty: ImportSummary = { ok: false, applied: false, created: [], updated: [], deleted: [], newCategories: [], newGroups: [], errors: [], unchanged: 0 };
  const file = form.get("file");
  if (!(file instanceof File) || !file.size) return { ...empty, errors: ["Elige un archivo Excel (.xlsx)."] };
  if (file.size > 20 * 1024 * 1024) return { ...empty, errors: ["El archivo es demasiado grande (máximo 20 MB)."] };
  const pool = db();
  await ensureColumnsOnce(pool);
  const conn = await pool.getConnection();
  try {
    const summary = await importMenuWorkbook(conn, Buffer.from(await file.arrayBuffer()), await priceLists(), apply);
    if (summary.applied) refresh();
    return summary;
  } catch (e) {
    return { ...empty, errors: [(e as Error).message || "No se pudo leer el archivo."] };
  } finally {
    conn.release();
  }
}
