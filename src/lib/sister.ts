import "server-only";
import { createHash, createHmac } from "node:crypto";
import { BRAND, SISTER } from "./brand";
import { BRANDS } from "./brands";
import { verifyDeploySignature } from "./deploy";
import { READY_STAYS, cuentaLabel, db, getMenuRoles, getPosMenu, q, withSold, type KitchenTicket, type PosMenu } from "./pos";
import { groupModifiers, type ModLine } from "./modifiers";
import { sisterNet } from "./cuenta-status";
import type { Channel } from "./schedule";
import type { ClubOp } from "./club";
import type { JustoTab } from "./justo";
import type { StockOp } from "./inventory";

/**
 * One bill with dishes of both restaurants. Each restaurant has its own app and its own database, so:
 * - The app where the cuenta is opened keeps the whole bill and the payment. Dishes of the other restaurant are
 *   ordinary tab_items with `brand` set (and no product_id, which belongs to our own menu).
 * - A copy of those dishes is sent to the other app (tables sister_tabs / sister_items), whose Cocina cooks them.
 *   Its "Preparando / Listo / Entregado" comes back here.
 * The apps talk through POST /api/sister, signed with DEPLOY_SECRET (the same in both). Both directions send the
 * current state, never a change, so anything that fails is simply sent again later (syncSister).
 */

const ORDER = "'new','preparing','ready','served'"; // a dish only moves forward, so both apps can report it safely
const STATUSES = ["new", "preparing", "ready", "served"] as const;
type Status = (typeof STATUSES)[number];

type Snapshot = {
  id: string; code: string; label: string; channel: string | null; service: string; status: string;
  closedAt: number | null; discount: number;
  items: { id: string; productId: string | null; name: string; price: number; extra: number; quantity: number; comment: string | null; mods: ModLine[]; sentAt: number; status: Status; voided: boolean }[];
};
type Message =
  | { op: "menu" }
  | { op: "tab"; at: number; tab: Snapshot }
  | { op: "status"; items: { id: string; status: Status }[] }
  | { op: "club"; club: ClubOp }
  | { op: "stock"; stock: StockOp }
  | { op: "printcert" }
  | { op: "shop"; on: boolean | null; by: string }
  | { op: "justo"; at: number; readFrom: number; storeId: string; tabs: JustoTab[]; used: number };

// ───────── Signed calls between the two apps ─────────
const key = () => process.env.DEPLOY_SECRET ? `sister:${process.env.DEPLOY_SECRET}` : null;
export const sisterReady = () => !!key();
export const sisterBase = () => (process.env.SISTER_APP_URL || SISTER.staffOrigin).replace(/\/$/, "");

/** The other app gave no answer at all (as opposed to refusing one message). */
class NoAnswer extends Error {}

/** Signed call to the other app. */
export async function callSister<T>(message: Message, timeout = 8000): Promise<T> {
  const secret = key();
  if (!secret) throw new Error("falta DEPLOY_SECRET en esta app");
  const body = JSON.stringify({ from: BRAND.key, ...message });
  const time = String(Date.now());
  const signature = createHmac("sha256", secret).update(`${time}.${createHash("sha256").update(body).digest("hex")}`).digest("hex");
  let res: Response;
  try {
    res = await fetch(`${sisterBase()}/api/sister`, {
      method: "POST", body, cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(timeout),
      headers: { "Content-Type": "application/json", "X-Sister-Time": time, "X-Sister-Signature": signature },
    });
  } catch (e) {
    throw new NoAnswer((e as Error).name === "TimeoutError" ? `la app de ${SISTER.name} no respondió` : `no hay conexión con la app de ${SISTER.name}`);
  }
  if (!res.ok) throw new Error(`la app de ${SISTER.name} respondió ${res.status}`);
  return (await res.json()) as T;
}

/** Answers a call from the other app. Returns null when the signature is not valid. */
export async function handleSisterCall(body: Buffer, time: string | null, signature: string | null): Promise<object | null> {
  const secret = key();
  if (!secret || !verifyDeploySignature(secret, time, signature, body)) return null;
  const m = JSON.parse(body.toString("utf8")) as Message & { from: string };
  if (m.from !== SISTER.key) return null;
  if (m.op === "menu") return menusForSister();
  if (m.op === "tab") return { items: await saveSisterTab(m.from, m.at, m.tab) };
  if (m.op === "status") { await applyStatuses(m.items); return { ok: true }; }
  if (m.op === "club") return (await import("./club")).clubForSister(m.club);
  if (m.op === "stock") return (await import("./inventory")).stockForSister(m.stock);
  if (m.op === "printcert") return (await import("./print-cert")).printCertForSister();
  if (m.op === "shop") return (await import("./shop")).shopFromSister(m);
  if (m.op === "justo") return (await import("./justo")).justoFromSister(m);
  throw new Error("Operación desconocida");
}

// ───────── Menu of the other restaurant ─────────
type SisterMenus = Record<Channel, PosMenu>;
const EMPTY: PosMenu = { categories: [], products: [], groups: {} };

async function menusForSister(): Promise<SisterMenus> {
  const roles = await getMenuRoles();
  const delivery = roles.delivery ?? roles.mesa;
  const [mesa, deliv] = await Promise.all([
    roles.mesa ? getPosMenu(roles.mesa, "mesa").then(withSold) : EMPTY,
    delivery ? getPosMenu(delivery, "delivery").then(withSold) : EMPTY,
  ]);
  return { mesa, delivery: deliv };
}

const FRESH = 60_000;
let menuCache: { at: number; menus: SisterMenus } | null = null;
let menuLoading: Promise<SisterMenus> | null = null;
let menuFailed: { at: number; error: string } | null = null;

function loadMenus() {
  menuLoading ??= (async () => {
    try {
      const menus = await callSister<SisterMenus>({ op: "menu" });
      for (const m of [menus.mesa, menus.delivery])
        for (const p of m.products) if (p.image_url?.startsWith("/")) p.image_url = sisterBase() + p.image_url;
      menuCache = { at: Date.now(), menus };
      menuFailed = null;
      await db().query("INSERT INTO sister_cache (k, v) VALUES ('menus', ?) ON DUPLICATE KEY UPDATE v=VALUES(v)", [JSON.stringify(menus)]);
      return menus;
    } catch (e) {
      menuFailed = { at: Date.now(), error: (e as Error).message };
      throw e;
    } finally { menuLoading = null; }
  })();
  return menuLoading;
}

/** The other restaurant's menu for this kind of order. The last copy is used while its app does not answer. */
export async function getSisterMenu(channel: Channel): Promise<{ menu: PosMenu; error: string | null }> {
  if (!menuCache) {
    const [saved] = await q<{ v: string }>("SELECT v FROM sister_cache WHERE k='menus'");
    if (saved) menuCache = { at: 0, menus: JSON.parse(saved.v) as SisterMenus };
  }
  const recentlyFailed = menuFailed && Date.now() - menuFailed.at < 30_000;
  if (menuCache) {
    if (Date.now() - menuCache.at > FRESH && !recentlyFailed) void loadMenus().catch(() => {});
    return { menu: menuCache.menus[channel], error: null };
  }
  if (recentlyFailed) return { menu: EMPTY, error: menuFailed!.error };
  try { return { menu: (await loadMenus())[channel], error: null }; }
  catch (e) { return { menu: EMPTY, error: (e as Error).message }; }
}

// ───────── This app has the bill: send the other kitchen its dishes ─────────
async function snapshot(tabId: string): Promise<Snapshot | null> {
  const [t] = await q<{ code: string; channel: string | null; service: string; status: string; customer_name: string | null; closed: number | null; tables: string | null; discounts: number }>(`
    SELECT t.code, t.channel, t.service, t.status, t.customer_name, UNIX_TIMESTAMP(t.closed_at) AS closed,
      (SELECT GROUP_CONCAT(dt.name SEPARATOR ', ') FROM tab_tables tt JOIN dining_tables dt ON dt.id=tt.table_id WHERE tt.tab_id=t.id) AS tables,
      (SELECT COALESCE(SUM(d.amount),0) FROM tab_discounts d WHERE d.tab_id=t.id AND d.voided_at IS NULL) AS discounts
    FROM tabs t WHERE t.id=?`, [tabId]);
  if (!t) return null;
  const [items, mods] = await Promise.all([
    q<{ id: string; brand: string | null; sister_product_id: string | null; name: string; unit_price: number; quantity: number; comment: string | null; sent: number | null; kitchen_status: Status; voided: number }>(`
      SELECT id, brand, sister_product_id, name, unit_price, quantity, comment, UNIX_TIMESTAMP(sent_to_kitchen_at) AS sent, kitchen_status, voided_at IS NOT NULL AS voided
      FROM tab_items WHERE tab_id=? ORDER BY created_at, id`, [tabId]),
    q<ModLine & { tab_item_id: string; unit_price: number }>(`SELECT m.tab_item_id, m.name, m.unit_price, m.quantity, m.group_name AS \`group\`, m.group_sort AS sort
      FROM tab_item_modifiers m JOIN tab_items i ON i.id=m.tab_item_id WHERE i.tab_id=? ORDER BY COALESCE(m.group_sort,999), m.name, m.id`, [tabId]),
  ]);
  const extra = (id: string) => mods.filter((m) => m.tab_item_id === id).reduce((s, m) => s + m.unit_price * m.quantity, 0);
  const sum = (list: typeof items) => list.filter((i) => !i.voided).reduce((s, i) => s + i.quantity * (i.unit_price + extra(i.id)), 0);
  const theirs = items.filter((i) => i.brand && i.sent != null);
  const sub = sum(theirs);
  return {
    id: tabId, code: t.code, label: cuentaLabel(t), channel: t.channel, service: t.service, status: t.status,
    closedAt: t.closed == null ? null : Number(t.closed), discount: sub - sisterNet(sum(items), sub, Number(t.discounts)),
    items: theirs.map((i) => ({
      id: i.id, productId: i.sister_product_id, name: i.name, price: i.unit_price, extra: extra(i.id), quantity: i.quantity, comment: i.comment,
      mods: mods.filter((m) => m.tab_item_id === i.id).map(({ name, quantity, group, sort }) => ({ name, quantity, group, sort })),
      sentAt: Number(i.sent), status: i.kitchen_status, voided: !!i.voided,
    })),
  };
}

/** Sends every shared bill whose state the other app does not have yet. */
async function pushTabs() {
  const tabs = await q<{ id: string; sister_hash: string | null }>(`
    SELECT t.id, t.sister_hash FROM tabs t
    WHERE (t.status='open' OR t.sister_error IS NOT NULL OR t.closed_at >= NOW() - INTERVAL 2 DAY)
      AND EXISTS (SELECT 1 FROM tab_items i WHERE i.tab_id=t.id AND i.brand IS NOT NULL AND i.sent_to_kitchen_at IS NOT NULL)`);
  let failed: Error | null = null;
  for (const t of tabs) {
    const at = Date.now(); // before reading, so an older copy can never replace a newer one
    const tab = await snapshot(t.id);
    if (!tab) continue;
    const hash = createHash("sha256").update(JSON.stringify(tab)).digest("hex");
    if (hash === t.sister_hash) continue;
    try {
      const { items } = await callSister<{ items: { id: string; status: Status }[] }>({ op: "tab", at, tab });
      await db().query("UPDATE tabs SET sister_hash=?, sister_error=NULL WHERE id=?", [hash, t.id]);
      await applyStatuses(items);
    } catch (e) {
      await db().query("UPDATE tabs SET sister_error=? WHERE id=?", [(e as Error).message.slice(0, 300), t.id]);
      failed = e as Error;
      if (e instanceof NoAnswer) break; // leave the rest for the next try
    }
  }
  if (failed) throw failed;
}

/** Kitchen progress reported by the other app for dishes on our bills. */
async function applyStatuses(items: { id: string; status: Status }[]) {
  const ids: string[] = [];
  for (const i of items) {
    if (!STATUSES.includes(i.status)) continue;
    const [r] = await db().query(`UPDATE tab_items SET kitchen_status=? WHERE id=? AND brand IS NOT NULL AND FIELD(kitchen_status,${ORDER}) < FIELD(?,${ORDER})`,
      [i.status, i.id, i.status]) as unknown as [{ affectedRows: number }];
    if (r.affectedRows) ids.push(i.id);
  }
  await orderReadyIfDone(ids);
}

/** Delivery / web orders: once the kitchens have everything ready, the order moves to "Listo para entregar". */
export async function orderReadyIfDone(itemIds: string[]) {
  if (!itemIds.length) return;
  await db().query(`UPDATE tabs t SET t.channel_state='ready', t.state_changed_at=NOW()
    WHERE t.channel_state IN ('pending','accepted')
      AND t.id IN (SELECT tab_id FROM (SELECT DISTINCT tab_id FROM tab_items WHERE id IN (?)) x)
      AND NOT EXISTS (SELECT 1 FROM tab_items i WHERE i.tab_id=t.id AND i.voided_at IS NULL AND i.kitchen_status IN ('new','preparing'))`, [itemIds]);
}

// ───────── The other app has the bill: cook our dishes ─────────
async function saveSisterTab(brand: string, at: number, t: Snapshot) {
  const conn = await db().getConnection();
  try {
    await conn.beginTransaction();
    await conn.query("INSERT IGNORE INTO sister_tabs (id, brand, code, label, service, status, stamp) VALUES (?,?,?,?,?,?,0)", [t.id, brand, t.code, t.label, t.service, t.status]);
    const [[old]] = await conn.query("SELECT stamp FROM sister_tabs WHERE id=? FOR UPDATE", [t.id]) as unknown as [[{ stamp: number }]];
    if (Number(old.stamp) <= at) {
      await conn.query("UPDATE sister_tabs SET code=?, label=?, channel=?, service=?, status=?, discount=?, closed_at=FROM_UNIXTIME(?), stamp=? WHERE id=?",
        [t.code, t.label.slice(0, 300), t.channel, t.service, t.status, t.discount, t.closedAt, at, t.id]);
      for (const i of t.items)
        await conn.query(`INSERT INTO sister_items (id, tab_id, product_id, name, unit_price, quantity, comment, mods, sent_at, kitchen_status, status_sent, voided)
          VALUES (?,?,?,?,?,?,?,?,FROM_UNIXTIME(?),?,?,?)
          ON DUPLICATE KEY UPDATE voided=VALUES(voided), quantity=VALUES(quantity),
            kitchen_status=IF(FIELD(kitchen_status,${ORDER}) < FIELD(VALUES(kitchen_status),${ORDER}), VALUES(kitchen_status), kitchen_status)`,
          [i.id, t.id, i.productId, i.name, i.price + i.extra, i.quantity, i.comment, JSON.stringify(i.mods), i.sentAt, i.status, i.status, i.voided ? 1 : 0]);
    }
    await conn.commit();
  } catch (e) { await conn.rollback(); throw e; }
  finally { conn.release(); }
  return q<{ id: string; status: Status }>("SELECT id, kitchen_status AS status FROM sister_items WHERE tab_id=? AND voided=0", [t.id]);
}

/** Our dishes ordered on the other restaurant's bills, for our Cocina. */
export async function sisterTickets(): Promise<KitchenTicket[]> {
  const rows = await q<{ id: string; tab_id: string; product_id: string | null; code: string; label: string; channel: string | null; service: string; brand: string; name: string; quantity: number; comment: string | null; mods: string; kitchen_status: string; sent_at: Date }>(`
    SELECT i.id, i.tab_id, i.product_id, t.code, t.label, t.channel, t.service, t.brand, i.name, i.quantity, i.comment, i.mods, i.kitchen_status, i.sent_at
    FROM sister_items i JOIN sister_tabs t ON t.id=i.tab_id
    WHERE i.voided=0 AND (i.kitchen_status IN ('new','preparing') OR (i.kitchen_status='ready' AND i.sent_at >= NOW() - ${READY_STAYS})) AND t.status<>'voided' ORDER BY i.sent_at, i.name`);
  const tickets = new Map<string, KitchenTicket>();
  for (const i of rows) {
    if (!tickets.has(i.tab_id)) tickets.set(i.tab_id, { tab_id: i.tab_id, code: i.code, label: i.label, channel: i.channel, service: i.service, from: BRANDS[i.brand]?.name ?? i.brand, items: [] });
    tickets.get(i.tab_id)!.items.push({ id: i.id, product_id: i.product_id, name: i.name, quantity: i.quantity, comment: i.comment, kitchen_status: i.kitchen_status,
      sent_to_kitchen_at: i.sent_at, modifiers: groupModifiers(JSON.parse(i.mods) as ModLine[]) });
  }
  return [...tickets.values()];
}

/** Snapshot for the sounds: a dish from the other restaurant's bill rings like one of ours. */
export async function sisterEvents() {
  return (await q<{ id: string; s: string; kc: string | null; sent: number; ready: number }>(`
    SELECT t.id, IF(t.status='voided','voided','open') AS s, t.channel AS kc, COUNT(*) AS sent, SUM(i.kitchen_status IN ('ready','served')) AS ready
    FROM sister_tabs t JOIN sister_items i ON i.tab_id=t.id AND i.voided=0
    WHERE i.sent_at >= NOW() - INTERVAL 12 HOUR GROUP BY t.id, t.status, t.channel`)).map((r) => ({ ...r, c: null, ch: null, sent: Number(r.sent), ready: Number(r.ready) }));
}

/** Tells the other app how far our kitchen is with its dishes. */
async function pushStatuses() {
  const items = await q<{ id: string; status: Status }>("SELECT id, kitchen_status AS status FROM sister_items WHERE kitchen_status<>status_sent LIMIT 200");
  if (!items.length) return;
  await callSister({ op: "status", items });
  for (const i of items) await db().query("UPDATE sister_items SET status_sent=? WHERE id=?", [i.status, i.id]);
}

/** Our dishes sold on the other restaurant's bills closed in [from, to), or since `from`. */
export async function soldAtSister(from: Date, to = new Date(Date.now() + 60_000)) {
  const tabs = (await q<{ id: string; closed_at: Date; discount: number; subtotal: number }>(`
    SELECT t.id, t.closed_at, t.discount, SUM(i.quantity*i.unit_price) AS subtotal
    FROM sister_tabs t JOIN sister_items i ON i.tab_id=t.id AND i.voided=0
    WHERE t.status='closed' AND t.closed_at >= ? AND t.closed_at < ? GROUP BY t.id, t.closed_at, t.discount`, [from, to]))
    .map((t) => ({ ...t, subtotal: Number(t.subtotal), total: Number(t.subtotal) - t.discount }));
  const products = tabs.length ? await q<{ name: string; category: string | null; qty: number; amount: number }>(`
    SELECT i.name, (SELECT c.name FROM product_categories pc JOIN categories c ON c.id=pc.category_id WHERE pc.product_id=i.product_id ORDER BY c.sort_index LIMIT 1) AS category,
      SUM(i.quantity) AS qty, SUM(i.quantity*i.unit_price) AS amount
    FROM sister_items i WHERE i.voided=0 AND i.tab_id IN (?) GROUP BY i.name, category`, [tabs.map((t) => t.id)]) : [];
  return { tabs, products };
}

// ───────── Keeping both apps equal ─────────
let running: Promise<void> | null = null;
let again = false;
let lastRun = 0;

async function runSync() {
  for (const [name, step] of [["bills", pushTabs], ["kitchen progress", pushStatuses], ["club", async () => (await import("./club")).pushClub()],
    ["inventory", async () => (await import("./inventory")).pushStock()]] as const)
    try { await step(); } catch (e) { console.error(`sister ${name}:`, (e as Error).message); }
}

/** Sends whatever is pending, both ways. Never throws: a failed bill shows a warning and is tried again. */
export function syncSister(): Promise<void> {
  if (running) { again = true; return running; }
  running = (async () => {
    try { do { again = false; await runSync(); } while (again); }
    finally { lastRun = Date.now(); running = null; }
  })();
  return running;
}

/** Called by screens that refresh by themselves: retries in the background, at most every 8 seconds. */
export function syncSisterSoon() {
  if (!running && Date.now() - lastRun > 8000) void syncSister();
}
