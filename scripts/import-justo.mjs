#!/usr/bin/env node
// Imports the Mirchi menu, tables and payment methods from Justo export files into Supabase.
//
// Usage:
//   1. Put the Justo export files (JSONL, one per collection) in a folder, named:
//      justo_stores.jsonl, justo_menus.jsonl, justo_categories.jsonl, justo_products.jsonl,
//      justo_modifiers.jsonl, justo_modifier_options.jsonl, reservation_sectors.jsonl,
//      reservation_tables.jsonl, pdv_tab_payment_methods.jsonl
//   2. Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local
//   3. node --env-file=.env.local scripts/import-justo.mjs ./justo-export
//
// Safe to re-run: rows are matched on justo_id and updated.

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';

const dir = process.argv[2] || './justo-export';
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) { console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY'); process.exit(1); }
const db = createClient(url, key, { auth: { persistSession: false } });

const load = (name) => {
  const f = join(dir, `${name}.jsonl`);
  if (!existsSync(f)) { console.warn(`skip ${name} (file not found)`); return []; }
  return readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((r) => !r.deletedAt);
};
const img = (i) => i?.resizedData?.mediumURL ?? null;

async function upsert(table, rows) {
  if (!rows.length) return new Map();
  const map = new Map();
  for (let i = 0; i < rows.length; i += 500) {
    const { data, error } = await db.from(table).upsert(rows.slice(i, i + 500), { onConflict: 'justo_id' }).select('id, justo_id');
    if (error) throw new Error(`${table}: ${error.message}`);
    data.forEach((r) => map.set(r.justo_id, r.id));
  }
  console.log(`${table}: ${map.size}`);
  return map;
}
async function insertLinks(table, rows, onConflict) {
  if (!rows.length) return;
  for (let i = 0; i < rows.length; i += 1000) {
    const { error } = await db.from(table).upsert(rows.slice(i, i + 1000), { onConflict });
    if (error) throw new Error(`${table}: ${error.message}`);
  }
  console.log(`${table}: ${rows.length}`);
}

const stores = await upsert('stores', load('justo_stores').map((s) => ({
  justo_id: s._id, name: s.name, address: s.address?.address ?? s.address ?? null, phone: s.phone ?? null,
})));

const menus = await upsert('menus', load('justo_menus').map((m) => ({
  justo_id: m._id, name: m.name, channels: m.channels ?? [], schedule: m.schedule ?? null,
  priority: m.priority ?? 0, disabled: !!m.disabled,
  store_ids: (m.storesIds ?? []).map((id) => stores.get(id)).filter(Boolean),
})));

const catRows = load('justo_categories');
const cats = await upsert('categories', catRows.map((c) => ({
  justo_id: c._id, name: c.name, description: c.description || null, image_url: img(c.image), sort_index: c.index ?? 0,
})));
for (const c of catRows.filter((c) => c.parentId && cats.get(c.parentId))) {
  await db.from('categories').update({ parent_id: cats.get(c.parentId) }).eq('justo_id', c._id);
}

const groupRows = load('justo_modifiers');
const groups = await upsert('modifier_groups', groupRows.map((g) => ({
  justo_id: g._id, name: g.name, short_name: g.shortName ?? null, min_select: g.min ?? 0,
  max_select: g.max ? g.max : null, optional: g.optional ?? true,
})));
const optionGroup = new Map();
groupRows.forEach((g) => (g.optionIds ?? []).forEach((o) => optionGroup.set(o, groups.get(g._id))));

const optRows = load('justo_modifier_options').filter((o) => optionGroup.has(o._id));
const opts = await upsert('modifier_options', optRows.map((o) => ({
  justo_id: o._id, name: o.name, group_id: optionGroup.get(o._id), max_qty: o.max ?? 1, sort_index: o.index ?? 0,
})));
await insertLinks('modifier_option_prices', optRows.flatMap((o) => (o.savedAvailability ?? [])
  .filter((a) => menus.get(a.menuId))
  .map((a) => ({ option_id: opts.get(o._id), menu_id: menus.get(a.menuId), price: a.price ?? 0, available: a.available ?? true }))),
  'option_id,menu_id');

const prodRows = load('justo_products');
const prods = await upsert('products', prodRows.map((p) => ({
  justo_id: p._id, name: p.name, internal_name: p.internalName ?? null, description: p.description ?? null,
  kitchen_note: p.posDescription ?? null, image_url: p.image ?? img(p.images?.[0]), barcode: p.barcodeValue ?? null,
  sort_index: p.priority ?? 0, tax_info: p.taxes ?? null,
})));
await insertLinks('product_categories', prodRows.flatMap((p) => (p.categoriesIds ?? [])
  .filter((c) => cats.get(c)).map((c) => ({ product_id: prods.get(p._id), category_id: cats.get(c) }))), 'product_id,category_id');
await insertLinks('product_prices', prodRows.flatMap((p) => (p.savedAvailability ?? [])
  .filter((a) => menus.get(a.menuId))
  .map((a) => ({ product_id: prods.get(p._id), menu_id: menus.get(a.menuId), price: a.basePrice ?? 0, available: a.available ?? true }))),
  'product_id,menu_id');
await insertLinks('product_modifier_groups', prodRows.flatMap((p) => (p.modifiersIds ?? [])
  .filter((g) => groups.get(g)).map((g, i) => ({ product_id: prods.get(p._id), group_id: groups.get(g), sort_index: i }))),
  'product_id,group_id');

const sectors = await upsert('sectors', load('reservation_sectors').map((s) => ({
  justo_id: s._id, name: s.name, store_id: stores.get(s.storeId) ?? null,
})));
await upsert('dining_tables', load('reservation_tables').map((t) => ({
  justo_id: t._id, name: t.name, store_id: stores.get(t.storeId) ?? null, sector_id: sectors.get(t.sectorId) ?? null,
  min_capacity: t.minimumCapacity ?? 1, max_capacity: t.maximumCapacity ?? 4,
})));

await upsert('payment_methods', load('pdv_tab_payment_methods').map((m) => ({
  justo_id: m._id, name: m.name, is_cash: /efectivo|cash/i.test(m.name ?? ''),
})));

console.log('Import finished.');
