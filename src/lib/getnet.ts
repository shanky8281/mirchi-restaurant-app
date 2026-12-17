import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { db, q, getSetting } from "./pos";

// Getnet Chile "Web Checkout" (Santander). The customer is sent to Getnet's payment page and comes back to the store.
// Docs: Getnet "Manual de Integración API Web Checkout" (getnet.cl/developers).
const BASE = { test: "https://checkout.test.getnet.cl", production: "https://checkout.getnet.cl" } as const;
export type GetnetEnv = keyof typeof BASE;

export type GetnetConfig = { login: string | null; secret: string | null; env: GetnetEnv };

export async function getGetnetConfig(): Promise<GetnetConfig> {
  const [login, secret, env] = await Promise.all([getSetting("getnet_login"), getSetting("getnet_secret"), getSetting("getnet_env")]);
  return { login, secret, env: env === "production" ? "production" : "test" };
}
export const getnetReady = (c: GetnetConfig) => !!(c.login && c.secret);

const base = (env: GetnetEnv) => process.env.GETNET_API_BASE || BASE[env];

/** Santiago time with offset, e.g. 2026-12-07T14:42:22-03:00 (Getnet rejects a seed more than 5 minutes off). */
function isoWithOffset(d: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  }).formatToParts(d);
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  const local = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second);
  const off = Math.round((local - Math.floor(d.getTime() / 1000) * 1000) / 60000);
  const sign = off >= 0 ? "+" : "-", a = Math.abs(off);
  return `${p.year}-${p.month}-${p.day}T${String(+p.hour % 24).padStart(2, "0")}:${p.minute}:${p.second}${sign}${String(Math.floor(a / 60)).padStart(2, "0")}:${String(a % 60).padStart(2, "0")}`;
}

function auth(c: GetnetConfig) {
  const nonce = randomBytes(16);
  const seed = isoWithOffset(new Date());
  const tranKey = createHash("sha256").update(Buffer.concat([nonce, Buffer.from(seed + c.secret)])).digest("base64");
  return { login: c.login, tranKey, nonce: nonce.toString("base64"), seed };
}

async function call<T>(c: GetnetConfig, path: string, body: object): Promise<T> {
  if (!getnetReady(c)) throw new Error("Getnet no está configurado.");
  const res = await fetch(base(c.env) + path, {
    method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ auth: auth(c), ...body }), cache: "no-store", signal: AbortSignal.timeout(20000),
  });
  const data = await res.json().catch(() => ({})) as { status?: { status?: string; message?: string } };
  if (!res.ok || data.status?.status === "FAILED") throw new Error(`Getnet: ${data.status?.message ?? `error ${res.status}`}`);
  return data as T;
}

// Getnet refuses these characters in any field
const clean = (s: string, max: number) => s.replace(/[[\]{}|"'\\*=~¡!]/g, "").trim().slice(0, max);

export type SessionStatus = "APPROVED" | "REJECTED" | "PENDING" | "FAILED" | "OK" | string;

/** Starts a payment for a web order and returns the Getnet page to send the customer to. */
export async function startPayment(tab: { id: string; code: string; total: number; name: string | null; phone: string | null }, opts: {
  returnUrl: string; ipAddress: string; userAgent: string; brand: string;
}) {
  const c = await getGetnetConfig();
  const reference = clean(`${tab.code}-${Date.now().toString(36)}`, 32);
  const [first, ...rest] = (tab.name ?? "").trim().split(/\s+/);
  const r = await call<{ requestId: number | string; processUrl: string }>(c, "/api/session", {
    locale: "es_CL",
    buyer: { name: clean(first || "Cliente", 60), surname: clean(rest.join(" ") || "Web", 60), mobile: clean(tab.phone ?? "", 30) || undefined },
    payment: { reference, description: clean(`Pedido ${opts.brand} ${tab.code}`, 255), amount: { currency: "CLP", total: Math.round(tab.total) } },
    expiration: isoWithOffset(new Date(Date.now() + 15 * 60_000)),
    returnUrl: opts.returnUrl, cancelUrl: opts.returnUrl,
    // Go straight back to our order page after paying, without Getnet's own result screen
    skipResult: true,
    ipAddress: opts.ipAddress, userAgent: clean(opts.userAgent, 255) || "Mozilla/5.0",
  });
  await db().query("UPDATE tabs SET pay_status='pending', pay_request_id=?, pay_url=? WHERE id=?", [String(r.requestId), r.processUrl, tab.id]);
  return r.processUrl;
}

type SessionInfo = {
  status: { status: SessionStatus; message?: string };
  payment?: { status: { status: SessionStatus }; internalReference?: number; authorization?: string; amount?: { to?: { total?: number } } }[];
};

/** Asks Getnet how the payment went and updates the order. Safe to call many times. */
export async function syncPayment(tabId: string): Promise<string | null> {
  const [t] = await q<{ pay_request_id: string | null; pay_status: string | null; channel_total: number | null; status: string }>(
    "SELECT pay_request_id, pay_status, channel_total, status FROM tabs WHERE id=?", [tabId]);
  if (!t?.pay_request_id || t.pay_status !== "pending") return t?.pay_status ?? null;
  const info = await call<SessionInfo>(await getGetnetConfig(), `/api/session/${encodeURIComponent(t.pay_request_id)}`, {});
  const s = info.status.status;
  if (s === "APPROVED") await markPaid(tabId, Number(t.channel_total ?? 0), info.payment?.[0]?.authorization ?? null);
  else if (s === "REJECTED") await db().query("UPDATE tabs SET pay_status='rejected' WHERE id=? AND pay_status='pending'", [tabId]);
  return s === "APPROVED" ? "approved" : s === "REJECTED" ? "rejected" : "pending";
}

/** Payment approved: record it and put the order in the "Pendientes" column so the restaurant sees it. */
async function markPaid(tabId: string, amount: number, authorization: string | null) {
  const [r] = await db().query("UPDATE tabs SET pay_status='approved', channel_state='pending', state_changed_at=NOW() WHERE id=? AND pay_status='pending'", [tabId]) as unknown as [{ affectedRows: number }];
  if (!r.affectedRows) return; // already handled
  let [m] = await q<{ id: string }>("SELECT id FROM payment_methods WHERE name LIKE '%getnet%' ORDER BY active DESC, name LIMIT 1");
  if (!m) {
    m = { id: randomUUID() };
    await db().query("INSERT INTO payment_methods (id, name, is_cash, active) VALUES (?, 'Getnet Web', 0, 0)", [m.id]);
  }
  await db().query("INSERT INTO tab_payments (id, tab_id, method_id, amount, tip_amount) VALUES (?,?,?,?,0)", [randomUUID(), tabId, m.id, amount]);
  if (authorization) await db().query("UPDATE tabs SET notes=CONCAT(COALESCE(notes,''), ?) WHERE id=?", [`\nGetnet autorización ${authorization}`, tabId]);
}

/** Notification from Getnet: check the signature, then ask Getnet for the real status. */
export async function handleNotification(body: { requestId?: string | number; status?: { status?: string; date?: string }; signature?: string }) {
  const c = await getGetnetConfig();
  if (!body.requestId || !body.signature || !c.secret) return false;
  const expected = createHash("sha1").update(`${body.requestId}${body.status?.status ?? ""}${body.status?.date ?? ""}${c.secret}`).digest("hex");
  const expected256 = createHash("sha256").update(`${body.requestId}${body.status?.status ?? ""}${body.status?.date ?? ""}${c.secret}`).digest("hex");
  const sig = body.signature.replace(/^sha256:/, "");
  if (sig !== expected && sig !== expected256) return false;
  const [t] = await q<{ id: string }>("SELECT id FROM tabs WHERE pay_request_id=?", [String(body.requestId)]);
  if (t) await syncPayment(t.id);
  return true;
}

/** Orders still waiting for Getnet (customer closed the page, notice lost…): check them at most once a minute each. */
const lastCheck = new Map<string, number>();
export async function syncWaitingPayments() {
  const c = await getGetnetConfig();
  if (!getnetReady(c)) return;
  const waiting = await q<{ id: string }>("SELECT id FROM tabs WHERE pay_status='pending' AND opened_at >= NOW() - INTERVAL 2 HOUR LIMIT 10");
  for (const w of waiting) {
    if (Date.now() - (lastCheck.get(w.id) ?? 0) < 60_000) continue;
    lastCheck.set(w.id, Date.now());
    await syncPayment(w.id).catch(() => null);
  }
  // Abandoned payments: the order never reached the kitchen, so it is just closed.
  await db().query(`UPDATE tabs SET pay_status='expired', status='voided', void_reason='Pago web no completado'
    WHERE pay_status IN ('pending','rejected','failed') AND channel_state IS NULL AND opened_at < NOW() - INTERVAL 2 HOUR`);
}
