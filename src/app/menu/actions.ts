"use server";

import { randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import { db, q } from "@/lib/pos";

export type ProductInput = {
  id?: string;
  name: string;
  description?: string;
  kitchenNote?: string;
  imageUrl?: string;
  categoryId: string;
  prices: Record<string, { price: number; available: boolean }>; // by menu id
};

const clean = (s?: string) => (s ?? "").trim() || null;

/** Server action errors are hidden in production builds, so actions return the message instead of throwing. */
export type Result = { ok: true; id?: string } | { ok: false; error: string };
async function run(fn: () => Promise<string | void>): Promise<Result> {
  try {
    const id = await fn();
    refresh();
    return { ok: true, id: id ?? undefined };
  } catch (e) {
    return { ok: false, error: (e as Error).message || "No se pudo guardar." };
  }
}

export async function saveProduct(input: ProductInput) { return run(async () => {
  const name = input.name.trim();
  if (!name) throw new Error("El producto necesita un nombre.");
  if (!input.categoryId) throw new Error("Elige una categoría.");
  for (const [, v] of Object.entries(input.prices)) {
    if (!Number.isFinite(v.price) || v.price < 0) throw new Error("Revisa los precios: deben ser números positivos.");
  }
  const id = input.id ?? randomUUID();
  if (input.id) {
    await db().query("UPDATE products SET name=?, description=?, kitchen_note=?, image_url=?, local_edit=1 WHERE id=?",
      [name, clean(input.description), clean(input.kitchenNote), clean(input.imageUrl), id]);
  } else {
    const [[max]] = await db().query("SELECT COALESCE(MAX(sort_index),0)+1 AS n FROM products") as unknown as [[{ n: number }]];
    await db().query("INSERT INTO products (id, name, description, kitchen_note, image_url, sort_index, active, local_edit) VALUES (?,?,?,?,?,?,1,1)",
      [id, name, clean(input.description), clean(input.kitchenNote), clean(input.imageUrl), max.n]);
  }
  await db().query("DELETE FROM product_categories WHERE product_id=?", [id]);
  await db().query("INSERT INTO product_categories (product_id, category_id) VALUES (?,?)", [id, input.categoryId]);
  for (const [menuId, v] of Object.entries(input.prices)) {
    await db().query(`INSERT INTO product_prices (product_id, menu_id, price, available) VALUES (?,?,?,?)
      ON DUPLICATE KEY UPDATE price=VALUES(price), available=VALUES(available)`, [id, menuId, Math.round(v.price), v.available ? 1 : 0]);
  }
  return id;
}); }

/** Quick edit from the list: price and/or availability in one price list. */
export async function setProductPrice(productId: string, menuId: string, price: number, available: boolean) { return run(async () => {
  if (!Number.isFinite(price) || price < 0) throw new Error("Precio no válido.");
  await db().query(`INSERT INTO product_prices (product_id, menu_id, price, available) VALUES (?,?,?,?)
    ON DUPLICATE KEY UPDATE price=VALUES(price), available=VALUES(available)`, [productId, menuId, Math.round(price), available ? 1 : 0]);
  await db().query("UPDATE products SET local_edit=1 WHERE id=?", [productId]);
}); }

/** Removes the product from the menu (kept in old bills and reports). */
export async function deleteProduct(productId: string) { return run(async () => {
  await db().query("UPDATE products SET active=0, local_edit=1 WHERE id=?", [productId]);
}); }

export async function saveCategory(id: string | null, name: string) { return run(async () => {
  const n = name.trim();
  if (!n) throw new Error("La categoría necesita un nombre.");
  if (id) {
    await db().query("UPDATE categories SET name=?, local_edit=1 WHERE id=?", [n, id]);
    return id;
  }
  const newId = randomUUID();
  const [max] = await q<{ n: number }>("SELECT COALESCE(MAX(sort_index),0)+1 AS n FROM categories");
  await db().query("INSERT INTO categories (id, name, sort_index, local_edit) VALUES (?,?,?,1)", [newId, n, max.n]);
  return newId;
}); }

export async function deleteCategory(id: string) { return run(async () => {
  const [used] = await q<{ n: number }>(`SELECT COUNT(*) AS n FROM product_categories pc JOIN products p ON p.id=pc.product_id
    WHERE pc.category_id=? AND p.active=1`, [id]);
  if (used.n > 0) throw new Error(`Esta categoría tiene ${used.n} productos. Muévelos o elimínalos primero.`);
  await db().query("DELETE FROM category_schedules WHERE category_id=?", [id]);
  await db().query("DELETE FROM product_categories WHERE category_id=?", [id]);
  await db().query("DELETE FROM categories WHERE id=?", [id]);
}); }

/** Move a category one place up or down in the menu order. */
export async function moveCategory(id: string, direction: -1 | 1) { return run(async () => {
  const cats = await q<{ id: string }>("SELECT id FROM categories ORDER BY sort_index, name");
  const i = cats.findIndex((c) => c.id === id), j = i + direction;
  if (i < 0 || j < 0 || j >= cats.length) return;
  [cats[i], cats[j]] = [cats[j], cats[i]];
  for (let k = 0; k < cats.length; k++) await db().query("UPDATE categories SET sort_index=? WHERE id=?", [k, cats[k].id]);
  await db().query("UPDATE categories SET local_edit=1 WHERE id IN (?)", [[cats[i].id, cats[j].id]]);
}); }
