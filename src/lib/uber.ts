import "server-only";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { db, q, getSetting, getStoreId, getMenuRoles } from "@/lib/pos";
import { RAPPI_CHANNEL, takeRappiOrder } from "@/lib/rappi";
import { acceptInJusto } from "@/lib/justo";
import { BRAND } from "@/lib/brand";

/**
 * Uber Eats Marketplace API (https://developer.uber.com/docs/eats).
 * Flow: Uber POSTs a webhook "orders.notification" → we fetch the order (GET /v2/eats/order/{id}) →
 * create a delivery tab → staff (or auto-accept) accepts it with POST /v1/eats/orders/{id}/accept_pos_order
 * within 11.5 minutes, otherwise Uber cancels it.
 */
// Uber has two separate environments; token and API must come from the same one.
const ENDPOINTS = {
  sandbox: { auth: "https://sandbox-login.uber.com/oauth/v2/token", authorize: "https://sandbox-login.uber.com/oauth/v2/authorize", api: "https://test-api.uber.com" },
  production: { auth: "https://auth.uber.com/oauth/v2/token", authorize: "https://login.uber.com/oauth/v2/authorize", api: "https://api.uber.com" },
} as const;
export type UberEnv = keyof typeof ENDPOINTS;
export async function endpoints() {
  const env: UberEnv = (await getSetting("uber_env")) === "production" ? "production" : "sandbox";
  // UBER_AUTH_URL / UBER_API_BASE: only for local tests against a mock server
  return {
    auth: process.env.UBER_AUTH_URL || ENDPOINTS[env].auth,
    authorize: process.env.UBER_AUTHORIZE_URL || ENDPOINTS[env].authorize,
    api: process.env.UBER_API_BASE || ENDPOINTS[env].api,
  };
}
export const UBER_CHANNEL = "ubereats";

export type UberConfig = { clientId: string; clientSecret: string; storeId: string; autoAccept: boolean; env: UberEnv; signingKey: string };

export async function getUberConfig(): Promise<UberConfig> {
  const [clientId, clientSecret, storeId, autoAccept, env, signingKey] = await Promise.all(
    ["uber_client_id", "uber_client_secret", "uber_store_id", "uber_auto_accept", "uber_env", "uber_signing_key"].map(getSetting));
  return { clientId: clientId ?? "", clientSecret: clientSecret ?? "", storeId: storeId ?? "", autoAccept: autoAccept === "1",
    env: env === "production" ? "production" : "sandbox", signingKey: signingKey ?? "" };
}

export async function setSetting(k: string, v: string | null) {
  if (v == null) await db().query("DELETE FROM settings WHERE k=?", [k]);
  else await db().query("INSERT INTO settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v=VALUES(v)", [k, v]);
}

/**
 * X-Uber-Signature = lowercase hex HMAC-SHA256 of the raw body, keyed with the webhook signing key
 * set in the Uber dashboard (older apps: the client secret). Any of the given keys may match.
 */
export function verifySignature(body: string, signature: string | null, ...keys: string[]) {
  if (!signature) return false;
  const b = Buffer.from(signature.trim().toLowerCase());
  return keys.filter(Boolean).some((key) => {
    const a = Buffer.from(createHmac("sha256", key).update(body).digest("hex"));
    return a.length === b.length && timingSafeEqual(a, b);
  });
}

const BASIC_SCOPES = "eats.order eats.store";
const FULL_SCOPES = "eats.order eats.store eats.store.status.write eats.store.orders.read eats.store.orders.cancel";

/** OAuth client-credentials token, cached in settings (Uber tokens last 30 days, max 100 requests/hour). */
export async function getToken(force = false): Promise<string> {
  const cfg = await getUberConfig();
  if (!cfg.clientId || !cfg.clientSecret) throw new Error("Falta el Client ID o el Client Secret de Uber Eats.");
  if (!force) {
    const [token, exp] = await Promise.all([getSetting("uber_token"), getSetting("uber_token_exp")]);
    if (token && exp && Number(exp) > Date.now() + 3600_000) return token;
  }
  // Ask for the newer store/order scopes too; apps that don't have them enabled get the basic pair.
  const ask = async (scope: string) => {
    const res = await fetch((await endpoints()).auth, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: cfg.clientId, client_secret: cfg.clientSecret, grant_type: "client_credentials", scope }),
    });
    return { res, data: await res.json().catch(() => ({})) };
  };
  let { res, data } = await ask(FULL_SCOPES);
  if (!res.ok && /scope/i.test(`${data.error} ${data.error_description}`)) ({ res, data } = await ask(BASIC_SCOPES));
  if (!res.ok || !data.access_token) throw new Error(`Uber rechazó las credenciales: ${data.error_description ?? data.error ?? res.status}`);
  await setSetting("uber_token_scope", data.scope ?? null);
  await setSetting("uber_token", data.access_token);
  await setSetting("uber_token_exp", String(Date.now() + (data.expires_in ?? 2592000) * 1000));
  return data.access_token;
}

export async function uberFetch(path: string, init: RequestInit = {}) {
  const { api } = await endpoints();
  const call = async (token: string) => fetch(path.startsWith("http") ? path : api + path, {
    ...init, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...init.headers },
  });
  let res = await call(await getToken());
  if (res.status === 401) res = await call(await getToken(true));
  // Uber's servers sometimes answer 502/503 for a moment: try once more
  if (res.status === 502 || res.status === 503) { await new Promise((r) => setTimeout(r, 1500)); res = await call(await getToken()); }
  if (!res.ok) throw new Error(`Uber Eats respondió ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res;
}

const isTest = (orderId: string) => orderId.startsWith("test-");

export async function fetchUberOrder(orderId: string, href?: string): Promise<UberOrder> {
  const { api } = await endpoints();
  const res = await uberFetch(href && href.startsWith(api + "/") ? href : `/v2/eats/order/${encodeURIComponent(orderId)}`);
  return res.json();
}

/** Calls the newer /v1/delivery endpoint; if Uber doesn't know it for this app (404/405), falls back to the older one. */
async function withFallback(primary: () => Promise<unknown>, fallback: () => Promise<unknown>) {
  try { await primary(); }
  catch (e) {
    if (!/respondió (404|405)/.test((e as Error).message)) throw e;
    await fallback();
  }
}

export async function acceptUberOrder(orderId: string) {
  if (isTest(orderId)) return;
  const id = encodeURIComponent(orderId);
  await withFallback(
    () => uberFetch(`/v1/delivery/order/${id}/accept`, { method: "POST", body: JSON.stringify({ accepted_by: BRAND.name, external_reference_id: orderId }) }),
    () => uberFetch(`/v1/eats/orders/${id}/accept_pos_order`, { method: "POST", body: JSON.stringify({ reason: "Aceptado" }) }),
  );
}

export type UberReason = "ITEM_ISSUE" | "KITCHEN_CLOSED" | "CUSTOMER_CALLED_TO_CANCEL" | "RESTAURANT_TOO_BUSY" | "STORE_CLOSED" | "CAPACITY" | "ADDRESS" | "OTHER";
/** Picks Uber's reason code from the text staff typed. */
export function reasonCode(text: string): UberReason {
  const t = text.toLowerCase();
  if (/agotad|stock|no hay|falta/.test(t)) return "ITEM_ISSUE";
  if (/cocina/.test(t)) return "KITCHEN_CLOSED";
  if (/cerrad|cierre/.test(t)) return "STORE_CLOSED";
  if (/ocupad|lleno|demora|mucho/.test(t)) return "RESTAURANT_TOO_BUSY";
  if (/direcci/.test(t)) return "ADDRESS";
  if (/cliente|llam/.test(t)) return "CUSTOMER_CALLED_TO_CANCEL";
  return "OTHER";
}

export async function denyUberOrder(orderId: string, explanation: string) {
  if (isTest(orderId)) return;
  const id = encodeURIComponent(orderId);
  const code = reasonCode(explanation);
  await withFallback(
    () => uberFetch(`/v1/delivery/order/${id}/deny`, { method: "POST", body: JSON.stringify({ deny_reason: { type: code, info: explanation.slice(0, 200) } }) }),
    () => uberFetch(`/v1/eats/orders/${id}/deny_pos_order`, { method: "POST", body: JSON.stringify({ reason: { explanation, code: code === "OTHER" ? "STORE_CLOSED" : code } }) }),
  );
}

/** Cancels an order that was already accepted (POST /v1/delivery/order/{id}/cancel). */
export async function cancelUberOrder(orderId: string, explanation: string) {
  if (isTest(orderId)) return;
  await uberFetch(`/v1/delivery/order/${encodeURIComponent(orderId)}/cancel`, {
    method: "POST", body: JSON.stringify({ cancellation_reason: { type: reasonCode(explanation), info: explanation.slice(0, 200) } }),
  });
}

/** Tells Uber the food is ready for the courier (POST /v1/delivery/order/{id}/ready). */
export async function readyUberOrder(orderId: string) {
  if (isTest(orderId)) return;
  await uberFetch(`/v1/delivery/order/${encodeURIComponent(orderId)}/ready`, { method: "POST", body: "{}" });
}

/** Order details from the newer API (GET /v1/delivery/order/{id}?expand=carts,deliveries,payment). */
export async function fetchDeliveryOrder(orderId: string) {
  return (await uberFetch(`/v1/delivery/order/${encodeURIComponent(orderId)}?expand=carts,deliveries,payment`)).json() as
    Promise<{ order?: { id?: string; display_id?: string; state?: string; status?: string } }>;
}

// ───────── Store (eats.store / eats.store.status.write) ─────────
export type StoreStatus = { status: "ONLINE" | "OFFLINE" | string; is_offline_until?: string; offline_reason?: string };

export async function getStoreStatus(storeId?: string): Promise<StoreStatus> {
  const id = storeId || (await getUberConfig()).storeId;
  if (!id) throw new Error("Primero vincula tu local de Uber Eats.");
  const st = await (await uberFetch(`/v1/delivery/store/${encodeURIComponent(id)}/status`)).json() as StoreStatus;
  await setSetting("uber_store_status", JSON.stringify({ at: new Date().toISOString(), ...st }));
  return st;
}

/** Opens or pauses the store on Uber. minutes = how long to pause (OFFLINE). */
export async function setStoreStatus(online: boolean, minutes?: number, reason?: string) {
  const id = (await getUberConfig()).storeId;
  if (!id) throw new Error("Primero vincula tu local de Uber Eats.");
  const body = online ? { status: "ONLINE" } : {
    status: "OFFLINE", reason: reason || "Pausado desde la app",
    is_offline_until: new Date(Date.now() + (minutes ?? 60) * 60_000).toISOString(),
  };
  const res = await uberFetch(`/v1/delivery/store/${encodeURIComponent(id)}/update-store-status`, { method: "POST", body: JSON.stringify(body) });
  const st = await res.json().catch(() => body) as StoreStatus;
  await setSetting("uber_store_status", JSON.stringify({ at: new Date().toISOString(), ...st }));
  return st;
}

type DeliveryStore = { id: string; name?: string; onboarding_status?: string; timezone?: string;
  location?: { street_address_line_one?: string; city?: string } };
/** Stores this app can see (GET /v1/delivery/stores). */
export async function listDeliveryStores(): Promise<DeliveryStore[]> {
  const data = await (await uberFetch("/v1/delivery/stores")).json() as { stores?: DeliveryStore[] };
  return data.stores ?? [];
}
export async function getDeliveryStore(storeId: string): Promise<DeliveryStore> {
  return (await uberFetch(`/v1/delivery/store/${encodeURIComponent(storeId)}`)).json();
}

// ───────── Order → tab ─────────
type Money = { amount?: number; currency_code?: string; formatted_amount?: string } | null | undefined;
type UberItem = {
  id?: string; title: string; quantity?: number; special_instructions?: string | null; external_data?: string | null;
  price?: { unit_price?: Money; total_price?: Money } | null;
  selected_modifier_groups?: { title?: string; selected_items?: UberItem[] | null }[] | null;
  special_requests?: { allergy?: { allergens_to_exclude?: { type?: string }[]; allergy_instructions?: string } }[] | null;
};
export type UberOrder = {
  id: string; display_id?: string; current_state?: string; type?: string; placed_at?: string;
  store?: { id?: string; name?: string };
  eater?: { first_name?: string; last_name?: string; phone?: string; phone_code?: string;
    delivery?: { location?: { street_address?: string; unit_number?: string }; notes?: string } };
  cart?: { items?: UberItem[]; special_instructions?: string | null };
  payment?: { charges?: { total?: Money; sub_total?: Money } };
};

// Uber sends amounts as an integer in "the smallest denomination of the currency". For CLP (no cents) Uber's docs
// don't say whether that means pesos or pesos × 100, so we read the formatted text ("$4.500") next to it when present.
const ZERO_DECIMALS = new Set(["CLP", "JPY", "KRW", "PYG", "VND", "ISK", "UGX", "XAF", "XOF"]);
/** "$4.500" → 4500, "CLP 4,500.00" → 4500, "$3.50" → 3.5. null if it can't be read. */
export function parseFormatted(s?: string | null): number | null {
  if (!s) return null;
  const n = s.replace(/[^\d.,]/g, "");
  if (!/\d/.test(n)) return null;
  const dec = n.match(/[.,](\d{1,2})$/);
  const whole = (dec ? n.slice(0, -dec[0].length) : n).replace(/[.,]/g, "");
  return Number(whole || 0) + (dec ? Number(dec[1]) / 10 ** dec[1].length : 0);
}
/** 1 when Uber amounts are whole pesos, 100 when they are pesos × 100. null if this amount doesn't tell. */
export function scaleOf(m: Money): 1 | 100 | null {
  const v = parseFormatted(m?.formatted_amount);
  if (!m || typeof m.amount !== "number" || !v || !m.amount) return null;
  if (m.amount === Math.round(v)) return 1;
  if (m.amount === Math.round(v * 100)) return 100;
  return null;
}
export function money(m: Money): number {
  if (!m || typeof m.amount !== "number") return 0;
  const scale = scaleOf(m);
  if (scale) return Math.round(m.amount / scale);
  return ZERO_DECIMALS.has((m.currency_code ?? "CLP").toUpperCase()) ? Math.round(m.amount) : Math.round(m.amount / 100);
}

/**
 * Multiplier for prices sent to Uber's menu. Setting "uber_price_scale" (1 or 100) wins; otherwise it is read from
 * the last real Uber order (amount vs. formatted text); with no order yet, 100 (Uber's "smallest unit" ×100 default).
 */
export async function detectPriceScale(): Promise<number> {
  const set = await getSetting("uber_price_scale");
  if (set === "1" || set === "100") return Number(set);
  const rows = await q<{ channel_data: string | null }>(
    "SELECT channel_data FROM tabs WHERE channel=? AND channel_order_id NOT LIKE 'test-%' AND channel_data IS NOT NULL ORDER BY opened_at DESC LIMIT 5", [UBER_CHANNEL]);
  for (const r of rows) {
    try {
      const o = JSON.parse(r.channel_data!) as UberOrder;
      const s = scaleOf(o.payment?.charges?.total) ?? scaleOf(o.payment?.charges?.sub_total);
      if (s) return s;
    } catch { /* ignore */ }
  }
  return 100;
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

type LineMod = { name: string; unit: number; qty: number; optionId?: string | null; group?: string | null; sort?: number };
type Line = { productId: string | null; name: string; qty: number; unit: number; comment: string | null; mods: LineMod[] };

/** Turns the Uber cart into bill lines, matching dishes to our menu by id (external_data) or by name. */
async function toLines(order: UberOrder): Promise<Line[]> {
  const products = await q<{ id: string; name: string }>("SELECT id, name FROM products WHERE active=1");
  // Menus sent from this app carry our option id in external_data, so choices can be linked back
  const optionIds = new Set((await q<{ id: string }>("SELECT id FROM modifier_options")).map((o) => o.id));
  const byId = new Set(products.map((p) => p.id));
  const byName = new Map(products.map((p) => [norm(p.name), p]));
  const items = order.cart?.items ?? [];
  const lines = items.map((it) => {
    const qty = Math.max(1, it.quantity ?? 1);
    const mods: LineMod[] = (it.selected_modifier_groups ?? []).flatMap((g, gi) => (g.selected_items ?? []).map((s) => {
      const mq = Math.max(1, s.quantity ?? 1);
      const ext = s.external_data ?? s.id;
      return { name: s.title, qty: mq, unit: money(s.price?.total_price) ? Math.round(money(s.price?.total_price) / mq) : money(s.price?.unit_price),
        optionId: ext && optionIds.has(ext) ? ext : null, group: g.title ?? null, sort: gi };
    }));
    const allergy = (it.special_requests ?? []).map((r) => r.allergy?.allergy_instructions || (r.allergy?.allergens_to_exclude ?? []).map((a) => a.type).join(", ")).filter(Boolean);
    const comment = [it.special_instructions, allergy.length ? `ALERGIA: ${allergy.join(", ")}` : ""].filter(Boolean).join(" · ") || null;
    const ref = [it.external_data, it.id].find((x) => x && byId.has(x));
    const match = ref ? products.find((p) => p.id === ref)! : byName.get(norm(it.title));
    return { productId: match?.id ?? null, name: match?.name ?? it.title, qty, comment, mods, unitPrice: money(it.price?.unit_price), totalPrice: money(it.price?.total_price) };
  });
  // Uber's item price may or may not already include the modifiers: pick the reading that matches the order subtotal.
  const subtotal = money(order.payment?.charges?.sub_total);
  const modsPerUnit = (l: (typeof lines)[number]) => l.mods.reduce((s, m) => s + m.unit * m.qty, 0);
  const additive = lines.map((l) => ({ ...l, unit: l.unitPrice || Math.round(l.totalPrice / l.qty) }));
  const inclusive = lines.map((l) => ({ ...l, unit: Math.max(0, (l.totalPrice ? Math.round(l.totalPrice / l.qty) : l.unitPrice) - modsPerUnit(l)) }));
  const total = (ls: typeof additive) => ls.reduce((s, l) => s + l.qty * (l.unit + modsPerUnit(l)), 0);
  const pick = subtotal && Math.abs(total(inclusive) - subtotal) < Math.abs(total(additive) - subtotal) ? inclusive : additive;
  return pick.map(({ productId, name, qty, unit, comment, mods }) => ({ productId, name, qty, unit, comment, mods }));
}

/** Creates (once) the delivery tab for an Uber Eats order. Returns the tab id. */
export async function ingestUberOrder(order: UberOrder): Promise<string> {
  const [existing] = await q<{ id: string }>("SELECT id FROM tabs WHERE channel=? AND channel_order_id=?", [UBER_CHANNEL, order.id]);
  if (existing) return existing.id;
  const storeId = await getStoreId();
  if (!storeId) throw new Error("No hay local configurado.");
  const { delivery } = await getMenuRoles();
  const lines = await toLines(order);
  const e = order.eater ?? {};
  const name = [e.first_name, e.last_name].filter(Boolean).join(" ") || null;
  const phone = [e.phone, e.phone_code ? `código ${e.phone_code}` : ""].filter(Boolean).join(" · ") || null;
  const loc = e.delivery?.location;
  const address = loc?.street_address ? [loc.street_address, loc.unit_number].filter(Boolean).join(", ") : null;
  const notes = [order.cart?.special_instructions, e.delivery?.notes].filter(Boolean).join(" · ") || null;
  const pickup = order.type === "PICK_UP";
  const id = randomUUID();
  try {
    await db().query(`INSERT INTO tabs (id, store_id, code, type, origin, service, channel, channel_order_id, channel_state, customer_name, customer_phone,
        delivery_address, menu_id, notes, channel_total, channel_data, state_changed_at)
      VALUES (?,?,?,'virtual','channel',?,?,?,'pending',?,?,?,?,?,?,?,NOW())`,
      [id, storeId, (order.display_id ?? order.id.slice(0, 5)).toUpperCase(), pickup ? "paraLlevar" : "delivery", UBER_CHANNEL, order.id,
        name, phone, address, delivery, notes, money(order.payment?.charges?.total) || null, JSON.stringify(order)]);
  } catch (err) {
    // Same order delivered twice at the same moment (Uber retries): keep the first one.
    if ((err as { code?: string }).code === "ER_DUP_ENTRY") {
      const [t] = await q<{ id: string }>("SELECT id FROM tabs WHERE channel=? AND channel_order_id=?", [UBER_CHANNEL, order.id]);
      return t.id;
    }
    throw err;
  }
  for (const l of lines) {
    const itemId = randomUUID();
    await db().query("INSERT INTO tab_items (id, tab_id, product_id, name, unit_price, quantity, comment) VALUES (?,?,?,?,?,?,?)",
      [itemId, id, l.productId, l.name, l.unit, l.qty, l.comment]);
    for (const m of l.mods) {
      await db().query("INSERT INTO tab_item_modifiers (id, tab_item_id, option_id, name, unit_price, quantity, group_name, group_sort) VALUES (?,?,?,?,?,?,?,?)",
        [randomUUID(), itemId, m.optionId ?? null, m.name, m.unit, m.qty, m.group ?? null, m.sort ?? null]);
    }
  }
  return id;
}

/** Accept in our app and in Uber, and send the dishes to the kitchen. */
export async function acceptTab(tabId: string) {
  const [t] = await q<{ channel: string | null; channel_order_id: string | null; channel_state: string | null; justo_tab_id: string | null }>(
    "SELECT channel, channel_order_id, channel_state, justo_tab_id FROM tabs WHERE id=?", [tabId]);
  if (!t) throw new Error("El pedido no existe.");
  if (t.channel_state !== "pending") return;
  if (t.justo_tab_id) await acceptInJusto(tabId);
  else if (t.channel === UBER_CHANNEL && t.channel_order_id) await acceptUberOrder(t.channel_order_id);
  else if (t.channel === RAPPI_CHANNEL && t.channel_order_id) await takeRappiOrder(t.channel_order_id);
  await db().query("UPDATE tabs SET channel_state='accepted', state_changed_at=NOW() WHERE id=?", [tabId]);
  await db().query("UPDATE tab_items SET sent_to_kitchen_at=NOW() WHERE tab_id=? AND sent_to_kitchen_at IS NULL AND voided_at IS NULL", [tabId]);
}

/** Webhook "orders.cancel": the customer or Uber cancelled the order. */
export async function cancelFromUber(orderId: string) {
  await db().query(`UPDATE tabs SET channel_state='cancelled', status=IF(status='open','voided',status), void_reason='Cancelado en Uber Eats',
    state_changed_at=NOW() WHERE channel=? AND channel_order_id=?`, [UBER_CHANNEL, orderId]);
}

/** Full webhook handling for a new order: fetch, save, auto-accept if enabled. */
export async function handleNewUberOrder(orderId: string, href?: string) {
  const [existing] = await q<{ id: string }>("SELECT id FROM tabs WHERE channel=? AND channel_order_id=?", [UBER_CHANNEL, orderId]);
  if (existing) return existing.id; // Uber re-sent the same notification
  const order = await fetchUberOrder(orderId, href);
  const tabId = await ingestUberOrder(order);
  if ((await getUberConfig()).autoAccept) await acceptTab(tabId);
  return tabId;
}

// ───────── Linking the restaurant's Uber Eats store (scope eats.pos_provisioning) ─────────
// The owner signs in with their Uber Eats Manager account, we list their stores and switch on the integration.
export type MerchantStore = { store_id: string; name: string; address: string };

export async function exchangeMerchantCode(code: string, redirectUri: string) {
  const cfg = await getUberConfig();
  const res = await fetch((await endpoints()).auth, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: cfg.clientId, client_secret: cfg.clientSecret, grant_type: "authorization_code", redirect_uri: redirectUri, code }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw new Error(`Uber no aceptó el inicio de sesión: ${data.error_description ?? data.error ?? res.status}`);
  await saveMerchantToken(data);
  return data.access_token as string;
}

async function saveMerchantToken(data: { access_token: string; refresh_token?: string; expires_in?: number }) {
  await setSetting("uber_merchant_token", data.access_token);
  if (data.refresh_token) await setSetting("uber_merchant_refresh", data.refresh_token);
  await setSetting("uber_merchant_exp", String(Date.now() + (data.expires_in ?? 2592000) * 1000));
}

/** The Uber Eats Manager sign-in expires; renew it with the refresh token so nobody has to sign in again. */
async function refreshMerchantToken(): Promise<string | null> {
  const [refresh, cfg] = await Promise.all([getSetting("uber_merchant_refresh"), getUberConfig()]);
  if (!refresh || !cfg.clientId || !cfg.clientSecret) return null;
  const res = await fetch((await endpoints()).auth, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: cfg.clientId, client_secret: cfg.clientSecret, grant_type: "refresh_token", refresh_token: refresh, scope: "eats.pos_provisioning" }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) return null;
  await saveMerchantToken(data);
  return data.access_token;
}

async function merchantFetch(path: string, init: RequestInit = {}) {
  let token = await getSetting("uber_merchant_token");
  if (!token) throw new Error("Primero conecta tu cuenta de Uber Eats.");
  const exp = Number(await getSetting("uber_merchant_exp") ?? 0);
  if (exp && exp < Date.now() + 60_000) token = (await refreshMerchantToken()) ?? token;
  const api = (await endpoints()).api;
  const call = (t: string) => fetch(api + path, { ...init, headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json", ...init.headers } });
  let res = await call(token);
  if (res.status === 401) {
    const fresh = await refreshMerchantToken();
    if (fresh) res = await call(fresh);
  }
  if (res.status === 401) throw new Error(`La sesión de Uber expiró o no tiene permiso: pulsa “Volver a conectar con Uber Eats” (en Vincular tu local) e inicia sesión con la cuenta del local. (Uber: ${(await res.text()).slice(0, 160)})`);
  if (!res.ok) throw new Error(`Uber Eats respondió ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res;
}

export async function listMerchantStores(): Promise<MerchantStore[]> {
  const data = await (await merchantFetch("/v1/eats/stores")).json();
  const stores = (data.stores ?? data ?? []) as { store_id?: string; id?: string; name?: string; location?: { address?: string; street_address?: string; city?: string } }[];
  const list = stores.map((s) => ({
    store_id: s.store_id ?? s.id ?? "", name: s.name ?? "Sin nombre",
    address: [s.location?.address ?? s.location?.street_address, s.location?.city].filter(Boolean).join(", "),
  })).filter((s) => s.store_id);
  await setSetting("uber_merchant_stores", JSON.stringify(list));
  return list;
}

/**
 * Activate integration (POST /v1/eats/stores/{id}/pos_data, Integration Activation API 0.1) with the
 * store owner's sign-in. Older test apps only took the legacy fields, so those are tried if Uber refuses the body.
 */
export async function activateStore(storeId: string) {
  const cfg = await getUberConfig();
  const path = `/v1/eats/stores/${encodeURIComponent(storeId)}/pos_data`;
  const body = { integrator_store_id: BRAND.key, integrator_brand_id: BRAND.key, is_order_manager: true, require_manual_acceptance: !cfg.autoAccept };
  try {
    await merchantFetch(path, { method: "POST", body: JSON.stringify(body) });
  } catch (e) {
    if (!/respondió 400/.test((e as Error).message)) throw e;
    await merchantFetch(path, { method: "POST", body: JSON.stringify({ integration_enabled: true, partner_store_id: BRAND.key }) });
  }
  await setSetting("uber_store_id", storeId);
}

/** Remove integration (DELETE /v1/eats/stores/{id}/pos_data) with the store owner's sign-in; Uber then sends store.deprovisioned. */
export async function removeStoreIntegration(storeId: string) {
  await merchantFetch(`/v1/eats/stores/${encodeURIComponent(storeId)}/pos_data`, { method: "DELETE" });
  const cfg = await getUberConfig();
  if (cfg.storeId === storeId) await setSetting("uber_store_id", null);
}

export type PosData = { integration_enabled?: boolean; pos_integration_enabled?: boolean; partner_store_id?: string; order_manager_client_id?: string };
/** Integration state of a store (GET /v1/eats/stores/{id}/pos_data). */
export async function getPosData(storeId: string): Promise<PosData> {
  const path = `/v1/eats/stores/${encodeURIComponent(storeId)}/pos_data`;
  // The app's own token can read it when Uber gave the app that scope; otherwise use the store owner's sign-in
  try { return await (await uberFetch(path)).json(); }
  catch { return (await merchantFetch(path)).json(); }
}
/** Turns order integration on or off without unlinking (PATCH /v1/eats/stores/{id}/pos_data). */
export async function setPosIntegration(storeId: string, enabled: boolean) {
  const path = `/v1/eats/stores/${encodeURIComponent(storeId)}/pos_data`;
  const init = { method: "PATCH", body: JSON.stringify({ integration_enabled: enabled, pos_integration_enabled: enabled }) };
  try { await uberFetch(path, init); }
  catch { await merchantFetch(path, init); }
}

// ───────── Store webhooks ─────────
/** store.provisioned / store.deprovisioned: Uber linked or unlinked a store to this app. */
export async function storeProvisioned(storeId: string, provisioned: boolean) {
  const cfg = await getUberConfig();
  const list = JSON.parse((await getSetting("uber_merchant_stores")) ?? "[]") as MerchantStore[];
  if (provisioned) {
    if (!list.some((s) => s.store_id === storeId)) list.push({ store_id: storeId, name: "Local de Uber Eats", address: storeId });
    if (!cfg.storeId) await setSetting("uber_store_id", storeId);
  } else {
    const i = list.findIndex((s) => s.store_id === storeId);
    if (i >= 0) list.splice(i, 1);
    if (cfg.storeId === storeId) await setSetting("uber_store_id", null);
  }
  await setSetting("uber_merchant_stores", JSON.stringify(list));
}
