import "server-only";
import { MOD_CONCAT_SQL, MOD_JOIN_SQL, parseMods, groupModifiers, modifiersText, type ModGroup } from "./modifiers";
import type { RowDataPacket } from "mysql2";
import { getDb } from "./db";
import type { Lang } from "./i18n";
import { ensureColumnsOnce } from "./migrate";
import { parseDiet, type Diet } from "./diet";
import { channelName } from "./channels";
import { BRANDS } from "./brands";
import { isOpen, type CategorySchedule, type Channel } from "./schedule";

export type Rows<T> = (T & RowDataPacket)[];

export function db() {
  const d = getDb();
  if (!d) throw new Error("Base de datos no conectada (falta DATABASE_URL).");
  return d;
}

export async function q<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  await ensureColumnsOnce(db()); // adds columns from newer versions the first time after an update
  const [rows] = await db().query<Rows<T>>(sql, params);
  return rows as T[];
}

export async function getSetting(k: string): Promise<string | null> {
  const r = await q<{ v: string }>("SELECT v FROM settings WHERE k=?", [k]);
  return r[0]?.v ?? null;
}

export type Menu = { id: string; name: string; disabled: number };

export async function listMenus() {
  return q<Menu>("SELECT id, name, disabled FROM menus WHERE name NOT LIKE '%promo%' ORDER BY priority DESC, name");
}

export type MenuRoles = { mesa: string | null; delivery: string | null; hidden: string[] };

/**
 * Which Justo price list is used where. Saved in settings; until then guessed from the names
 * ("Mesa…" for tables, "Delivery…" for web/delivery, "Promo…" hidden).
 */
export async function getMenuRoles(): Promise<MenuRoles> {
  const menus = await listMenus();
  const ids = new Set(menus.map((m) => m.id));
  const [mesa, legacy, delivery, hidden] = await Promise.all([getSetting("menu_mesa"), getSetting("dine_in_menu_id"), getSetting("menu_delivery"), getSetting("menus_hidden")]);
  const byName = (re: RegExp) => menus.find((m) => re.test(m.name))?.id ?? null;
  return {
    mesa: [mesa, legacy].find((v) => v && ids.has(v)) ?? byName(/mesa|local|sal[oó]n|pos/i) ?? menus[0]?.id ?? null,
    delivery: (delivery && ids.has(delivery) ? delivery : null) ?? byName(/delivery|web|app/i),
    hidden: hidden != null ? hidden.split(",").filter((v) => ids.has(v)) : menus.filter((m) => /promo/i.test(m.name)).map((m) => m.id),
  };
}

/** Price list used for dine-in tables. */
export async function getDineInMenuId(): Promise<string | null> {
  return (await getMenuRoles()).mesa;
}

export async function getSchedules(): Promise<Map<string, CategorySchedule>> {
  const rows = await q<CategorySchedule>("SELECT category_id, channel, mode, days, from_minute, to_minute FROM category_schedules").catch(() => []);
  return new Map(rows.map((r) => [`${r.category_id}:${r.channel}`, r]));
}

export async function getStoreId(): Promise<string | null> {
  const r = await q<{ id: string }>("SELECT id FROM stores ORDER BY created_at LIMIT 1");
  return r[0]?.id ?? null;
}

// ───────── Floor plan ─────────
export type FloorTable = {
  id: string; name: string; sector_id: string | null; sector: string | null; max_capacity: number;
  tab_id: string | null; tab_code: string | null; opened_at: Date | null; guests: number | null; total: number | null; items: number | null; pending_kitchen: number | null;
};

export async function floorPlan() {
  return q<FloorTable>(`
    SELECT dt.id, dt.name, dt.sector_id, s.name AS sector, dt.max_capacity,
           t.id AS tab_id, t.code AS tab_code, t.opened_at, t.guests,
           (SELECT COALESCE(SUM(i.quantity * (i.unit_price + COALESCE((SELECT SUM(m.unit_price*m.quantity) FROM tab_item_modifiers m WHERE m.tab_item_id=i.id),0))),0)
              FROM tab_items i WHERE i.tab_id=t.id AND i.voided_at IS NULL) AS total,
           (SELECT COALESCE(SUM(i.quantity),0) FROM tab_items i WHERE i.tab_id=t.id AND i.voided_at IS NULL AND i.name NOT IN ('Uber Delivery','Despacho')) AS items,
           (SELECT COUNT(*) FROM tab_items i WHERE i.tab_id=t.id AND i.voided_at IS NULL AND i.sent_to_kitchen_at IS NULL) AS pending_kitchen
    FROM dining_tables dt
    LEFT JOIN sectors s ON s.id = dt.sector_id
    LEFT JOIN tab_tables tt ON tt.table_id = dt.id AND tt.tab_id IN (SELECT id FROM tabs WHERE status='open')
    LEFT JOIN tabs t ON t.id = tt.tab_id
    WHERE dt.active=1
    ORDER BY s.sort_index, s.name, CAST(dt.name AS UNSIGNED), dt.name`);
}

export async function openVirtualTabs() {
  return q<{ id: string; code: string; customer_name: string | null; service: string; opened_at: Date }>(`
    SELECT id, code, customer_name, service, opened_at FROM tabs
    WHERE status='open' AND type='virtual' AND origin='pos' ORDER BY opened_at`);
}

// ───────── Tab detail ─────────
export type TabItem = {
  id: string; product_id: string | null; /** Restaurant that cooks it when it is not this one. */ brand: string | null; name: string; unit_price: number; quantity: number; comment: string | null;
  sent_to_kitchen_at: Date | null; kitchen_status: string; modifiers: { name: string; unit_price: number; quantity: number; group: string | null; sort: number | null }[];
};
export type TabDetail = {
  id: string; code: string; status: string; type: string; service: string; guests: number; customer_name: string | null;
  channel: string | null; channel_state: string | null; customer_phone: string | null; delivery_address: string | null; notes: string | null;
  opened_at: Date; closed_at: Date | null; void_reason: string | null; menu_id: string | null;
  justo_tab_id: string | null; boleta_folio: number | null; boleta_error: string | null; sister_error: string | null; club_member_id: string | null; club_name: string | null; club_points: number | null; tables: { id: string; name: string }[];
  items: TabItem[]; payments: { id: string; method: string; amount: number; tip_amount: number; created_at: Date }[];
  discounts: { id: string; name: string; amount: number; /** Prize of the club. */ club_state?: string | null }[];
  subtotal: number; discountTotal: number; paid: number; balance: number;
};

export const lineTotal = (i: Pick<TabItem, "unit_price" | "quantity" | "modifiers">) =>
  i.quantity * (i.unit_price + i.modifiers.reduce((s, m) => s + m.unit_price * m.quantity, 0));

export async function getTab(id: string): Promise<TabDetail | null> {
  const [tab] = await q<Omit<TabDetail, "tables" | "items" | "payments" | "discounts" | "subtotal" | "discountTotal" | "paid" | "balance">>(
    "SELECT id, code, status, type, service, guests, customer_name, channel, channel_state, customer_phone, delivery_address, notes, opened_at, closed_at, void_reason, menu_id, justo_tab_id, boleta_folio, boleta_error, sister_error, club_member_id, club_name, club_points FROM tabs WHERE id=?", [id]);
  if (!tab) return null;
  const [tables, items, mods, payments, discounts] = await Promise.all([
    q<{ id: string; name: string }>("SELECT dt.id, dt.name FROM tab_tables tt JOIN dining_tables dt ON dt.id=tt.table_id WHERE tt.tab_id=?", [id]),
    q<Omit<TabItem, "modifiers">>(`SELECT id, product_id, brand, name, unit_price, quantity, comment, sent_to_kitchen_at, kitchen_status
       FROM tab_items WHERE tab_id=? AND voided_at IS NULL ORDER BY created_at`, [id]),
    q<{ tab_item_id: string; name: string; unit_price: number; quantity: number; group: string | null; sort: number | null }>(`
       SELECT m.tab_item_id, m.name, m.unit_price, m.quantity, COALESCE(m.group_name, mg.name) AS \`group\`, m.group_sort AS sort
       FROM tab_item_modifiers m ${MOD_JOIN_SQL}
       JOIN tab_items i ON i.id=m.tab_item_id WHERE i.tab_id=? ORDER BY COALESCE(m.group_sort, 999), m.name`, [id]),
    q<TabDetail["payments"][number]>(`SELECT p.id, COALESCE(pm.name,'?') AS method, p.amount, p.tip_amount, p.created_at
       FROM tab_payments p LEFT JOIN payment_methods pm ON pm.id=p.method_id WHERE p.tab_id=? AND p.voided_at IS NULL ORDER BY p.created_at`, [id]),
    q<TabDetail["discounts"][number]>("SELECT id, name, amount, club_state FROM tab_discounts WHERE tab_id=? AND voided_at IS NULL", [id]),
  ]);
  const fullItems = items.map((i) => ({ ...i, modifiers: mods.filter((m) => m.tab_item_id === i.id) }));
  const subtotal = fullItems.reduce((s, i) => s + lineTotal(i), 0);
  const discountTotal = discounts.reduce((s, d) => s + d.amount, 0);
  const paid = payments.reduce((s, p) => s + p.amount, 0);
  return { ...tab, tables, items: fullItems, payments, discounts, subtotal, discountTotal, paid, balance: subtotal - discountTotal - paid };
}

// ───────── Menu for ordering ─────────
export type PosOption = { id: string; name: string; price: number; max_qty: number };
export type PosGroup = { id: string; name: string; min_select: number; max_select: number | null; options: PosOption[] };
export type PosProduct = { id: string; name: string; description: string | null; image_url: string | null; price: number; category_id: string | null; groups: string[]; diet?: Diet[]; /** Subcategory, one of its category's subs. */ sub?: string | null; /** Units sold lately (withSold). */ sold?: number };
export type PosMenu = { categories: { id: string; name: string; subs?: string[] }[]; products: PosProduct[]; groups: Record<string, PosGroup> };

let soldCache: { at: number; map: Map<string, number> } | null = null;
/** Units sold per dish in the last 90 days, counted again every 10 minutes (the hosting is slow and this moves little). */
async function soldLately(): Promise<Map<string, number>> {
  if (soldCache && Date.now() - soldCache.at < 600_000) return soldCache.map;
  const [rows, before] = await Promise.all([
    q<{ product_id: string; n: number }>(`
      SELECT i.product_id, SUM(i.quantity) AS n FROM tab_items i JOIN tabs t ON t.id=i.tab_id
      WHERE i.product_id IS NOT NULL AND i.voided_at IS NULL AND t.status<>'voided' AND i.created_at >= NOW() - INTERVAL 90 DAY
      GROUP BY i.product_id`).catch(() => []),
    q<{ product_id: string; n: number }>("SELECT id AS product_id, sold_before AS n FROM products WHERE sold_before IS NOT NULL AND NOW() < '2027-03-31'").catch(() => []),
  ]);
  const map = new Map<string, number>();
  for (const r of [...rows, ...before]) map.set(r.product_id, (map.get(r.product_id) ?? 0) + Number(r.n));
  soldCache = { at: Date.now(), map };
  return map;
}

/** The menu with the units sold of each dish. Only for the staff screens: the websites must not send sales figures to visitors. */
export async function withSold(menu: PosMenu): Promise<PosMenu> {
  const sold = await soldLately();
  return { ...menu, products: menu.products.map((p) => ({ ...p, sold: sold.get(p.id) ?? 0 })) };
}

/** lang "en": English names and descriptions where the menu has them (websites only: orders and the kitchen always use the Spanish ones). */
export async function getPosMenu(menuId: string, channel: Channel = "mesa", lang: Lang = "es"): Promise<PosMenu> {
  // t = table, c = column: fixed names from this file, never what a visitor sends
  const text = (t: string, c: string) => (lang === "en" ? `COALESCE(NULLIF(${t}.${c}_en, ''), ${t}.${c}) AS ${c}` : `${t}.${c}`);
  const [categories, products, links, groups, options] = await Promise.all([
    q<{ id: string; name: string; subs: string | null }>(`SELECT c.id, ${text("c", "name")}, c.subs FROM categories c WHERE c.active=1 ORDER BY c.sort_index, c.name`),
    q<Omit<PosProduct, "groups" | "diet"> & { diet: string | null }>(`
      SELECT p.id, ${text("p", "name")}, ${text("p", "description")}, p.image_url, pp.price, p.diet, p.sub,
             (SELECT pc.category_id FROM product_categories pc WHERE pc.product_id=p.id LIMIT 1) AS category_id
      FROM products p JOIN product_prices pp ON pp.product_id=p.id AND pp.menu_id=? AND pp.available=1
      WHERE p.active=1 ORDER BY p.sort_index, p.name`, [menuId]),
    q<{ product_id: string; group_id: string }>("SELECT product_id, group_id FROM product_modifier_groups ORDER BY sort_index"),
    q<Omit<PosGroup, "options">>(`SELECT g.id, ${text("g", "name")}, g.min_select, g.max_select FROM modifier_groups g WHERE g.active=1`),
    q<PosOption & { group_id: string }>(`
      SELECT o.id, o.group_id, ${text("o", "name")}, o.max_qty, COALESCE(op.price, 0) AS price
      FROM modifier_options o LEFT JOIN modifier_option_prices op ON op.option_id=o.id AND op.menu_id=?
      WHERE o.active=1 AND (op.available IS NULL OR op.available=1) ORDER BY o.sort_index, o.name`, [menuId]),
  ]);
  const schedules = await getSchedules();
  const openCats = new Set(categories.filter((c) => isOpen(schedules.get(`${c.id}:${channel}`))).map((c) => c.id));
  const visible = products.filter((p) => p.category_id && openCats.has(p.category_id));
  const groupMap: Record<string, PosGroup> = {};
  for (const g of groups) groupMap[g.id] = { ...g, options: options.filter((o) => o.group_id === g.id) };
  const used = new Set(visible.map((p) => p.category_id));
  return {
    categories: categories.filter((c) => used.has(c.id)).map((c) => ({ ...c, // only the subcategories with dishes
      subs: (c.subs ?? "").split("\n").filter((s) => s && visible.some((p) => p.category_id === c.id && p.sub === s)) })),
    products: visible.map((p) => ({ ...p, diet: parseDiet(p.diet), groups: links.filter((l) => l.product_id === p.id && groupMap[l.group_id]).map((l) => l.group_id) })),
    groups: groupMap,
  };
}

export async function listPaymentMethods() {
  return q<{ id: string; name: string; is_cash: number }>("SELECT id, name, is_cash FROM payment_methods WHERE active=1 ORDER BY is_cash DESC, name");
}

// ───────── Kitchen ─────────
/** Order that arrived already accepted in the last 10 minutes: it rings as a new one (sound.tsx). */
export const NEW_ALERT_SQL = "(t.new_alert=1 AND t.channel_state='accepted' AND t.state_changed_at >= NOW() - INTERVAL 10 MINUTE)";

export type KitchenTicket = {
  tab_id: string; code: string; label: string; channel: string | null; service: string; /** The bill is in the other restaurant's app. */ from?: string;
  items: { id: string; product_id: string | null; name: string; quantity: number; comment: string | null; kitchen_status: string; sent_to_kitchen_at: Date; modifiers: ModGroup[] }[];
};

/** How the kitchen sees a cuenta: "Mesa 4", "Uber Eats #A12 · Ana", "Ana". */
export const cuentaLabel = (t: { code: string; channel: string | null; customer_name: string | null; tables: string | null }) =>
  t.tables ? `Mesa ${t.tables}` : t.channel ? `${channelName(t.channel)} #${t.code}${t.customer_name ? ` · ${t.customer_name}` : ""}` : (t.customer_name ?? `Cuenta ${t.code}`);

/** Dishes sent to a kitchen and not delivered yet, by cuenta. `where` is SQL written here, never typed by anybody. */
async function undelivered(where: string): Promise<(KitchenTicket & { channel_state: string | null; status: string })[]> {
  const items = await q<{ id: string; tab_id: string; product_id: string | null; brand: string | null; channel_state: string | null; status: string; code: string; channel: string | null; service: string; customer_name: string | null; tables: string | null;
    name: string; quantity: number; comment: string | null; kitchen_status: string; sent_to_kitchen_at: Date; mods: string | null }>(`
    SELECT i.id, i.tab_id, i.product_id, i.brand, t.code, t.channel, t.channel_state, t.status, t.service, t.customer_name,
           (SELECT GROUP_CONCAT(dt.name SEPARATOR ', ') FROM tab_tables tt JOIN dining_tables dt ON dt.id=tt.table_id WHERE tt.tab_id=t.id) AS tables,
           i.name, i.quantity, i.comment, i.kitchen_status, i.sent_to_kitchen_at,
           (SELECT ${MOD_CONCAT_SQL} FROM tab_item_modifiers m ${MOD_JOIN_SQL} WHERE m.tab_item_id=i.id) AS mods
    FROM tab_items i JOIN tabs t ON t.id=i.tab_id
    WHERE i.voided_at IS NULL AND i.sent_to_kitchen_at IS NOT NULL AND i.kitchen_status IN ('new','preparing','ready')
      AND t.status <> 'voided' AND ${where}
    ORDER BY i.sent_to_kitchen_at, i.created_at, i.id`);
  const tickets = new Map<string, KitchenTicket & { channel_state: string | null; status: string }>();
  for (const i of items) {
    if (!tickets.has(i.tab_id)) {
      tickets.set(i.tab_id, { tab_id: i.tab_id, code: i.code, label: cuentaLabel(i), channel: i.channel, service: i.service, channel_state: i.channel_state, status: i.status, items: [] });
    }
    tickets.get(i.tab_id)!.items.push({ id: i.id, product_id: i.product_id, name: i.brand ? `${i.name} (${BRANDS[i.brand]?.name ?? i.brand})` : i.name, quantity: i.quantity, comment: i.comment, kitchen_status: i.kitchen_status,
      sent_to_kitchen_at: i.sent_to_kitchen_at, modifiers: groupModifiers(parseMods(i.mods)) });
  }
  return [...tickets.values()];
}

/** A dish marked Listo stays on the screens until it is delivered (Shanky, 2026-12-31). One nobody marked as delivered goes after 12 hours. */
export const READY_STAYS = "INTERVAL 12 HOUR";

/** What our kitchen has on our own bills: to be cooked, or Listo and not delivered yet (the other restaurant's bills: sisterTickets in sister.ts). */
export const kitchenQueue = (): Promise<KitchenTicket[]> =>
  undelivered(`i.brand IS NULL AND (i.kitchen_status<>'ready' OR (i.sent_to_kitchen_at >= NOW() - ${READY_STAYS} AND (t.channel_state IS NULL OR t.channel_state IN ('pending','accepted','ready'))))`);

/** Everything the waiter has to take out, of both kitchens. Delivery orders only for whoever works with them. */
export const toDeliver = (delivery: boolean) =>
  undelivered(`(t.status='open' OR i.sent_to_kitchen_at >= NOW() - INTERVAL 6 HOUR) AND ${delivery ? "(t.channel_state IS NULL OR t.channel_state IN ('accepted','ready'))" : "t.channel IS NULL AND t.channel_state IS NULL"}`);

export type ReadyTab = { tab_id: string; label: string; open: boolean; items: { id: string; name: string; quantity: number }[] };

/** Dishes the kitchens marked Listo and nobody has taken to the table yet, for Mesas. Delivery orders wait in Delivery. */
export async function readyToServe(): Promise<ReadyTab[]> {
  const rows = await q<{ id: string; tab_id: string; code: string; status: string; channel: string | null; customer_name: string | null; tables: string | null; name: string; quantity: number }>(`
    SELECT i.id, i.tab_id, t.code, t.status, t.channel, t.customer_name, i.name, i.quantity,
           (SELECT GROUP_CONCAT(dt.name SEPARATOR ', ') FROM tab_tables tt JOIN dining_tables dt ON dt.id=tt.table_id WHERE tt.tab_id=t.id) AS tables
    FROM tab_items i JOIN tabs t ON t.id=i.tab_id
    WHERE i.voided_at IS NULL AND i.sent_to_kitchen_at IS NOT NULL AND i.kitchen_status='ready' AND t.channel IS NULL
      AND (t.status='open' OR (t.status='closed' AND i.sent_to_kitchen_at >= NOW() - INTERVAL 6 HOUR)) -- paid before the food came out
    ORDER BY i.sent_to_kitchen_at, i.created_at, i.id`);
  const tabs = new Map<string, ReadyTab>();
  for (const i of rows) {
    if (!tabs.has(i.tab_id)) tabs.set(i.tab_id, { tab_id: i.tab_id, label: cuentaLabel(i), open: i.status === "open", items: [] });
    tabs.get(i.tab_id)!.items.push({ id: i.id, name: i.name, quantity: i.quantity });
  }
  return [...tabs.values()];
}

// ───────── Delivery ─────────
/** Delivery and app orders are charged with the Delivery price list; everything else with the Mesa list. */
export async function menuForTab(tab: { service?: string | null; channel?: string | null } | null): Promise<{ menuId: string | null; channel: Channel }> {
  const roles = await getMenuRoles();
  return tab && (tab.service === "delivery" || tab.channel)
    ? { menuId: roles.delivery ?? roles.mesa, channel: "delivery" }
    : { menuId: roles.mesa, channel: "mesa" };
}

export type DeliveryOrder = {
  id: string; code: string; channel: string | null; channel_order_id: string | null; channel_state: string; status: string; service: string;
  customer_name: string | null; customer_phone: string | null; delivery_address: string | null; notes: string | null;
  opened_at: Date; state_changed_at: Date | null; channel_total: number | null; total: number; paid: number; pay_status: string | null;
  courier_id: string | null; courier_status: string | null; courier_url: string | null; courier_info: string | null; courier_error: string | null; courier_fee: number | null;
  /** Copied from Justo (src/lib/justo.ts), and why Justo could not be told about it. */ justo_tab_id: string | null; justo_error: string | null;
  items: { name: string; quantity: number; mods: string | null; comment: string | null; kitchen_status: string }[];
};

export async function deliveryBoard(): Promise<DeliveryOrder[]> {
  const tabs = await q<Omit<DeliveryOrder, "items">>(`
    SELECT t.id, t.code, t.channel, t.channel_order_id, t.channel_state, t.status, t.service, t.customer_name, t.customer_phone, t.delivery_address,
           t.notes, t.opened_at, t.state_changed_at, t.channel_total, t.pay_status,
           t.courier_id, t.courier_status, t.courier_url, t.courier_info, t.courier_error, t.courier_fee, t.justo_tab_id, t.justo_error,
           (SELECT COALESCE(SUM(i.quantity * (i.unit_price + COALESCE((SELECT SUM(m.unit_price*m.quantity) FROM tab_item_modifiers m WHERE m.tab_item_id=i.id),0))),0)
              FROM tab_items i WHERE i.tab_id=t.id AND i.voided_at IS NULL)
             - (SELECT COALESCE(SUM(d.amount),0) FROM tab_discounts d WHERE d.tab_id=t.id AND d.voided_at IS NULL) AS total,
           (SELECT COALESCE(SUM(p.amount),0) FROM tab_payments p WHERE p.tab_id=t.id AND p.voided_at IS NULL) AS paid
    FROM tabs t
    WHERE t.channel_state IS NOT NULL AND (
      t.channel_state IN ('pending','accepted','ready')
      OR COALESCE(t.state_changed_at, t.opened_at) >= NOW() - INTERVAL 16 HOUR)
    ORDER BY t.opened_at`);
  if (!tabs.length) return [];
  const items = await q<{ tab_id: string; brand: string | null; name: string; quantity: number; comment: string | null; kitchen_status: string; mods: string | null }>(`
    SELECT i.tab_id, i.brand, i.name, i.quantity, i.comment, i.kitchen_status,
           (SELECT ${MOD_CONCAT_SQL} FROM tab_item_modifiers m ${MOD_JOIN_SQL} WHERE m.tab_item_id=i.id) AS mods
    FROM tab_items i WHERE i.voided_at IS NULL AND i.tab_id IN (?) ORDER BY i.product_id IS NULL AND i.brand IS NULL, i.created_at`, [tabs.map((t) => t.id)]);
  return tabs.map((t) => ({ ...t, total: Number(t.total), paid: Number(t.paid), items: items.filter((i) => i.tab_id === t.id).map((i) => ({ ...i, name: i.brand ? `${i.name} (${BRANDS[i.brand]?.name ?? i.brand})` : i.name, mods: i.mods ? modifiersText(parseMods(i.mods)) : null })) }));
}
