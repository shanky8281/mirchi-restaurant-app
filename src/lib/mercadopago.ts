import "server-only";
import { randomUUID } from "node:crypto";
import { db, q, getSetting } from "./pos";
import { cleanEmail } from "./email";
import { markWebPaid } from "./webpay";

// Mercado Pago "Checkout Pro" (Orders API). The customer is sent to Mercado Pago's page, comes back to
// /pedir/mercadopago/vuelta/<order token>, and the app asks Mercado Pago for its order before believing anything.
// Mercado Pago can also notify /api/mercadopago/notify (set in its panel: Webhooks → Order). Without that notice, the
// return page and the Pedidos screen find the payment too.
// Docs: mercadopago.cl/developers/es/docs/checkout-pro-orders
const BASE = "https://api.mercadopago.com";
/** Time to pay: the page stops working after this. */
const MINUTES_TO_PAY = 30;

export type MercadoPagoConfig = { /** Offered to customers (switch in Tienda web, on unless someone turned it off). Payments already started finish either way. */ on: boolean; token: string | null; /** Account name, shown in Tienda web. */ account: string | null; test: boolean };

export async function getMercadoPagoConfig(): Promise<MercadoPagoConfig> {
  const [token, account, test, on] = await Promise.all([getSetting("mp_token"), getSetting("mp_account"), getSetting("mp_test"), getSetting("mp_on")]);
  return { on: on !== "0", token, account, test: test === "1" };
}
export const mercadoPagoReady = (c: MercadoPagoConfig) => !!c.token;

class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function call<T>(token: string | null, method: "GET" | "POST", path: string, body?: object): Promise<T> {
  if (!token) throw new Error("Mercado Pago no está configurado.");
  const res = await fetch((process.env.MERCADOPAGO_API_BASE || BASE) + path, {
    method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json", ...(method === "POST" ? { "X-Idempotency-Key": randomUUID() } : {}) },
    body: body ? JSON.stringify(body) : undefined, cache: "no-store", signal: AbortSignal.timeout(20000),
  });
  const data = await res.json().catch(() => ({})) as { message?: string; errors?: { code?: string; message?: string; details?: unknown }[] };
  const e = data.errors?.[0];
  if (!res.ok) throw new ApiError(res.status, `Mercado Pago: ${(e ? [e.message ?? e.code, e.details ? String(e.details) : null].filter(Boolean).join(" ") : data.message) || `error ${res.status}`}`.slice(0, 300));
  return data as T;
}

type MpOrder = {
  id: string; status: string; status_detail?: string; external_reference?: string | null; total_amount: string; currency?: string; country_code?: string; checkout_url?: string;
  transactions?: { payments?: { id?: string; status?: string; authorization_code?: string; payment_method?: { id?: string; type?: string; installments?: number } }[] };
};

/** Creates an order at Mercado Pago. Its address for paying is checkout_url. */
async function createOrder(token: string | null, o: { reference: string; title: string; total: number; email: string; first?: string; last?: string; statement: string; back?: string }) {
  const body = (amount: string) => ({
    type: "online", processing_mode: "manual", external_reference: o.reference, total_amount: amount, expiration_time: `PT${MINUTES_TO_PAY}M`,
    payer: { email: o.email, first_name: o.first || undefined, last_name: o.last || undefined },
    items: [{ title: o.title.slice(0, 250), unit_price: amount, quantity: 1 }],
    config: {
      statement_descriptor: o.statement.slice(0, 13),
      // The kitchen needs an answer now: no cash vouchers paid days later
      payment_method: { not_allowed_types: ["ticket"] },
      ...(o.back ? { online: { success_url: o.back, failure_url: o.back, pending_url: o.back, auto_return: "approved" } } : {}),
    },
  });
  const send = (amount: string) => call<MpOrder>(token, "POST", "/v1/orders", body(amount));
  const pesos = String(Math.round(o.total));
  // Its docs do not say how to write Chilean pesos (their examples have two decimals): try the other way if refused
  const r = await send(pesos).catch((e) => { if (e instanceof ApiError && e.status === 400) return send(`${pesos}.00`).catch(() => { throw e; }); throw e; });
  if (!r.checkout_url) throw new Error("Mercado Pago no entregó la página de pago.");
  return r as MpOrder & { checkout_url: string };
}

/**
 * Checks a token by asking for a real payment page (never paid, it expires by itself). Throws a message for the owner
 * when it cannot take payments in Chile, so a problem shows here and not to the first customer.
 */
export async function checkMercadoPagoToken(token: string, opts: { brand: string; domain: string }): Promise<{ account: string | null; test: boolean }> {
  let o: MpOrder;
  try {
    o = await createOrder(token, { reference: `prueba-${Date.now()}`, title: `Prueba de conexión ${opts.brand}`, total: 1000, email: `prueba@${opts.domain}`, statement: opts.brand, back: `https://${opts.domain}/pedir` });
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) throw new Error("Mercado Pago no reconoce ese Access Token. Cópialo de nuevo, completo.");
    if (e instanceof ApiError) throw new Error(`Mercado Pago no aceptó la prueba (${e.status}): ${e.message.replace(/^Mercado Pago: /, "")}`);
    throw new Error("No pudimos comunicarnos con Mercado Pago. Intenta de nuevo en un momento.");
  }
  await call(token, "POST", `/v1/orders/${o.id}/cancel`).catch(() => null); // not needed any more; it would expire anyway
  if ((o.country_code && !/^(CHL|CL)$/.test(o.country_code)) || (o.currency && o.currency !== "CLP")) throw new Error("Esa cuenta de Mercado Pago no es de Chile, y la tienda cobra en pesos chilenos.");
  const me = await call<{ nickname?: string; tags?: string[] }>(token, "GET", "/users/me").catch(() => null);
  return { account: me?.nickname ?? null, test: token.startsWith("TEST-") || o.id.startsWith("ORDTST") || !!me?.tags?.includes("test_user") };
}

/** Starts a payment for a web order and returns the Mercado Pago page to send the customer to. */
export async function startMercadoPago(tab: { id: string; code: string; total: number; name: string | null; email?: string | null },
  opts: { origin: string; orderToken: string; brand: string }) {
  const c = await getMercadoPagoConfig();
  const email = cleanEmail(tab.email);
  if (!email) throw new Error("Mercado Pago necesita un correo. Escríbelo para pagar.");
  const [first, ...rest] = (tab.name ?? "").trim().split(/\s+/);
  const o = await createOrder(c.token, {
    reference: tab.id, title: `Pedido ${opts.brand} ${tab.code}`, total: tab.total, email, first, last: rest.join(" "), statement: opts.brand,
    back: `${opts.origin}/pedir/mercadopago/vuelta/${encodeURIComponent(opts.orderToken)}`,
  }).catch((e) => { console.error("mercadopago", e); throw e; });
  await db().query("UPDATE tabs SET pay_status='pending', pay_provider='mercadopago', pay_token=?, pay_request_id=NULL, pay_url=? WHERE id=? AND (pay_status IS NULL OR pay_status<>'approved')", [o.id, o.checkout_url, tab.id]);
  return o.checkout_url;
}

/** Closes Mercado Pago's pages of an order the customer is cancelling, so none can be paid later. "processing": a payment is under way. */
export async function closeMercadoPago(tabId: string): Promise<"approved" | "processing" | "closed"> {
  const { token } = await getMercadoPagoConfig();
  if (await syncMercadoPago(tabId) === "approved") return "approved";
  if (!token) return "closed";
  for (const o of await ordersOf(token, tabId)) {
    if (o.status === "processing") return "processing";
    if (o.status !== "created" && o.status !== "action_required") continue;
    const closed = await call(token, "POST", `/v1/orders/${o.id}/cancel`).then(() => true, () => false);
    // Refused: it may have been paid this very second
    if (!closed && (await getOrder(token, o.id))?.status === "processing") return "processing";
  }
  return await syncMercadoPago(tabId) === "approved" ? "approved" : "closed";
}

type Row = { id: string; pay_status: string | null; pay_request_id: string | null; pay_token: string | null; channel_total: number | null };

const getOrder = (token: string | null, id: string) => call<MpOrder>(token, "GET", `/v1/orders/${id}`)
  .catch((e) => { if (e instanceof ApiError && e.status === 404) return null; throw e; });
/** Every payment page opened for an order of ours. */
async function ordersOf(token: string, tabId: string) {
  const day = 86_400_000, at = (ms: number) => encodeURIComponent(new Date(ms).toISOString());
  const r = await call<{ data?: MpOrder[] }>(token, "GET", `/v1/orders?external_reference=${encodeURIComponent(tabId)}&begin_date=${at(Date.now() - 3 * day)}&end_date=${at(Date.now())}&limit=20`);
  return (r.data ?? []).filter((o) => o.external_reference === tabId);
}
const isOrderId = (v: unknown): v is string => typeof v === "string" && /^ORD[A-Z0-9]{5,60}$/.test(v);

/** Notice from Mercado Pago: only a hint to look. Finds our order (an earlier payment page of it counts too) and asks how it went. */
export async function mercadoPagoNotice(orderId: unknown) {
  if (!isOrderId(orderId)) return;
  const [t] = await q<{ id: string }>("SELECT id FROM tabs WHERE pay_provider='mercadopago' AND pay_token=?", [orderId]);
  const tabId = t?.id ?? (await getOrder((await getMercadoPagoConfig()).token, orderId))?.external_reference;
  if (tabId) await syncMercadoPago(tabId, { orderId });
}

/**
 * Asks Mercado Pago for the payments of an order and updates it. Safe to call many times.
 * `orderId`: Mercado Pago's order named in the return address or the notice.
 * `back`: the customer returned to our store. Only then a rejected card counts as "rejected": before that they may still
 * be on Mercado Pago's page, trying another card.
 */
export async function syncMercadoPago(tabId: string, opts: { orderId?: string | null; back?: boolean } = {}): Promise<string | null> {
  const [t] = await q<Row>("SELECT id, pay_status, pay_request_id, pay_token, channel_total FROM tabs WHERE pay_provider='mercadopago' AND id=?", [tabId]);
  if (!t) return null;
  const { token } = await getMercadoPagoConfig();
  if (!token) return t.pay_status;

  const found: MpOrder[] = [];
  for (const id of new Set([opts.orderId, t.pay_token])) {
    const o = isOrderId(id) ? await getOrder(token, id) : null;
    if (o?.external_reference === t.id) found.push(o); // never trust a payment made for another order
  }
  const isPaid = (o: MpOrder) => o.status === "processed";
  if (!found.some(isPaid) && t.pay_status !== "approved") {
    // An earlier payment page of the same order ("Pagar de nuevo" opens another one)
    found.push(...await ordersOf(token, t.id).catch(() => []));
  }

  const paid = found.filter(isPaid);
  for (const o of paid) if (o.id !== t.pay_request_id) return approve(t, o);
  if (t.pay_status !== "pending") return t.pay_status;
  if (found.some((o) => o.status === "processing" || o.status === "action_required")) return "pending";
  if (opts.back) {
    await db().query("UPDATE tabs SET pay_status='rejected' WHERE id=? AND pay_status='pending'", [t.id]);
    return "rejected";
  }
  return "pending";
}

async function approve(t: Row, o: MpOrder): Promise<string> {
  const total = Number(t.channel_total ?? 0), p = o.transactions?.payments?.find((x) => x.status === "processed") ?? o.transactions?.payments?.[0];
  const addNote = (text: string) => db().query("UPDATE tabs SET notes=CONCAT(COALESCE(notes,''), ?) WHERE id=? AND COALESCE(notes,'') NOT LIKE ?", [`\n${text}`, t.id, `%${o.id}%`]);
  if (t.pay_status === "approved") {
    // Two payment pages open, both paid: the restaurant has to give one back
    if (t.pay_request_id && t.pay_request_id !== o.id) await addNote(`OJO: segundo pago de Mercado Pago (${o.id}) por este pedido. Hay que devolverlo.`);
    return "approved";
  }
  if (Math.round(Number(o.total_amount)) !== Math.round(total) || (o.currency && o.currency !== "CLP")) {
    // Should never happen: the amount is set by the server. Keep it out of the kitchen and let staff check.
    await addNote(`Mercado Pago: el pago ${o.id} fue de ${o.total_amount} ${o.currency ?? ""}, distinto al total. Revisar.`);
    await db().query("UPDATE tabs SET pay_status='rejected' WHERE id=? AND pay_status='pending'", [t.id]);
    return "rejected";
  }
  // Paid after a rejected card, or after the order was closed for not being paid: the money is in, so the restaurant must see it
  await db().query(`UPDATE tabs SET pay_status='pending', status='open', void_reason=NULL WHERE id=? AND (
      (status='open' AND pay_status IN ('rejected','failed')) OR (status='voided' AND pay_status='expired'))`, [t.id]);
  await db().query("UPDATE tabs SET pay_request_id=? WHERE id=? AND pay_status='pending'", [o.id, t.id]);
  await markWebPaid(t.id, total, "Mercado Pago Web", [`Mercado Pago ${o.id}`, p?.authorization_code ? `autorización ${p.authorization_code}` : null, paymentType(p?.payment_method)].filter(Boolean).join(" · "));
  return "approved";
}

const paymentType = (m?: { id?: string; type?: string; installments?: number }) =>
  m?.type === "debit_card" ? "débito" : m?.type === "prepaid_card" ? "prepago" : m?.type === "account_money" || m?.type === "wallet" ? "dinero en cuenta"
    : m?.type === "credit_card" ? `crédito${(m.installments ?? 1) > 1 ? ` ${m.installments} cuotas` : ""}` : null;
