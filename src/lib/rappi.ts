import "server-only";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { db, q, getSetting, getStoreId, getMenuRoles } from "@/lib/pos";

/**
 * Rappi Partners API (https://dev-portal.rappi.com).
 * Flow: Rappi POSTs the full order to our NEW_ORDER webhook → we create a delivery tab →
 * staff (or auto-accept) takes it with PUT orders/{id}/take within 6 minutes, otherwise Rappi cancels it (TIMEOUT).
 * Credentials (client_id / client_secret) come from Rappi's Technical Account Manager.
 */
export const RAPPI_CHANNEL = "rappi";
export const RAPPI_ACCEPT_MS = 6 * 60_000;
const DOMAINS = { development: "https://api.dev.rappi.com", production: "https://api.rappi.cl" } as const;
export type RappiEnv = keyof typeof DOMAINS;
/** Events we subscribe to. Each gets its own URL (…/webhook?event=X) so we never have to guess the event from the body. */
export const RAPPI_EVENTS = ["NEW_ORDER", "ORDER_EVENT_CANCEL", "ORDER_OTHER_EVENT"] as const;

export type RappiConfig = { clientId: string; clientSecret: string; storeId: string; autoAccept: boolean; env: RappiEnv; domain: string; secrets: string[] };

export async function getRappiConfig(): Promise<RappiConfig> {
  const keys = ["rappi_client_id", "rappi_client_secret", "rappi_store_id", "rappi_auto_accept", "rappi_env", "rappi_domain", "rappi_webhook_secret",
    ...RAPPI_EVENTS.map((e) => `rappi_secret_${e}`)];
  const [clientId, clientSecret, storeId, autoAccept, env, domain, manualSecret, ...eventSecrets] = await Promise.all(keys.map(getSetting));
  const e: RappiEnv = env === "production" ? "production" : "development";
  return {
    clientId: clientId ?? "", clientSecret: clientSecret ?? "", storeId: storeId ?? "", autoAccept: autoAccept === "1", env: e,
    // RAPPI_API_BASE: only for local tests against a mock server
    domain: (process.env.RAPPI_API_BASE || domain || DOMAINS[e]).replace(/\/+$/, ""),
    secrets: [manualSecret, ...eventSecrets].filter((s): s is string => !!s),
  };
}

export async function setSetting(k: string, v: string | null) {
  if (v == null) await db().query("DELETE FROM settings WHERE k=?", [k]);
  else await db().query("INSERT INTO settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v=VALUES(v)", [k, v]);
}

/**
 * Rappi-Signature: "t=<timestamp>,sign=<hex>". sign = HMAC-SHA256(secret, `${t}.${rawBody}`).
 * Each webhook event has its own secret, so any saved secret may match.
 */
export function verifyRappiSignature(body: string, header: string | null, secrets: string[]) {
  if (!header) return false;
  const parts = Object.fromEntries(header.split(",").map((p) => { const i = p.indexOf("="); return [p.slice(0, i).trim().toLowerCase(), p.slice(i + 1).trim()]; }));
  if (!parts.t || !parts.sign) return false;
  const b = Buffer.from(parts.sign.toLowerCase());
  return secrets.some((key) => {
    const a = Buffer.from(createHmac("sha256", key).update(`${parts.t}.${body}`).digest("hex"));
    return a.length === b.length && timingSafeEqual(a, b);
  });
}

/** Token for the integrator (valid 1 week). Cached in settings and renewed a day early. */
export async function getRappiToken(force = false): Promise<string> {
  const cfg = await getRappiConfig();
  if (!cfg.clientId || !cfg.clientSecret) throw new Error("Falta el client_id o el client_secret de Rappi.");
  if (!force) {
    const [token, exp] = await Promise.all([getSetting("rappi_token"), getSetting("rappi_token_exp")]);
    if (token && exp && Number(exp) > Date.now() + 86400_000) return token;
  }
  const res = await fetch(`${cfg.domain}/restaurants/auth/v1/token/login/integrations`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: cfg.clientId, client_secret: cfg.clientSecret }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw new Error(`Rappi rechazó las credenciales: ${data.message ?? data.error_description ?? data.error ?? res.status}`);
  await setSetting("rappi_token", data.access_token);
  await setSetting("rappi_token_exp", String(Date.now() + (data.expires_in ? data.expires_in * 1000 : 7 * 86400_000)));
  return data.access_token;
}

const API = "/api/v2/restaurants-integrations-public-api";

export async function rappiFetch(path: string, init: RequestInit = {}) {
  const { domain } = await getRappiConfig();
  const call = async (token: string) => fetch(domain + API + path, {
    ...init, headers: { "x-authorization": `Bearer ${token}`, "Content-Type": "application/json", ...init.headers },
  });
  let res = await call(await getRappiToken());
  if (res.status === 401) res = await call(await getRappiToken(true));
  if (!res.ok) throw new Error(`Rappi respondió ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res;
}

const isTest = (orderId: string) => orderId.startsWith("test-");

export async function takeRappiOrder(orderId: string) {
  if (isTest(orderId)) return;
  // Rappi asks to retry with backoff when take fails (network hiccups); 3 tries within a few seconds.
  let last: unknown;
  for (const wait of [0, 1500, 4000]) {
    if (wait) await new Promise((r) => setTimeout(r, wait));
    try { await rappiFetch(`/orders/${encodeURIComponent(orderId)}/take`, { method: "PUT" }); return; } catch (e) { last = e; }
  }
  throw last;
}

/** Turns the store on or off in Rappi (PUT availability/stores). */
export async function setRappiStore(on: boolean) {
  const { storeId } = await getRappiConfig();
  await rappiFetch("/availability/stores", { method: "PUT", body: JSON.stringify({ turn_on: on ? [storeId] : [], turn_off: on ? [] : [storeId] }) });
}

export async function rejectRappiOrder(orderId: string, reason: string) {
  if (isTest(orderId)) return;
  await rappiFetch(`/orders/${encodeURIComponent(orderId)}/reject`, { method: "PUT", body: JSON.stringify({ reason }) });
}

/** Only matters for stores with manual pickup; otherwise Rappi moves taken orders to ready by itself. Best effort, once. */
export async function rappiReadyForPickup(orderId: string) {
  if (isTest(orderId)) return;
  await rappiFetch(`/orders/${encodeURIComponent(orderId)}/ready-for-pickup`, { method: "POST" }).catch((e) => console.warn("[rappi ready]", orderId, (e as Error).message));
}

// ───────── Order → tab ─────────
type RappiSub = { sku?: string | null; id?: string | number | null; name?: string; type?: string; price?: number | null; quantity?: number | null };
type RappiItem = RappiSub & { comments?: string | null; subitems?: RappiSub[] | null };
export type RappiOrderDetail = {
  order_id: string | number; created_at?: string; delivery_method?: string; payment_method?: string; delivery_operation_type?: string;
  cooking_time?: number; delivery_information?: { complete_address?: string; street_name?: string; street_number?: string; neighborhood?: string; complement?: string; city?: string } | null;
  totals?: { total_products?: number; total_discounts?: number; total_order?: number; total_to_pay?: number; charges?: { shipping?: number; service_fee?: number } } | null;
  items?: RappiItem[] | null;
  customer?: { first_name?: string; last_name?: string; phone_number?: string; document_number?: string } | null;
  store?: { internal_id?: string | number; external_id?: string; name?: string } | null;
  comments?: string | null;
};
/** Rappi sends `{ order_detail, customer, store }` (same as GET orders). Older samples nest customer/store inside order_detail. */
export type RappiOrder = { order_detail: RappiOrderDetail; customer?: RappiOrderDetail["customer"]; store?: RappiOrderDetail["store"] };

export function normalizeRappiOrders(body: unknown): RappiOrder[] {
  const list = Array.isArray(body) ? body : [body];
  return list.flatMap((x) => {
    const o = x as Partial<RappiOrder> & Partial<RappiOrderDetail>;
    const detail = (o.order_detail ?? (o.order_id != null ? o : null)) as RappiOrderDetail | null;
    if (!detail || detail.order_id == null) return [];
    return [{ order_detail: detail, customer: o.customer ?? detail.customer, store: o.store ?? detail.store }];
  });
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const num = (n: unknown) => (typeof n === "number" ? n : Number(n) || 0);

type LineMod = { name: string; unit: number; qty: number; optionId: string | null };
type Line = { productId: string | null; name: string; qty: number; unit: number; comment: string | null; mods: LineMod[] };

/** Rappi cart → bill lines. Dishes match our menu by SKU (our product id) or by name. */
async function toLines(d: RappiOrderDetail): Promise<Line[]> {
  const products = await q<{ id: string; name: string }>("SELECT id, name FROM products WHERE active=1");
  const optionIds = new Set((await q<{ id: string }>("SELECT id FROM modifier_options")).map((o) => o.id));
  const byId = new Map(products.map((p) => [p.id, p]));
  const byName = new Map(products.map((p) => [norm(p.name), p]));
  const raw = (d.items ?? []).map((it) => {
    const qty = Math.max(1, num(it.quantity) || 1);
    const mods = (it.subitems ?? []).map((s) => {
      const ref = [s.sku, s.id].map((x) => (x == null ? "" : String(x))).find((x) => optionIds.has(x)) ?? null;
      return { name: s.name ?? "Opción", qty: Math.max(1, num(s.quantity) || 1), price: num(s.price), optionId: ref };
    });
    const ref = [it.sku, it.id].map((x) => (x == null ? "" : String(x))).find((x) => byId.has(x));
    const match = ref ? byId.get(ref) : byName.get(norm(it.name ?? ""));
    return { productId: match?.id ?? null, name: match?.name ?? it.name ?? "Producto", qty, price: num(it.price), comment: it.comments?.trim() || null, mods };
  });
  // Rappi's docs don't say whether item price is per unit or per line, nor whether subitem prices are per unit of the dish.
  // Try each reading and keep the one that adds up to the order's product total.
  const target = num(d.totals?.total_products);
  const readings = [
    { itemPerUnit: true, modsPerDish: true }, { itemPerUnit: true, modsPerDish: false },
    { itemPerUnit: false, modsPerDish: true }, { itemPerUnit: false, modsPerDish: false },
  ].map(({ itemPerUnit, modsPerDish }) => raw.map((l) => {
    const mods = l.mods.map((m) => ({ name: m.name, optionId: m.optionId, qty: m.qty, unit: modsPerDish ? m.price : Math.round(m.price / l.qty) }));
    return { productId: l.productId, name: l.name, qty: l.qty, comment: l.comment, mods, unit: itemPerUnit ? l.price : Math.round(l.price / l.qty) };
  }));
  const sum = (ls: Line[]) => ls.reduce((s, l) => s + l.qty * (l.unit + l.mods.reduce((a, m) => a + m.unit * m.qty, 0)), 0);
  if (!target) return readings[0];
  return readings.reduce((best, r) => (Math.abs(sum(r) - target) < Math.abs(sum(best) - target) ? r : best));
}

/** Creates (once) the delivery tab for a Rappi order. Returns the tab id. */
export async function ingestRappiOrder(order: RappiOrder): Promise<string> {
  const d = order.order_detail;
  const orderId = String(d.order_id);
  const [existing] = await q<{ id: string }>("SELECT id FROM tabs WHERE channel=? AND channel_order_id=?", [RAPPI_CHANNEL, orderId]);
  if (existing) return existing.id;
  const storeId = await getStoreId();
  if (!storeId) throw new Error("No hay local configurado.");
  const { delivery } = await getMenuRoles();
  const lines = await toLines(d);
  const c = order.customer ?? {};
  const name = [c.first_name, c.last_name].filter(Boolean).join(" ") || null;
  const di = d.delivery_information;
  const street = di ? di.complete_address || [di.street_name, di.street_number].filter(Boolean).join(" ") : "";
  const address = street ? [street, di?.complement, di?.neighborhood].filter(Boolean).join(", ") : null;
  const pickup = /pick|retiro/i.test(d.delivery_method ?? "");
  const cash = /cash|efectivo/i.test(d.payment_method ?? "");
  const notes = [d.comments, cash ? `PAGO EN EFECTIVO: cobrar $${num(d.totals?.total_to_pay || d.totals?.total_order).toLocaleString("es-CL")}` : ""].filter(Boolean).join(" · ") || null;
  const total = num(d.totals?.total_products) - num(d.totals?.total_discounts);
  const id = randomUUID();
  try {
    await db().query(`INSERT INTO tabs (id, store_id, code, type, origin, service, channel, channel_order_id, channel_state, customer_name, customer_phone,
        delivery_address, menu_id, notes, channel_total, channel_data, state_changed_at)
      VALUES (?,?,?,'virtual','channel',?,?,?,'pending',?,?,?,?,?,?,?,NOW())`,
      [id, storeId, orderId.slice(-6).toUpperCase(), pickup ? "paraLlevar" : "delivery", RAPPI_CHANNEL, orderId,
        name, c.phone_number ?? null, pickup ? null : address || null, delivery, notes, total > 0 ? total : null, JSON.stringify(order)]);
  } catch (err) {
    if ((err as { code?: string }).code === "ER_DUP_ENTRY") {
      const [t] = await q<{ id: string }>("SELECT id FROM tabs WHERE channel=? AND channel_order_id=?", [RAPPI_CHANNEL, orderId]);
      return t.id;
    }
    throw err;
  }
  for (const l of lines) {
    const itemId = randomUUID();
    await db().query("INSERT INTO tab_items (id, tab_id, product_id, name, unit_price, quantity, comment) VALUES (?,?,?,?,?,?,?)",
      [itemId, id, l.productId, l.name, l.unit, l.qty, l.comment]);
    for (const [i, m] of l.mods.entries()) {
      await db().query("INSERT INTO tab_item_modifiers (id, tab_item_id, option_id, name, unit_price, quantity, group_name, group_sort) VALUES (?,?,?,?,?,?,?,?)",
        [randomUUID(), itemId, m.optionId, m.name, m.unit, m.qty, null, i]);
    }
  }
  return id;
}

/** Accept in our app and in Rappi, and send the dishes to the kitchen. */
export async function acceptRappiTab(tabId: string, orderId: string) {
  await takeRappiOrder(orderId);
  await db().query("UPDATE tabs SET channel_state='accepted', state_changed_at=NOW() WHERE id=? AND channel_state='pending'", [tabId]);
  await db().query("UPDATE tab_items SET sent_to_kitchen_at=NOW() WHERE tab_id=? AND sent_to_kitchen_at IS NULL AND voided_at IS NULL", [tabId]);
}

export async function handleNewRappiOrder(order: RappiOrder) {
  const tabId = await ingestRappiOrder(order);
  if ((await getRappiConfig()).autoAccept) {
    const [t] = await q<{ channel_state: string }>("SELECT channel_state FROM tabs WHERE id=?", [tabId]);
    if (t?.channel_state === "pending") await acceptRappiTab(tabId, String(order.order_detail.order_id));
  }
  return tabId;
}

export async function cancelFromRappi(orderId: string) {
  await db().query(`UPDATE tabs SET channel_state='cancelled', status=IF(status='open','voided',status), void_reason='Cancelado en Rappi',
    state_changed_at=NOW() WHERE channel=? AND channel_order_id=?`, [RAPPI_CHANNEL, orderId]);
}

/**
 * Backup for when a webhook doesn't arrive (e.g. the hosting blocks it): asks Rappi for new orders.
 * GET orders hands each order out only once, so we save them all right away.
 */
export async function pullRappiOrders(): Promise<number> {
  const { storeId } = await getRappiConfig();
  const qs = storeId ? `?storeId=${encodeURIComponent(storeId)}` : "";
  const fresh = normalizeRappiOrders(await (await rappiFetch(`/orders${qs}`)).json().catch(() => []));
  const sent = normalizeRappiOrders(await (await rappiFetch(`/orders/status/sent${qs}`)).json().catch(() => []));
  let n = 0;
  for (const o of [...fresh, ...sent]) {
    const [had] = await q<{ id: string }>("SELECT id FROM tabs WHERE channel=? AND channel_order_id=?", [RAPPI_CHANNEL, String(o.order_detail.order_id)]);
    if (had) continue;
    await handleNewRappiOrder(o);
    n++;
  }
  return n;
}

/** Subscribes our webhook URL to each event in Rappi and saves the signing secret Rappi returns. */
export async function registerRappiWebhooks(baseUrl: string) {
  const { storeId } = await getRappiConfig();
  const done: string[] = [];
  for (const event of RAPPI_EVENTS) {
    const url = `${baseUrl}?event=${event}`;
    const res = await rappiFetch("/webhook", {
      method: "POST",
      body: JSON.stringify({ event, data: [{ url, ...(storeId ? { stores: [storeId] } : {}) }] }),
    });
    const data = await res.json().catch(() => ({}));
    const secret = (Array.isArray(data) ? data[0]?.secret : data.secret) as string | undefined;
    if (secret) await setSetting(`rappi_secret_${event}`, secret);
    done.push(event);
  }
  return done;
}
