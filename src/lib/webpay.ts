import "server-only";
import { randomUUID } from "node:crypto";
import { db, q, getSetting } from "./pos";

// Transbank Webpay Plus (REST API v1.2). The customer is sent to Webpay's payment page, comes back to
// /pedir/webpay/vuelta and the app "commits" (confirms) the payment there. Webpay reverses any payment
// that is not committed, so the order only reaches the restaurant after a successful commit.
// Docs: transbankdevelopers.cl/referencia/webpay
const BASE = { test: "https://webpay3gint.transbank.cl", production: "https://webpay3g.transbank.cl" } as const;
const PATH = "/rswebpaytransaction/api/webpay/v1.2/transactions";
export type WebpayEnv = keyof typeof BASE;

/** Transbank's public integration (test) credentials for Webpay Plus. */
export const WEBPAY_TEST = { code: "597055555532", key: "579B532A7440BB0C9079DED94D31EA1615BACEB56610332264630D42D0A36B1C" } as const;

export type WebpayConfig = { /** Offered to customers (switch in Tienda web, off until someone turns it on). Payments already started finish either way. */ on: boolean; code: string | null; key: string | null; env: WebpayEnv };

export async function getWebpayConfig(): Promise<WebpayConfig> {
  const [code, key, env, on] = await Promise.all([getSetting("webpay_code"), getSetting("webpay_key"), getSetting("webpay_env"), getSetting("webpay_on")]);
  return { on: on === "1", code, key, env: env === "production" ? "production" : "test" };
}
export const webpayReady = (c: WebpayConfig) => !!(c.code && c.key);

const base = (env: WebpayEnv) => process.env.WEBPAY_API_BASE || BASE[env];

async function call<T>(c: WebpayConfig, method: "POST" | "PUT" | "GET", path: string, body?: object): Promise<T> {
  if (!webpayReady(c)) throw new Error("Webpay no está configurado.");
  const res = await fetch(base(c.env) + PATH + path, {
    method,
    headers: { "Tbk-Api-Key-Id": c.code!, "Tbk-Api-Key-Secret": c.key!, "Content-Type": "application/json", Accept: "application/json" },
    body: body ? JSON.stringify(body) : undefined, cache: "no-store", signal: AbortSignal.timeout(30000),
  });
  const data = await res.json().catch(() => ({})) as { error_message?: string };
  if (!res.ok) throw new Error(`Webpay: ${data.error_message ?? `error ${res.status}`}`);
  return data as T;
}

export type WebpayResult = {
  vci?: string; amount: number; status: string; buy_order: string; session_id: string;
  card_detail?: { card_number?: string }; accounting_date?: string; transaction_date?: string;
  authorization_code?: string; payment_type_code?: string; response_code: number; installments_number?: number;
};

/** Starts a Webpay payment for a web order. Returns the address in our app that sends the customer to Webpay. */
export async function startWebpay(tab: { id: string; code: string; total: number }, opts: { origin: string; orderToken: string }) {
  const c = await getWebpayConfig();
  const buyOrder = `${tab.code}-${Date.now().toString(36)}`.replace(/[^A-Za-z0-9-]/g, "").slice(0, 26);
  const r = await call<{ token: string; url: string }>(c, "POST", "", {
    buy_order: buyOrder, session_id: tab.id.slice(0, 61), amount: Math.round(tab.total),
    return_url: `${opts.origin}/pedir/webpay/vuelta?t=${encodeURIComponent(opts.orderToken)}`,
  });
  await db().query("UPDATE tabs SET pay_status='pending', pay_provider='webpay', pay_token=?, pay_request_id=NULL, pay_url=? WHERE id=?", [r.token, r.url, tab.id]);
  return `${opts.origin}/pedir/webpay/ir?t=${encodeURIComponent(opts.orderToken)}`;
}

type Row = { id: string; pay_token: string | null; pay_status: string | null; channel_total: number | null };
const rowSql = "SELECT id, pay_token, pay_status, channel_total FROM tabs WHERE pay_provider='webpay' AND ";

/** Customer came back from Webpay with token_ws: confirm the payment (commit). Safe to call many times. */
export async function commitWebpay(tabId: string, token: string): Promise<"approved" | "rejected" | "pending"> {
  const [t] = await q<Row>(rowSql + "id=?", [tabId]);
  if (!t || t.pay_token !== token) return "rejected"; // an old or foreign token: never trust it
  if (t.pay_status === "approved") return "approved";
  // Cancelled by the customer, or closed for not paying: without the commit, Webpay gives the money back by itself
  if (t.pay_status === "expired") return "rejected";
  const c = await getWebpayConfig();
  let r: WebpayResult;
  try {
    r = await call<WebpayResult>(c, "PUT", `/${encodeURIComponent(token)}`);
  } catch (e) {
    // Already committed (page reloaded, two tabs…) or not finished: ask for the status instead
    try { r = await call<WebpayResult>(c, "GET", `/${encodeURIComponent(token)}`); } catch { throw e; }
  }
  return apply(t, r);
}

async function apply(t: Row, r: WebpayResult): Promise<"approved" | "rejected" | "pending"> {
  if (r.status === "AUTHORIZED" && r.response_code === 0) {
    if (Math.round(r.amount) !== Math.round(Number(t.channel_total ?? 0))) {
      // Should never happen: the amount is set by the server. Keep it out of the kitchen and let staff check.
      await db().query("UPDATE tabs SET pay_status='rejected', notes=CONCAT(COALESCE(notes,''), ?) WHERE id=? AND pay_status='pending'",
        [`\nWebpay: monto pagado ${r.amount} distinto al total, revisar`, t.id]);
      return "rejected";
    }
    await markWebPaid(t.id, Number(t.channel_total ?? 0), "Webpay Web",
      `Webpay autorización ${r.authorization_code ?? "-"}${r.card_detail?.card_number ? ` · tarjeta **${r.card_detail.card_number}` : ""}${r.payment_type_code ? ` · ${paymentType(r.payment_type_code, r.installments_number)}` : ""}`);
    return "approved";
  }
  if (r.status === "INITIALIZED") return "pending";
  await db().query("UPDATE tabs SET pay_status='rejected' WHERE id=? AND pay_status='pending'", [t.id]);
  return "rejected";
}

const paymentType = (code: string, n?: number) =>
  code === "VD" ? "débito" : code === "VP" ? "prepago" : code === "VN" ? "crédito" : `crédito ${n ?? ""} cuotas (${code})`;

/** Customer cancelled on Webpay's page, or the page timed out. */
export async function cancelWebpay(tabId: string) {
  await db().query("UPDATE tabs SET pay_status='rejected' WHERE id=? AND pay_provider='webpay' AND pay_status='pending'", [tabId]);
}

/** Order still waiting (customer closed the page before coming back): ask Webpay and commit if it was paid. */
export async function syncWebpay(tabId: string): Promise<string | null> {
  const [t] = await q<Row>(rowSql + "id=?", [tabId]);
  if (!t?.pay_token || t.pay_status !== "pending") return t?.pay_status ?? null;
  const c = await getWebpayConfig();
  if (!webpayReady(c)) return t.pay_status;
  const s = await call<WebpayResult>(c, "GET", `/${encodeURIComponent(t.pay_token)}`);
  if (s.status === "INITIALIZED") {
    // Paid but never came back: a commit confirms it (Webpay refuses it if the customer did not pay)
    const r = await call<WebpayResult>(c, "PUT", `/${encodeURIComponent(t.pay_token)}`).catch(() => null);
    return r ? apply(t, r) : "pending";
  }
  return apply(t, s);
}

/**
 * Payment approved: record it and put the order in the "Pendientes" column so the restaurant sees it. An order closed or
 * cancelled in the meantime opens again: the money is in.
 */
export async function markWebPaid(tabId: string, amount: number, methodName: string, note: string | null) {
  const [r] = await db().query("UPDATE tabs SET pay_status='approved', channel_state='pending', status=IF(status='voided','open',status), void_reason=NULL, state_changed_at=NOW() WHERE id=? AND (pay_status='pending' OR (pay_status='expired' AND status='voided'))", [tabId]) as unknown as [{ affectedRows: number }];
  if (!r.affectedRows) return; // already handled
  const word = methodName.split(" ")[0].toLowerCase();
  let [m] = await q<{ id: string }>("SELECT id FROM payment_methods WHERE LOWER(name) LIKE ? ORDER BY active DESC, name LIMIT 1", [`%${word}%`]);
  if (!m) {
    m = { id: randomUUID() };
    await db().query("INSERT INTO payment_methods (id, name, is_cash, active) VALUES (?, ?, 0, 0)", [m.id, methodName]);
  }
  await db().query("INSERT INTO tab_payments (id, tab_id, method_id, amount, tip_amount) VALUES (?,?,?,?,0)", [randomUUID(), tabId, m.id, amount]);
  if (note) await db().query("UPDATE tabs SET notes=CONCAT(COALESCE(notes,''), ?) WHERE id=?", [`\n${note}`, tabId]);
  // Thanks and bill in the customer's chat. The payment is already saved: a problem here must never undo it
  await import("./chat-orders").then((m) => m.announcePayment(tabId)).catch((e) => console.error("announcePayment", e));
}
