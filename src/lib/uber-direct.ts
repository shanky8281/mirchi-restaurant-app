import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { db, q, getSetting } from "./pos";
import { BRAND } from "./brand";

/**
 * Uber Direct (Uber's "Delivery as a Service"): an Uber courier takes our own web orders to the customer.
 * Docs: https://developer.uber.com/docs/deliveries/get-started
 *  - token: POST auth.uber.com/oauth/v2/token, client_credentials, scope eats.deliveries
 *  - quote: POST /v1/customers/{customer_id}/delivery_quotes   (price + ETA for an address, valid ~15 min)
 *  - order: POST /v1/customers/{customer_id}/deliveries        (books the courier)
 *  - GET/cancel: /v1/customers/{customer_id}/deliveries/{id}[/cancel]
 *  - webhook: event.delivery_status / event.courier_update, signed with HMAC-SHA256 (x-uber-signature)
 * Test mode: the test credentials from the Direct dashboard (Developer tab) use the same URLs; nothing real happens.
 */
const AUTH = process.env.UBER_DIRECT_AUTH_URL || "https://auth.uber.com/oauth/v2/token";
const API = process.env.UBER_DIRECT_API_BASE || "https://api.uber.com";

export type DirectConfig = {
  enabled: boolean; clientId: string; clientSecret: string; customerId: string; signingKey: string;
  pickupName: string; pickupPhone: string; pickupStreet: string; pickupComuna: string; pickupRegion: string;
  pickupLat: number | null; pickupLng: number | null; pickupNotes: string;
  prepMinutes: number; feeMode: "uber" | "fixed"; feeScale: "auto" | "1" | "100"; robo: boolean;
};

const KEYS = ["udirect_enabled", "udirect_client_id", "udirect_client_secret", "udirect_customer_id", "udirect_signing_key",
  "udirect_pickup_name", "udirect_pickup_phone", "udirect_pickup_street", "udirect_pickup_comuna", "udirect_pickup_region",
  "udirect_pickup_lat", "udirect_pickup_lng", "udirect_pickup_notes", "udirect_prep_minutes", "udirect_fee_mode", "udirect_fee_scale", "udirect_robo"] as const;

export async function getDirectConfig(): Promise<DirectConfig> {
  const rows = await q<{ k: string; v: string }>("SELECT k, v FROM settings WHERE k IN (?)", [KEYS]);
  const v = Object.fromEntries(rows.map((r) => [r.k, r.v])) as Record<string, string | undefined>;
  const num = (s?: string) => (s && Number.isFinite(Number(s)) ? Number(s) : null);
  return {
    enabled: v.udirect_enabled === "1",
    clientId: v.udirect_client_id ?? "", clientSecret: v.udirect_client_secret ?? "", customerId: v.udirect_customer_id ?? "",
    signingKey: v.udirect_signing_key ?? "",
    pickupName: v.udirect_pickup_name || BRAND.name, pickupPhone: v.udirect_pickup_phone ?? "",
    pickupStreet: v.udirect_pickup_street ?? "", pickupComuna: v.udirect_pickup_comuna ?? "", pickupRegion: v.udirect_pickup_region || "Región Metropolitana",
    pickupLat: num(v.udirect_pickup_lat), pickupLng: num(v.udirect_pickup_lng), pickupNotes: v.udirect_pickup_notes ?? "",
    prepMinutes: Math.min(120, Math.max(0, Number(v.udirect_prep_minutes ?? 15) || 0)),
    feeMode: v.udirect_fee_mode === "fixed" ? "fixed" : "uber",
    feeScale: v.udirect_fee_scale === "1" || v.udirect_fee_scale === "100" ? v.udirect_fee_scale : "auto",
    robo: v.udirect_robo !== "0",
  };
}
export const directConnected = (c: DirectConfig) => !!(c.clientId && c.clientSecret && c.customerId);
export const directReady = (c: DirectConfig) => directConnected(c) && !!(c.pickupStreet && c.pickupComuna && c.pickupPhone);
/** Web delivery goes through Uber Direct only when it is switched on and fully set up. */
export const directActive = (c: DirectConfig) => c.enabled && directReady(c);

async function save(k: string, v: string | null) {
  if (v == null) await db().query("DELETE FROM settings WHERE k=?", [k]);
  else await db().query("INSERT INTO settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v=VALUES(v)", [k, v]);
}

/** Chilean phone in E.164 (+56…), which Uber requires. */
export function phoneE164(raw: string): string {
  const d = (raw ?? "").replace(/\D/g, "");
  if (raw.trim().startsWith("+") && d.length >= 8) return `+${d}`;
  if (d.startsWith("56") && d.length >= 10) return `+${d}`;
  if (d.length === 9) return `+56${d}`;            // 9 1234 5678 / 2 2123 4567
  if (d.length === 8) return `+569${d}`;           // old mobile numbers without the 9
  return d ? `+56${d}` : "";
}

/** Structured address as Uber wants it (a JSON string). */
function address(street: string, comuna: string, region: string) {
  return JSON.stringify({ street_address: [street.trim()], city: comuna.trim(), state: region.trim(), zip_code: "", country: "CL" });
}

// ───────── API calls ─────────
async function getToken(cfg: DirectConfig, force = false): Promise<string> {
  if (!cfg.clientId || !cfg.clientSecret) throw new Error("Falta el Client ID o el Client Secret de Uber Direct.");
  if (!force) {
    const [token, exp, owner] = await Promise.all([getSetting("udirect_token"), getSetting("udirect_token_exp"), getSetting("udirect_token_client")]);
    if (token && exp && owner === cfg.clientId && Number(exp) > Date.now() + 3600_000) return token;
  }
  const res = await fetch(AUTH, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: cfg.clientId, client_secret: cfg.clientSecret, grant_type: "client_credentials", scope: "eats.deliveries" }),
    cache: "no-store", signal: AbortSignal.timeout(20000),
  });
  const data = await res.json().catch(() => ({})) as { access_token?: string; expires_in?: number; error?: string; error_description?: string };
  if (!res.ok || !data.access_token) throw new Error(`Uber Direct rechazó las credenciales: ${data.error_description ?? data.error ?? res.status}`);
  await save("udirect_token", data.access_token);
  await save("udirect_token_exp", String(Date.now() + (data.expires_in ?? 2592000) * 1000));
  await save("udirect_token_client", cfg.clientId);
  return data.access_token;
}

type ApiError = Error & { code?: string; status?: number };

async function call<T>(cfg: DirectConfig, path: string, body?: object): Promise<T> {
  if (!directConnected(cfg)) throw new Error("Uber Direct no está configurado.");
  const url = `${API}/v1/customers/${encodeURIComponent(cfg.customerId)}${path}`;
  const send = async (token: string) => fetch(url, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
    body: body ? JSON.stringify(body) : undefined, cache: "no-store", signal: AbortSignal.timeout(25000),
  });
  let res = await send(await getToken(cfg));
  if (res.status === 401) res = await send(await getToken(cfg, true));
  const data = await res.json().catch(() => ({})) as T & { code?: string; message?: string; metadata?: Record<string, string> };
  if (!res.ok) {
    const err = new Error(explain(data.code, data.message, res.status)) as ApiError;
    err.code = data.code; err.status = res.status;
    throw err;
  }
  return data;
}

/** Uber's error codes in plain Spanish for the customer and the staff. */
function explain(code: string | undefined, message: string | undefined, status: number) {
  switch (code) {
    case "address_undeliverable": case "address_undeliverable_limited_couriers":
      return "Uber no despacha a esa dirección. Revisa la dirección o elige retiro en local.";
    case "invalid_params": return `Datos no válidos para Uber: ${message ?? ""}`.trim();
    case "pickup_window_too_small": case "dropoff_window_too_small": return "Uber no tiene tiempo suficiente para ese despacho.";
    case "couriers_busy": return "No hay repartidores de Uber disponibles ahora. Intenta en unos minutos.";
    case "expired_quote": return "La cotización de Uber venció.";
    case "customer_not_found": return "Uber no encuentra el Customer ID. Revísalo en Ajustes de Uber Direct.";
    case "unauthorized": case "customer_suspended": case "customer_blocked": return `Uber Direct: cuenta sin permiso (${code}).`;
    default: return `Uber Direct: ${message ?? code ?? `error ${status}`}`;
  }
}

/** Uber sends money in minor units ("cents"). For pesos that may be ×100 or not: auto-detect, or the owner forces it. */
export function feeToPesos(raw: number, cfg: Pick<DirectConfig, "feeScale">) {
  if (cfg.feeScale === "1") return Math.round(raw);
  if (cfg.feeScale === "100") return Math.round(raw / 100);
  // A courier trip in Santiago costs a few thousand pesos: 250000 can only mean $2.500 ×100
  return raw >= 30000 ? Math.round(raw / 100) : Math.round(raw);
}

export type Quote = { id: string; fee: number; rawFee: number; currency: string; etaMinutes: number | null; expires: string | null };

export async function quoteDelivery(cfg: DirectConfig, dropoff: { street: string; comuna: string; phone?: string }): Promise<Quote> {
  if (!dropoff.street.trim() || !dropoff.comuna.trim()) throw new Error("Escribe la dirección y la comuna.");
  const r = await call<{ id: string; fee: number; currency?: string; currency_type?: string; duration?: number; dropoff_eta?: string; expires?: string }>(cfg, "/delivery_quotes", {
    pickup_address: address(cfg.pickupStreet, cfg.pickupComuna, cfg.pickupRegion),
    dropoff_address: address(dropoff.street, dropoff.comuna, cfg.pickupRegion),
    ...(cfg.pickupLat != null && cfg.pickupLng != null ? { pickup_latitude: cfg.pickupLat, pickup_longitude: cfg.pickupLng } : {}),
    pickup_phone_number: phoneE164(cfg.pickupPhone) || undefined,
    dropoff_phone_number: dropoff.phone ? phoneE164(dropoff.phone) || undefined : undefined,
    pickup_ready_dt: new Date(Date.now() + cfg.prepMinutes * 60_000).toISOString(),
  });
  const eta = r.dropoff_eta ? Math.round((new Date(r.dropoff_eta).getTime() - Date.now()) / 60000) : r.duration ?? null;
  return { id: r.id, fee: feeToPesos(r.fee, cfg), rawFee: r.fee, currency: (r.currency_type ?? r.currency ?? "").toUpperCase(), etaMinutes: eta && eta > 0 ? eta : null, expires: r.expires ?? null };
}

type LatLng = { lat?: number; lng?: number };

/** What we keep about the courier (name, phone) and the map points (courier, store, customer) in tabs.courier_info. */
export type CourierInfo = {
  name?: string | null; phone?: string | null; vehicle?: string | null;
  at?: [number, number] | null; from?: [number, number] | null; to?: [number, number] | null; eta?: string | null;
};
export function parseCourierInfo(raw: string | null | undefined): CourierInfo {
  try { return raw ? JSON.parse(raw) : {}; } catch { return {}; }
}
const point = (l?: LatLng | null): [number, number] | null =>
  l && typeof l.lat === "number" && typeof l.lng === "number" && (l.lat || l.lng) ? [Math.round(l.lat * 1e5) / 1e5, Math.round(l.lng * 1e5) / 1e5] : null;

export type Delivery = {
  id: string; status: string; tracking_url?: string; fee?: number; currency?: string; pickup_eta?: string; dropoff_eta?: string;
  courier?: { name?: string; phone_number?: string; vehicle_type?: string; img_href?: string; location?: LatLng } | null;
  pickup?: { location?: LatLng } | null; dropoff?: { location?: LatLng } | null;
  undeliverable_reason?: string; live_mode?: boolean;
};

export async function getDelivery(cfg: DirectConfig, id: string) {
  return call<Delivery>(cfg, `/deliveries/${encodeURIComponent(id)}`);
}

// ───────── Orders ─────────
const ACTIVE = ["pending", "pickup", "pickup_complete", "dropoff"];
export const COURIER_LABEL: Record<string, string> = {
  requesting: "Pidiendo repartidor…", pending: "Buscando repartidor", pickup: "Repartidor va al local", pickup_complete: "Repartidor retiró el pedido",
  dropoff: "En camino al cliente", delivered: "Entregado al cliente", canceled: "Uber canceló el despacho", returned: "Devuelto al local", failed: "No se pudo pedir el repartidor",
};

type TabRow = {
  id: string; code: string; service: string; customer_name: string | null; customer_phone: string | null; delivery_address: string | null;
  notes: string | null; channel_data: string | null; courier_id: string | null; courier_status: string | null; status: string;
};

/** Books an Uber courier for a web delivery order (when the restaurant accepts it, or with "Pedir Uber"). */
export async function requestCourier(tabId: string): Promise<string> {
  const cfg = await getDirectConfig();
  if (!directReady(cfg)) throw new Error("Uber Direct no está configurado.");
  const [t] = await q<TabRow>(`SELECT id, code, service, customer_name, customer_phone, delivery_address, notes, channel_data, courier_id, courier_status, status
    FROM tabs WHERE id=?`, [tabId]);
  if (!t) throw new Error("El pedido no existe.");
  if (t.service !== "delivery") throw new Error("Este pedido es para retiro.");
  if (t.courier_id && ACTIVE.includes(t.courier_status ?? "")) return "Ya hay un repartidor de Uber pedido.";
  // Only one request at a time (two staff members tapping at once)
  const [lock] = await db().query("UPDATE tabs SET courier_status='requesting', courier_error=NULL WHERE id=? AND (courier_status IS NULL OR courier_status NOT IN ('requesting','pending','pickup','pickup_complete','dropoff'))", [tabId]) as unknown as [{ affectedRows: number }];
  if (!lock.affectedRows) return "Ya se está pidiendo el repartidor.";

  let data: { quote?: { id?: string }; street?: string; comuna?: string; addressNote?: string } = {};
  try { data = JSON.parse(t.channel_data ?? "{}"); } catch { /* ignore */ }
  const items = await q<{ name: string; quantity: number }>("SELECT name, quantity FROM tab_items WHERE tab_id=? AND voided_at IS NULL AND (product_id IS NOT NULL OR brand IS NOT NULL)", [tabId]);
  const street = data.street || t.delivery_address || "";
  const comuna = data.comuna ?? "";
  const body = (quoteId?: string) => ({
    quote_id: quoteId,
    external_id: t.code,
    pickup_name: cfg.pickupName, pickup_business_name: cfg.pickupName,
    pickup_address: address(cfg.pickupStreet, cfg.pickupComuna, cfg.pickupRegion),
    pickup_phone_number: phoneE164(cfg.pickupPhone),
    ...(cfg.pickupLat != null && cfg.pickupLng != null ? { pickup_latitude: cfg.pickupLat, pickup_longitude: cfg.pickupLng } : {}),
    pickup_notes: [`Pedido web ${t.code}`, cfg.pickupNotes].filter(Boolean).join(". ").slice(0, 280),
    pickup_ready_dt: new Date(Date.now() + cfg.prepMinutes * 60_000).toISOString(),
    dropoff_name: (t.customer_name ?? "Cliente").slice(0, 80),
    dropoff_address: address(street, comuna, cfg.pickupRegion),
    dropoff_phone_number: phoneE164(t.customer_phone ?? ""),
    dropoff_notes: (data.addressNote ?? "").slice(0, 280) || undefined,
    manifest_reference: t.code,
    manifest_items: (items.length ? items : [{ name: "Pedido", quantity: 1 }]).slice(0, 50).map((i) => ({ name: i.name.slice(0, 100), quantity: Math.max(1, i.quantity), size: "small" })),
    undeliverable_action: "return",
    ...(cfg.robo ? { test_specifications: { robo_courier_specification: { mode: "auto" } } } : {}),
  });
  try {
    let d: Delivery;
    try {
      d = await call<Delivery>(cfg, "/deliveries", body(data.quote?.id));
    } catch (e) {
      // The quote the customer saw has expired (they paid a while ago): book at today's price instead.
      if (!data.quote?.id || !["expired_quote", "invalid_params", "not_found"].includes((e as ApiError).code ?? "")) throw e;
      d = await call<Delivery>(cfg, "/deliveries", body());
    }
    await db().query("UPDATE tabs SET courier_id=?, courier_status=?, courier_url=?, courier_fee=?, courier_info=?, courier_error=NULL WHERE id=?",
      [d.id, d.status ?? "pending", d.tracking_url ?? null, d.fee != null ? feeToPesos(d.fee, cfg) : null, courierInfo(d, null), tabId]);
    return "Repartidor de Uber pedido";
  } catch (e) {
    await db().query("UPDATE tabs SET courier_status='failed', courier_error=? WHERE id=?", [(e as Error).message.slice(0, 480), tabId]);
    throw e;
  }
}

/** Marks a courier the restaurant cancelled itself (so the customer page can say who cancelled it). */
export const CANCELED_BY_SHOP = "Cancelado por el local";

export async function cancelCourier(tabId: string): Promise<string> {
  const cfg = await getDirectConfig();
  const [t] = await q<{ courier_id: string | null; courier_status: string | null }>("SELECT courier_id, courier_status FROM tabs WHERE id=?", [tabId]);
  if (!t?.courier_id) throw new Error("Este pedido no tiene repartidor de Uber.");
  if (!["pending", "pickup"].includes(t.courier_status ?? "")) throw new Error("El repartidor ya retiró el pedido: ya no se puede cancelar.");
  await call(cfg, `/deliveries/${encodeURIComponent(t.courier_id)}/cancel`, {});
  await db().query("UPDATE tabs SET courier_status='canceled', courier_error=? WHERE id=?", [CANCELED_BY_SHOP, tabId]);
  return "Despacho de Uber cancelado";
}

/** Merges what Uber just told us into what we already had (a status webhook may not repeat the courier). */
function courierInfo(d: Partial<Delivery>, old?: string | null) {
  const prev = parseCourierInfo(old);
  const c = d.courier;
  const next: CourierInfo = {
    name: c?.name ?? prev.name ?? null, phone: c?.phone_number ?? prev.phone ?? null, vehicle: c?.vehicle_type ?? prev.vehicle ?? null,
    at: point(c?.location) ?? prev.at ?? null, from: point(d.pickup?.location) ?? prev.from ?? null, to: point(d.dropoff?.location) ?? prev.to ?? null,
    eta: d.dropoff_eta ?? prev.eta ?? null,
  };
  const json = JSON.stringify(next);
  return json.length <= 500 ? json : JSON.stringify({ ...next, vehicle: null, eta: null }).slice(0, 500);
}

/** Saves what Uber says about a delivery (webhook or polling). The courier picking it up closes the order on our board. */
export async function applyDelivery(d: Partial<Delivery> & { id: string }, cfg?: DirectConfig) {
  const [t] = await q<{ id: string; courier_status: string | null; channel_state: string | null; status: string; courier_info: string | null }>(
    "SELECT id, courier_status, channel_state, status, courier_info FROM tabs WHERE courier_id=?", [d.id]);
  if (!t) return false;
  const conf = cfg ?? await getDirectConfig();
  await db().query("UPDATE tabs SET courier_status=?, courier_url=COALESCE(?, courier_url), courier_info=COALESCE(?, courier_info), courier_fee=COALESCE(?, courier_fee) WHERE id=?",
    [d.status ?? t.courier_status, d.tracking_url ?? null, courierInfo(d, t.courier_info), d.fee != null ? feeToPesos(d.fee, conf) : null, t.id]);
  if (["pickup_complete", "dropoff", "delivered"].includes(d.status ?? "") && ["accepted", "ready"].includes(t.channel_state ?? "")) {
    // Same as "Entregado al repartidor" on the board. Web delivery is paid online, so the bill closes when nothing is owed.
    await db().query("UPDATE tab_items SET kitchen_status='served' WHERE tab_id=? AND voided_at IS NULL", [t.id]);
    await db().query("UPDATE tabs SET channel_state='picked_up', state_changed_at=NOW() WHERE id=?", [t.id]);
    if (t.status === "open") {
      const [b] = await q<{ due: number; paid: number }>(`SELECT
        (SELECT COALESCE(SUM(i.quantity * (i.unit_price + COALESCE((SELECT SUM(m.unit_price*m.quantity) FROM tab_item_modifiers m WHERE m.tab_item_id=i.id),0))),0) FROM tab_items i WHERE i.tab_id=? AND i.voided_at IS NULL)
        - (SELECT COALESCE(SUM(x.amount),0) FROM tab_discounts x WHERE x.tab_id=? AND x.voided_at IS NULL) AS due,
        (SELECT COALESCE(SUM(p.amount),0) FROM tab_payments p WHERE p.tab_id=? AND p.voided_at IS NULL) AS paid`, [t.id, t.id, t.id]);
      if (b && Number(b.paid) >= Number(b.due)) await db().query("UPDATE tabs SET status='closed', closed_at=NOW() WHERE id=? AND status='open'", [t.id]);
    }
  }
  return true;
}

/** Webhook from Uber Direct (arrives on the same URL as Uber Eats). */
export async function handleDirectWebhook(body: string, signature: string | null) {
  const cfg = await getDirectConfig();
  const ok = !!signature && [cfg.signingKey].filter(Boolean).some((key) => {
    const a = Buffer.from(createHmac("sha256", key).update(body).digest("hex"));
    const b = Buffer.from(signature.trim().toLowerCase());
    return a.length === b.length && timingSafeEqual(a, b);
  });
  let ev: { kind?: string; delivery_id?: string; status?: string; data?: Delivery; location?: LatLng };
  try { ev = JSON.parse(body); } catch { return 400; }
  await save("udirect_last_webhook", JSON.stringify({ at: new Date().toISOString(), kind: ev.kind ?? "?", ok })).catch(() => {});
  if (!ok) return 401;
  const id = ev.delivery_id ?? ev.data?.id;
  if (!id) return 200;
  if (ev.kind === "event.courier_update") {
    // Only the courier's position moved: update the map, keep the status
    const at = point(ev.location ?? ev.data?.courier?.location);
    if (at) {
      const [t] = await q<{ id: string; courier_info: string | null }>("SELECT id, courier_info FROM tabs WHERE courier_id=?", [id]);
      if (t) await db().query("UPDATE tabs SET courier_info=? WHERE id=?", [courierInfo({ courier: { location: { lat: at[0], lng: at[1] } } }, t.courier_info), t.id]);
    }
  } else if (ev.kind === "event.delivery_status" || ev.data?.status) {
    await applyDelivery({ ...(ev.data ?? {}), id, status: ev.status ?? ev.data?.status ?? "pending" }, cfg);
  }
  return 200;
}

/** Fallback when webhooks don't arrive (hosting filters…): ask Uber about active deliveries, each at most every 30 s. */
const lastPoll = new Map<string, number>();
export async function syncCouriers(tabId?: string) {
  const cfg = await getDirectConfig();
  if (!directConnected(cfg)) return;
  const rows = await q<{ courier_id: string }>(`SELECT courier_id FROM tabs WHERE courier_id IS NOT NULL ${tabId ? "AND id=?" : ""}
    AND courier_status IN ('pending','pickup','pickup_complete','dropoff') AND opened_at >= NOW() - INTERVAL 12 HOUR LIMIT 10`, tabId ? [tabId] : []);
  // The customer's map wants fresher positions than the staff board
  const every = tabId ? 12_000 : 30_000;
  for (const r of rows) {
    if (Date.now() - (lastPoll.get(r.courier_id) ?? 0) < every) continue;
    lastPoll.set(r.courier_id, Date.now());
    const d = await getDelivery(cfg, r.courier_id).catch(() => null);
    if (d?.status) await applyDelivery(d, cfg);
  }
}

export const DIRECT_KEYS = KEYS;
export { save as saveDirectSetting };
