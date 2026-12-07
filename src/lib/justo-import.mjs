// Shared Justo → MySQL import logic, used by the /setup page and scripts/import-justo.mjs.
import { randomUUID } from 'node:crypto';

export const JUSTO_COLLECTIONS = [
  'justo_stores', 'justo_menus', 'justo_categories', 'justo_modifiers', 'justo_modifier_options',
  'justo_products', 'reservation_sectors', 'reservation_tables', 'pdv_tab_payment_methods',
];

/** Parse JSONL text into rows, skipping deleted ones. */
export const parseJsonl = (text) =>
  text.split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((r) => !r.deletedAt);

/**
 * @param {import('mysql2/promise').Connection | import('mysql2/promise').Pool} db
 * @param {(collection: string) => Promise<any[]> | any[]} loadRows  returns the rows of one Justo collection
 * @param {(msg: string) => void} [log]
 */
export async function importJusto(db, loadRows, log = console.log) {
  const data = {};
  for (const c of JUSTO_COLLECTIONS) data[c] = (await loadRows(c)) ?? [];
  const load = (name) => data[name];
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
    log(`${table}: ${rows.length}`);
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
    log(`${table}: ${rows.length}`);
  }

  const stores = await upsert('stores', load('justo_stores').map((s) => ({
    justo_id: s._id, name: s.name,
    address: typeof s.address === 'string' ? s.address : s.address?.address ?? null, phone: s.phone ?? null,
  })));

  // Promo menus are not used by the restaurant (owner's decision): skip them and remove old copies
  // Bills opened with a promo list keep their item prices; they just stop pointing at the list.
  await db.query("UPDATE tabs SET menu_id = NULL WHERE menu_id IN (SELECT id FROM (SELECT id FROM menus WHERE name LIKE '%promo%') x)");
  await db.query("DELETE FROM menus WHERE name LIKE '%promo%'");
  const menus = await upsert('menus', load('justo_menus').filter((m) => !/promo/i.test(m.name ?? '')).map((m) => ({
    justo_id: m._id, name: m.name, channels: json(m.channels ?? []), schedule: json(m.schedule),
    priority: m.priority ?? 0, disabled: m.disabled ? 1 : 0,
    store_ids: json((m.storesIds ?? []).map((id) => stores.get(id)).filter(Boolean)),
  })));

  // Rows edited in this app (local_edit=1) are kept as they are
  const locked = async (table) => {
    const [rows] = await db.query(`SELECT justo_id FROM ${table} WHERE local_edit=1 AND justo_id IS NOT NULL`).catch(() => [[]]);
    return new Set(rows.map((r) => r.justo_id));
  };
  const lockedCats = await locked('categories');
  const lockedProds = await locked('products');
  const lockedGroups = await locked('modifier_groups');
  const lockedOpts = await locked('modifier_options');

  const catRows = load('justo_categories').filter((c) => !lockedCats.has(c._id));
  const cats = await upsert('categories', catRows.map((c) => ({
    justo_id: c._id, name: c.name, description: c.description || null, image_url: img(c.image), sort_index: c.index ?? 0,
  })));
  for (const c of catRows.filter((c) => c.parentId && cats.get(c.parentId))) {
    await db.query('UPDATE categories SET parent_id=? WHERE justo_id=?', [cats.get(c.parentId), c._id]);
  }

  const allGroupRows = load('justo_modifiers');
  const groupRows = allGroupRows.filter((g) => !lockedGroups.has(g._id));
  const groups = await upsert('modifier_groups', groupRows.map((g) => ({
    justo_id: g._id, name: g.name, short_name: g.shortName ?? null, min_select: g.min ?? 0,
    max_select: g.max ? g.max : null, optional: g.optional === false ? 0 : 1,
  })));
  // In Justo one option can belong to several groups (e.g. the same fillings in "Gohan 1" and "Gohan 2").
  // We keep one row per group+option (justo_id "groupId:optionId") so every group gets its choices.
  const optById = new Map(load('justo_modifier_options').map((o) => [o._id, o]));
  // A group edited in the app keeps its choices, unless it still has none in the new per-group format
  // (edited before the first import of this version): then its choices are brought in once.
  const [groupsNow] = await db.query(`SELECT g.id, g.justo_id FROM modifier_groups g WHERE g.local_edit=1 AND g.justo_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM modifier_options o WHERE o.group_id=g.id AND o.justo_id LIKE '%:%')`).catch(() => [[]]);
  for (const g of groupsNow) groups.set(g.justo_id, g.id);
  const optionGroups = [...groupRows, ...allGroupRows.filter((g) => lockedGroups.has(g._id) && groupsNow.some((x) => x.justo_id === g._id))];
  const pairs = optionGroups.flatMap((g) => (g.optionIds ?? []).filter((id) => optById.has(id) && groups.get(g._id))
    .map((id, i) => ({ key: `${g._id}:${id}`, groupId: groups.get(g._id), o: optById.get(id), position: i })))
    .filter((p) => !lockedOpts.has(p.key));
  const opts = await upsert('modifier_options', pairs.map(({ key, groupId, o, position }) => ({
    justo_id: key, name: o.name, group_id: groupId, max_qty: o.max ?? 1, sort_index: o.index ?? position,
  })));
  await link('modifier_option_prices', pairs.flatMap(({ key, o }) => (o.savedAvailability ?? [])
    .filter((a) => menus.get(a.menuId))
    .map((a) => ({ option_id: opts.get(key), menu_id: menus.get(a.menuId), price: a.price ?? 0, available: a.available === false ? 0 : 1 }))));
  // Rows from older imports (one row per option, attached to only one group)
  await db.query("DELETE FROM modifier_options WHERE justo_id IS NOT NULL AND justo_id NOT LIKE '%:%'");

  const [allGroups] = await db.query('SELECT id, justo_id FROM modifier_groups WHERE justo_id IS NOT NULL');
  const groupIds = new Map(allGroups.map((g) => [g.justo_id, g.id])); // includes groups edited in the app
  const prodRows = load('justo_products').filter((p) => !lockedProds.has(p._id));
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
    .filter((g) => groupIds.get(g)).map((g, i) => ({ product_id: prods.get(p._id), group_id: groupIds.get(g), sort_index: i }))));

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

  log('Import finished.');
}
