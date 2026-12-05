#!/usr/bin/env node
// Imports the Mirchi menu, tables and payment methods from Justo export files into MySQL.
//
// Usage:
//   1. Put the Justo export files (JSONL, one per collection) in a folder, named:
//      justo_stores.jsonl, justo_menus.jsonl, justo_categories.jsonl, justo_products.jsonl,
//      justo_modifiers.jsonl, justo_modifier_options.jsonl, reservation_sectors.jsonl,
//      reservation_tables.jsonl, pdv_tab_payment_methods.jsonl
//   2. Set DATABASE_URL in .env.local
//   3. node --env-file=.env.local scripts/import-justo.mjs ./justo-export
//
// Safe to re-run: rows are matched on justo_id and updated.

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import mysql from 'mysql2/promise';

const dir = process.argv[2] || './justo-export';
if (!process.env.DATABASE_URL) { console.error('Missing DATABASE_URL'); process.exit(1); }
const db = await mysql.createConnection({ uri: process.env.DATABASE_URL, charset: 'utf8mb4' });

const load = (name) => {
  const f = join(dir, `${name}.jsonl`);
  if (!existsSync(f)) { console.warn(`skip ${name} (file not found)`); return []; }
  return readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((r) => !r.deletedAt);
};
const img = (i) => i?.resizedData?.mediumURL ?? null;
const json = (v) => (v == null ? null : JSON.stringify(v));

/** Insert or update rows matched by justo_id. Returns Map(justo_id -> id). */
async function upsert(table, rows) {
  const [existing] = await db.query(`SELECT id, justo_id FROM ${table}`);
  const map = new Map(existing.map((r) => [r.justo_id, r.id]));
  if (!rows.length) return map;
  const cols = ['id', ...Object.keys(rows[0])];
  const updates = cols.filter((c) => c !== 'id' && c !== 'justo_id').map((c) => `${c}=VALUES(${c})`).join(', ');
  for (let i = 0; i < rows.length; i += 200) {
    const chunk = rows.slice(i, i + 200).map((r) => {
      const id = map.get(r.justo_id) ?? randomUUID();
      map.set(r.justo_id, id);
      return cols.map((c) => (c === 'id' ? id : r[c]));
    });
    await db.query(`INSERT INTO ${table} (${cols.join(',')}) VALUES ? ON DUPLICATE KEY UPDATE ${updates}`, [chunk]);
  }
  console.log(`${table}: ${rows.length}`);
  return map;
}

/** Insert or update link rows (composite primary key). */
async function link(table, rows) {
  if (!rows.length) return;
  const cols = Object.keys(rows[0]);
  const updates = cols.map((c) => `${c}=VALUES(${c})`).join(', ');
  for (let i = 0; i < rows.length; i += 500) {
    await db.query(`INSERT INTO ${table} (${cols.join(',')}) VALUES ? ON DUPLICATE KEY UPDATE ${updates}`,
      [rows.slice(i, i + 500).map((r) => cols.map((c) => r[c]))]);
  }
  console.log(`${table}: ${rows.length}`);
}

const stores = await upsert('stores', load('justo_stores').map((s) => ({
  justo_id: s._id, name: s.name,
  address: typeof s.address === 'string' ? s.address : s.address?.address ?? null, phone: s.phone ?? null,
})));

const menus = await upsert('menus', load('justo_menus').map((m) => ({
  justo_id: m._id, name: m.name, channels: json(m.channels ?? []), schedule: json(m.schedule),
  priority: m.priority ?? 0, disabled: m.disabled ? 1 : 0,
  store_ids: json((m.storesIds ?? []).map((id) => stores.get(id)).filter(Boolean)),
})));

const catRows = load('justo_categories');
const cats = await upsert('categories', catRows.map((c) => ({
  justo_id: c._id, name: c.name, description: c.description || null, image_url: img(c.image), sort_index: c.index ?? 0,
})));
for (const c of catRows.filter((c) => c.parentId && cats.get(c.parentId))) {
  await db.query('UPDATE categories SET parent_id=? WHERE justo_id=?', [cats.get(c.parentId), c._id]);
}

const groupRows = load('justo_modifiers');
const groups = await upsert('modifier_groups', groupRows.map((g) => ({
  justo_id: g._id, name: g.name, short_name: g.shortName ?? null, min_select: g.min ?? 0,
  max_select: g.max ? g.max : null, optional: g.optional === false ? 0 : 1,
})));
const optionGroup = new Map();
groupRows.forEach((g) => (g.optionIds ?? []).forEach((o) => optionGroup.set(o, groups.get(g._id))));

const optRows = load('justo_modifier_options').filter((o) => optionGroup.has(o._id));
const opts = await upsert('modifier_options', optRows.map((o) => ({
  justo_id: o._id, name: o.name, group_id: optionGroup.get(o._id), max_qty: o.max ?? 1, sort_index: o.index ?? 0,
})));
await link('modifier_option_prices', optRows.flatMap((o) => (o.savedAvailability ?? [])
  .filter((a) => menus.get(a.menuId))
  .map((a) => ({ option_id: opts.get(o._id), menu_id: menus.get(a.menuId), price: a.price ?? 0, available: a.available === false ? 0 : 1 }))));

const prodRows = load('justo_products');
const prods = await upsert('products', prodRows.map((p) => ({
  justo_id: p._id, name: p.name, internal_name: p.internalName ?? null, description: p.description ?? null,
  kitchen_note: p.posDescription ?? null, image_url: p.image ?? img(p.images?.[0]), barcode: p.barcodeValue ?? null,
  sort_index: p.priority ?? 0, tax_info: json(p.taxes),
})));
await link('product_categories', prodRows.flatMap((p) => (p.categoriesIds ?? [])
  .filter((c) => cats.get(c)).map((c) => ({ product_id: prods.get(p._id), category_id: cats.get(c) }))));
await link('product_prices', prodRows.flatMap((p) => (p.savedAvailability ?? [])
  .filter((a) => menus.get(a.menuId))
  .map((a) => ({ product_id: prods.get(p._id), menu_id: menus.get(a.menuId), price: a.basePrice ?? 0, available: a.available === false ? 0 : 1 }))));
await link('product_modifier_groups', prodRows.flatMap((p) => (p.modifiersIds ?? [])
  .filter((g) => groups.get(g)).map((g, i) => ({ product_id: prods.get(p._id), group_id: groups.get(g), sort_index: i }))));

const sectors = await upsert('sectors', load('reservation_sectors').map((s) => ({
  justo_id: s._id, name: s.name, store_id: stores.get(s.storeId) ?? null,
})));
await upsert('dining_tables', load('reservation_tables').map((t) => ({
  justo_id: t._id, name: t.name, store_id: stores.get(t.storeId) ?? null, sector_id: sectors.get(t.sectorId) ?? null,
  min_capacity: t.minimumCapacity ?? 1, max_capacity: t.maximumCapacity ?? 4,
})));

await upsert('payment_methods', load('pdv_tab_payment_methods').map((m) => ({
  justo_id: m._id, name: m.name, is_cash: /efectivo|cash/i.test(m.name ?? '') ? 1 : 0,
})));

await db.end();
console.log('Import finished.');
