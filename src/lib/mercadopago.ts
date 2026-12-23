import "server-only";
import { db, q, getSetting } from "./pos";
import { cleanEmail } from "./email";
import { markWebPaid } from "./webpay";

// Mercado Pago "Checkout Pro" (preferences API). The customer is sent to Mercado Pago's page, comes back to
// /pedir/mercadopago/vuelta/<order token>, and the app asks Mercado Pago for the payment before believing anything.
// Mercado Pago also notifies /api/mercadopago/notify/<order token>. That address travels with each payment, so nothing
// has to be registered in its panel, and each restaurant gets its own notices even if both share one account.
// Docs: mercadopago.cl/developers → Checkout Pro
const BASE = "https://api.mercadopago.com";
/** Time to pay: the page stops working after this. */
const MINUTES_TO_PAY = 30;

export type MercadoPagoConfig = { token: string | null; /** Account name, shown in Tienda web. */ account: string | null; test: boolean };

export async function getMercadoPagoConfig(): Promise<MercadoPagoConfig> {
  const [token, account, test] = await Promise.all([getSetting("mp_token"), getSetting("mp_account"), getSetting("mp_test")]);
  return { token, account, test: test === "1" };
}
export const mercadoPagoReady = (c: MercadoPagoConfig) => !!c.token;

class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function call<T>(token: string | null, method: "GET" | "POST", path: string, body?: object): Promise<T> {
  if (!token) throw new Error("Mercado Pago no está configurado.");
  const res = await fetch((process.env.MERCADOPAGO_API_BASE || BASE) + path, {
    method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
    body: body ? JSON.stringify(body) : undefined, cache: "no-store", signal: AbortSignal.timeout(20000),
  });
  const data = await res.json().catch(() => ({})) as { message?: string };
  if (!res.ok) throw new ApiError(res.status, `Mercado Pago: ${data.message ?? `error ${res.status}`}`);
  return data as T;
}

/** Who a token belongs to. Throws a message for the owner when the token cannot take payments in Chile. */
export async function checkMercadoPagoToken(token: string): Promise<{ account: string | null; test: boolean; checked: boolean }> {
  const test = token.startsWith("TEST-");
  try {
    const me = await call<{ nickname?: string; site_id?: string; tags?: string[] }>(token, "GET", "/users/me");
    if (me.site_id && me.site_id !== "MLC") throw new Error("Esa cuenta de Mercado Pago no es de Chile, y la tienda cobra en pesos chilenos.");
    return { account: me.nickname ?? null, test: test || !!me.tags?.includes("test_user"), checked: true };
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) throw new Error("Mercado Pago no reconoce ese Access Token. Cópialo de nuevo, completo.");
    if (e instanceof ApiError || (e as Error).name === "TimeoutError" || e instanceof TypeError) return { account: null, test, checked: false }; // could not ask now
    throw e;
  }
}

/** Starts a payment for a web order and returns the Mercado Pago page to send the customer to. */
export async function startMercadoPago(tab: { id: string; code: string; total: number; name: string | null; email?: string | null },
  opts: { origin: string; orderToken: string; brand: string }) {
  const c = await getMercadoPagoConfig();
  const back = `${opts.origin}/pedir/mercadopago/vuelta/${encodeURIComponent(opts.orderToken)}`;
  const [first, ...rest] = (tab.name ?? "").trim().split(/\s+/);
  // Mercado Pago refuses addresses of a local computer (development)
  const isPublic = opts.origin.startsWith("https://");
  const p = await call<{ id: string; init_point: string; sandbox_init_point?: string }>(c.token, "POST", "/checkout/preferences", {
    items: [{ id: tab.code, title: `Pedido ${opts.brand} ${tab.code}`, quantity: 1, unit_price: Math.round(tab.total), currency_id: "CLP" }],
    payer: { name: first || undefined, surname: rest.join(" ") || undefined, email: cleanEmail(tab.email) ?? undefined },
    external_reference: tab.id,
    back_urls: { success: back, pending: back, failure: back },
    ...(isPublic ? { auto_return: "approved", notification_url: `${opts.origin}/api/mercadopago/notify/${encodeURIComponent(opts.orderToken)}` } : {}),
    // The kitchen needs an answer now: only approved or rejected, no "pending" payments nor cash vouchers paid days later
    binary_mode: true,
    payment_methods: { excluded_payment_types: [{ id: "ticket" }] },
    statement_descriptor: opts.brand.slice(0, 13),
    expires: true, expiration_date_to: new Date(Date.now() + MINUTES_TO_PAY * 60_000).toISOString().replace("Z", "+00:00"),
  });
  const url = (c.token!.startsWith("TEST-") && p.sandbox_init_point) || p.init_point;
  await db().query("UPDATE tabs SET pay_status='pending', pay_provider='mercadopago', pay_token=?, pay_request_id=NULL, pay_url=? WHERE id=? AND (pay_status IS NULL OR pay_status<>'approved')", [p.id, url, tab.id]);
  return url;
}

type Payment = {
  id: number | string; status: string; status_detail?: string; external_reference?: string | null; transaction_amount: number; currency_id?: string;
  payment_type_id?: string; installments?: number; authorization_code?: string | null; card?: { last_four_digits?: string | null } | null;
};
type Row = { id: string; pay_status: string | null; pay_request_id: string | null; channel_total: number | null };

/**
 * Asks Mercado Pago for the payments of an order and updates it. Safe to call many times.
 * `paymentId`: the payment named in the return address or the notice (the search can take a moment to include it).
 * `back`: the customer returned to our store. Only then a rejected card counts as "rejected": before that they are still
 * on Mercado Pago's page and can try another card.
 */
export async function syncMercadoPago(tabId: string, opts: { paymentId?: string | null; back?: boolean } = {}): Promise<string | null> {
  const [t] = await q<Row>("SELECT id, pay_status, pay_request_id, channel_total FROM tabs WHERE pay_provider='mercadopago' AND id=?", [tabId]);
  if (!t) return null;
  const { token } = await getMercadoPagoConfig();
  if (!token) return t.pay_status;

  const found: Payment[] = [];
  if (opts.paymentId && /^\d{1,30}$/.test(opts.paymentId)) {
    const p = await call<Payment>(token, "GET", `/v1/payments/${opts.paymentId}`).catch((e) => { if (e instanceof ApiError && e.status === 404) return null; throw e; });
    if (p?.external_reference === t.id) found.push(p); // never trust a payment made for another order
  }
  if (!found.some((p) => p.status === "approved")) {
    const r = await call<{ results?: Payment[] }>(token, "GET", `/v1/payments/search?external_reference=${encodeURIComponent(t.id)}&sort=date_created&criteria=desc&limit=20`);
    found.push(...(r.results ?? []).filter((p) => p.external_reference === t.id));
  }

  const paid = found.find((p) => p.status === "approved");
  if (paid) return approve(t, paid);
  if (t.pay_status !== "pending") return t.pay_status;
  if (found.some((p) => ["pending", "in_process", "authorized"].includes(p.status))) return "pending";
  if (opts.back) {
    await db().query("UPDATE tabs SET pay_status='rejected' WHERE id=? AND pay_status='pending'", [t.id]);
    return "rejected";
  }
  return "pending";
}

async function approve(t: Row, p: Payment): Promise<string> {
  const total = Number(t.channel_total ?? 0), id = String(p.id);
  const addNote = (text: string) => db().query("UPDATE tabs SET notes=CONCAT(COALESCE(notes,''), ?) WHERE id=? AND COALESCE(notes,'') NOT LIKE ?", [`\n${text}`, t.id, `%${id}%`]);
  if (t.pay_status === "approved") {
    // Two payment pages open, both paid: the restaurant has to give one back
    if (t.pay_request_id && t.pay_request_id !== id) await addNote(`OJO: segundo pago de Mercado Pago (${id}) por este pedido. Hay que devolverlo.`);
    return "approved";
  }
  if (Math.round(p.transaction_amount) !== Math.round(total) || (p.currency_id && p.currency_id !== "CLP")) {
    // Should never happen: the amount is set by the server. Keep it out of the kitchen and let staff check.
    await addNote(`Mercado Pago: el pago ${id} fue de ${p.transaction_amount} ${p.currency_id ?? ""}, distinto al total. Revisar.`);
    await db().query("UPDATE tabs SET pay_status='rejected' WHERE id=? AND pay_status='pending'", [t.id]);
    return "rejected";
  }
  // Paid after a rejected card, or after the order was closed for not being paid: the money is in, so the restaurant must see it
  await db().query(`UPDATE tabs SET pay_status='pending', status='open', void_reason=NULL WHERE id=? AND (
      (status='open' AND pay_status IN ('rejected','failed')) OR (status='voided' AND pay_status='expired'))`, [t.id]);
  await db().query("UPDATE tabs SET pay_request_id=? WHERE id=? AND pay_status='pending'", [id, t.id]);
  await markWebPaid(t.id, total, "Mercado Pago Web", [`Mercado Pago pago ${id}`, p.authorization_code ? `autorización ${p.authorization_code}` : null,
    p.card?.last_four_digits ? `tarjeta **${p.card.last_four_digits}` : null, paymentType(p)].filter(Boolean).join(" · "));
  return "approved";
}

const paymentType = (p: Payment) =>
  p.payment_type_id === "debit_card" ? "débito" : p.payment_type_id === "prepaid_card" ? "prepago" : p.payment_type_id === "account_money" ? "dinero en cuenta"
    : p.payment_type_id === "credit_card" ? `crédito${(p.installments ?? 1) > 1 ? ` ${p.installments} cuotas` : ""}` : null;
