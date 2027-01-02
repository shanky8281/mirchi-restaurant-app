import "server-only";
import { randomUUID } from "node:crypto";
import { db, q, getSetting } from "./pos";
import { cleanEmail } from "./email";
import { cleanText, getnetCall, GetnetError, isoWithOffset, validSignature, type GetnetConfig, type GetnetNotice } from "./getnet";
import { parseRut } from "./sii";
import { markWebPaid } from "./webpay";

// Saved cards with Getnet Click. The first time, the customer types the card on Getnet's page (their bank may ask who
// they are) and comes back to /pedir/tarjeta/vuelta/<order token>, where the order is charged. Next time, one tap here
// charges it, with no bank page. We never see the card number: Getnet gives a token, useless without our Getnet keys.
// Only customers signed in with Google can save a card, and only they can pay with it.
// Docs: Getnet "Manual de Integración Getnet Click" (session with `subscription`, then /api/collect).
export const CARD_PROVIDER = "getnet_click";

/** Getnet Click has its own login and secret, different from Web Checkout's. Off until someone turns it on. */
export async function getCardConfig(): Promise<GetnetConfig> {
  const [login, secret, env, on] = await Promise.all([getSetting("getnet_click_login"), getSetting("getnet_click_secret"), getSetting("getnet_click_env"), getSetting("getnet_click_on")]);
  return { on: on === "1", login, secret, env: env === "production" ? "production" : "test" };
}

/** Discount for paying with a saved card (Tienda web): `amount` off when the dishes, without delivery, add up to `min`. */
export type CardOffer = { amount: number; min: number };
/** Name of that discount on the bill. */
const OFFER_NAME = "Descuento tarjeta guardada";

/** `once`: one discount per person. An amount of 0 turns it off. */
export async function getCardOffer(): Promise<CardOffer & { once: boolean }> {
  const [amount, min, once] = await Promise.all([getSetting("card_discount"), getSetting("card_discount_min"), getSetting("card_discount_once")]);
  return { amount: Number(amount ?? 5000) || 0, min: Number(min ?? 20000) || 0, once: once !== "0" };
}

/** The discount this customer can still get. The RUT counts too, so a second Google account does not get it again. */
export async function offerFor(customerId: string, rut?: string | null): Promise<CardOffer | null> {
  const { once, ...offer } = await getCardOffer();
  if (!offer.amount) return null;
  if (!once) return offer;
  const used = await q(`SELECT 1 FROM tab_discounts d JOIN tabs t ON t.id=d.tab_id WHERE d.name=? AND d.voided_at IS NULL
      AND (t.pay_status='approved' OR (t.pay_status='pending' AND t.pay_token IS NOT NULL))
      AND (t.customer_id=? OR t.customer_id IN (SELECT customer_id FROM customer_cards WHERE rut IN (SELECT rut FROM customer_cards WHERE customer_id=? UNION SELECT ?))) LIMIT 1`,
    [OFFER_NAME, customerId, customerId, (rut && parseRut(rut)?.full) || ""]);
  return used.length ? null : offer;
}
export const addOffer = (tabId: string, amount: number) => db().query("INSERT INTO tab_discounts (id, tab_id, name, amount) VALUES (?,?,?,?)", [randomUUID(), tabId, OFFER_NAME, amount]);

/** The order will be paid another way: it goes back to its full price. */
export async function dropOffer(tabId: string) {
  for (const d of await q<{ id: string; amount: number }>("SELECT id, amount FROM tab_discounts WHERE tab_id=? AND name=? AND voided_at IS NULL", [tabId, OFFER_NAME])) {
    const [r] = await db().query("UPDATE tab_discounts SET voided_at=NOW() WHERE id=? AND voided_at IS NULL", [d.id]) as unknown as [{ affectedRows: number }];
    if (r.affectedRows) await db().query("UPDATE tabs SET channel_total=channel_total+? WHERE id=?", [d.amount, tabId]);
  }
}

/** What the browser may know about a saved card. */
export type SavedCard = { id: string; brand: string; last4: string };
type CardRow = { id: string; token: string; rut: string; brand: string | null; last4: string | null };

export async function savedCards(customerId: string): Promise<SavedCard[]> {
  const { env } = await getCardConfig();
  const rows = await q<CardRow>("SELECT id, brand, last4 FROM customer_cards WHERE customer_id=? AND env=? AND token IS NOT NULL ORDER BY COALESCE(last_used_at, created_at) DESC LIMIT 5", [customerId, env]);
  return rows.map((r) => ({ id: r.id, brand: r.brand ?? "Tarjeta", last4: r.last4 ?? "" }));
}
const getCard = async (customerId: string, cardId: string, env: string) =>
  (await q<CardRow>("SELECT id, token, rut, brand, last4 FROM customer_cards WHERE id=? AND customer_id=? AND env=? AND token IS NOT NULL", [cardId, customerId, env]))[0] ?? null;
export const ownsCard = async (customerId: string, cardId: string) => !!(await getCard(customerId, cardId, (await getCardConfig()).env));

export async function deleteCard(customerId: string, cardId: string) {
  const c = await getCardConfig(), card = await getCard(customerId, cardId, c.env);
  if (!card) return;
  // The row stays without the card: it remembers who already had the discount
  await db().query("UPDATE customer_cards SET token=NULL, brand=NULL, last4=NULL, valid_until=NULL WHERE id=? AND customer_id=?", [cardId, customerId]);
  await invalidate(c, card.token);
}
/** Getnet forgets the card too. Not worth stopping for: without our copy nobody can charge it. */
const invalidate = (c: GetnetConfig, token: string) =>
  getnetCall(c, "/api/instrument/invalidate", { locale: "es_CL", instrument: { token: { token } } }).catch((e) => console.error("getnet click invalidate", e));

type Tab = { id: string; code: string; total: number; name: string | null; phone: string | null; email?: string | null };
type Browser = { ipAddress: string; userAgent: string };

const person = (name: string | null, email: string | null | undefined, rut: string) => {
  const [first, ...rest] = (name ?? "").trim().split(/\s+/);
  return { documentType: "CLRUT", document: rut, name: cleanText(first || "Cliente", 60), surname: cleanText(rest.join(" ") || "Web", 60), email: cleanEmail(email) ?? undefined };
};

/** "Guardar mi tarjeta y pagar": returns the Getnet page where the customer types the card. */
export async function startCard(tab: Tab, customerId: string, rutText: string, opts: Browser & { origin: string; orderToken: string; brand: string }) {
  const c = await getCardConfig(), rut = parseRut(rutText);
  if (!rut) throw new Error("Escribe un RUT válido.");
  const back = `${opts.origin}/pedir/tarjeta/vuelta/${encodeURIComponent(opts.orderToken)}`;
  const r = await getnetCall<{ requestId: number | string; processUrl: string }>(c, "/api/session", {
    locale: "es_CL", buyer: person(tab.name, tab.email, rut.full),
    subscription: { reference: newReference(tab.code), description: cleanText(`Guardar tarjeta en ${opts.brand}`, 255) },
    expiration: isoWithOffset(new Date(Date.now() + 15 * 60_000)), returnUrl: back, cancelUrl: back, skipResult: true,
    ipAddress: opts.ipAddress, userAgent: cleanText(opts.userAgent, 255) || "Mozilla/5.0",
  });
  await db().query("INSERT INTO customer_cards (id, customer_id, env, request_id, rut) VALUES (?,?,?,?,?)", [randomUUID(), customerId, c.env, String(r.requestId), rut.full]);
  await db().query("UPDATE tabs SET pay_status='pending', pay_provider=?, pay_token=NULL, pay_request_id=?, pay_url=? WHERE id=?", [CARD_PROVIDER, String(r.requestId), r.processUrl, tab.id]);
  return r.processUrl;
}
const newReference = (code: string) => cleanText(`${code}-${Date.now().toString(36)}`, 32);

/** One tap: charges an order that has not been paid yet to a saved card of the customer. */
export async function payWithCard(tabId: string, customerId: string, cardId: string): Promise<string> {
  const c = await getCardConfig(), card = await getCard(customerId, cardId, c.env);
  if (!card) throw new Error("Esa tarjeta ya no está guardada. Elige otra forma de pago.");
  return claimAndCharge(c, tabId, card, "pay_provider IS NULL AND pay_status='failed'", []);
}

type PayRow = { id: string; code: string; status: string; pay_status: string | null; pay_provider: string | null; pay_token: string | null; pay_request_id: string | null; pay_url: string | null; channel_total: number | null; customer_id: string | null; customer_name: string | null; customer_email: string | null; age: number };
const payRow = async (tabId: string) => (await q<PayRow>(`SELECT id, code, status, pay_status, pay_provider, pay_token, pay_request_id, pay_url, channel_total, customer_id, customer_name, customer_email,
    TIMESTAMPDIFF(SECOND, COALESCE(state_changed_at, opened_at), NOW()) AS age FROM tabs WHERE id=? AND channel='web'`, [tabId]))[0];

/**
 * Only one request may charge an order (the return page, Getnet's notice and the Pedidos screen can arrive together):
 * whoever writes the charge's reference in pay_token does it. pay_url keeps the card used, in case it must be asked again.
 */
async function claimAndCharge(c: GetnetConfig, tabId: string, card: CardRow, when: string, params: unknown[]): Promise<string> {
  const t = await payRow(tabId);
  if (!t) throw new Error("No encontramos el pedido.");
  const [r] = await db().query(`UPDATE tabs SET pay_provider=?, pay_status='pending', pay_token=?, pay_request_id=NULL, pay_url=?, state_changed_at=NOW()
    WHERE id=? AND status='open' AND channel_state IS NULL AND pay_token IS NULL AND ${when}`, [CARD_PROVIDER, newReference(t.code), card.id, tabId, ...params]) as unknown as [{ affectedRows: number }];
  if (!r.affectedRows) return (await payRow(tabId))?.pay_status ?? "pending";
  await db().query("UPDATE customer_cards SET last_used_at=NOW() WHERE id=?", [card.id]);
  return charge(c, (await payRow(tabId))!, card);
}

type Charged = { requestId?: number | string; status: { status: string; message?: string }; payment?: { status: { status: string; message?: string }; authorization?: string; amount?: { to?: { total?: number } } }[] | null };

/** Sends the charge. Getnet answers a repeated reference with the first charge, so asking again never charges twice. */
async function charge(c: GetnetConfig, t: PayRow, card: CardRow): Promise<string> {
  let r: Charged;
  try {
    r = await getnetCall<Charged>(c, "/api/collect", {
      locale: "es_CL", instrument: { token: { token: card.token } }, payer: person(t.customer_name, t.customer_email, card.rut),
      payment: { reference: t.pay_token, description: `Pedido web ${t.code}`, amount: { currency: "CLP", total: Math.round(Number(t.channel_total ?? 0)) } },
    });
  } catch (e) {
    console.error("getnet click", t.code, e);
    // Getnet said no (for example, the amount is over its limit): nothing was charged
    if (e instanceof GetnetError && e.refused) return rejected(t.id);
    return "processing"; // no answer: it may have been charged. syncCard asks again
  }
  if (r.requestId) await db().query("UPDATE tabs SET pay_request_id=? WHERE id=? AND pay_provider=? AND pay_token=?", [String(r.requestId), t.id, CARD_PROVIDER, t.pay_token]);
  return settle(t, card, r);
}

async function rejected(tabId: string) {
  await db().query("UPDATE tabs SET pay_status='rejected' WHERE id=? AND pay_status='pending'", [tabId]);
  return "rejected";
}

async function settle(t: PayRow, card: CardRow | null, r: Charged): Promise<string> {
  const p = r.payment?.[0], s = r.status.status;
  if (s === "APPROVED" && p?.status.status === "APPROVED") {
    await markWebPaid(t.id, Number(t.channel_total ?? 0), "Getnet Web", `Getnet tarjeta guardada${card?.last4 ? ` **${card.last4}` : ""}${p.authorization ? ` · autorización ${p.authorization}` : ""}`);
    return "approved";
  }
  return s === "REJECTED" || s === "FAILED" ? rejected(t.id) : "processing";
}

type Registered = { status: { status: string }; subscription?: { instrument?: { keyword: string; value: string | number | null }[] } | null };

/**
 * How is this order's payment going? Finishes what is pending: the card just saved gets charged, and a charge without an
 * answer is asked again. Safe to call many times. "processing": the charge was sent, so nothing else may be paid or cancelled.
 */
export async function syncCard(tabId: string): Promise<string | null> {
  const t = await payRow(tabId);
  if (!t || t.pay_provider !== CARD_PROVIDER || (t.pay_status !== "pending" && !(t.pay_status === "expired" && t.pay_token))) return t?.pay_status ?? null;
  const c = await getCardConfig();
  if (!t.pay_token) return t.pay_request_id && t.status === "open" ? finishSaving(c, t) : t.pay_status;
  const card = t.pay_url && t.customer_id ? await getCard(t.customer_id, t.pay_url, c.env) : null;
  if (t.pay_request_id) return settle(t, card, await getnetCall<Charged>(c, `/api/session/${encodeURIComponent(t.pay_request_id)}`, {}));
  // The first request is still running, or it is too late to charge without the customer waiting for it
  return card && t.pay_status === "pending" && t.age > 25 && t.age < 15 * 60 ? charge(c, t, card) : "processing";
}

/** Back from Getnet's page: keep the card and charge the order with it. */
async function finishSaving(c: GetnetConfig, t: PayRow): Promise<string> {
  const r = await getnetCall<Registered>(c, `/api/session/${encodeURIComponent(t.pay_request_id!)}`, {});
  if (r.status.status === "REJECTED" || r.status.status === "FAILED") return rejected(t.id);
  const f = (k: string) => { const v = r.subscription?.instrument?.find((i) => i.keyword === k)?.value; return v == null ? null : String(v); };
  const token = f("token");
  if (r.status.status !== "APPROVED" || !token) return "pending";
  await db().query("UPDATE customer_cards SET token=?, brand=?, last4=?, valid_until=? WHERE request_id=? AND env=? AND token IS NULL",
    [token, cleanText(f("franchiseName") ?? "Tarjeta", 40), (f("lastDigits") ?? "").slice(-4), f("validUntil")?.slice(0, 10) ?? null, t.pay_request_id, c.env]);
  const [card] = await q<CardRow & { customer_id: string; valid_until: string | null }>("SELECT id, customer_id, token, rut, brand, last4, valid_until FROM customer_cards WHERE request_id=? AND env=? AND token IS NOT NULL", [t.pay_request_id, c.env]);
  if (!card || card.customer_id !== t.customer_id) return "pending"; // never charge somebody else's card
  // The same card saved before: keep only the new one
  for (const old of await q<CardRow>("SELECT id, token FROM customer_cards WHERE customer_id=? AND env=? AND brand=? AND last4=? AND valid_until<=>? AND token<>? AND id<>?", [card.customer_id, c.env, card.brand, card.last4, card.valid_until, card.token, card.id]))
    await deleteCard(card.customer_id, old.id);
  return claimAndCharge(c, t.id, card, "pay_status='pending' AND pay_provider=? AND pay_request_id=?", [CARD_PROVIDER, t.pay_request_id]);
}

/** Notice from Getnet about a saved card or a charge: checks the signature, then asks for the real status. */
export async function handleCardNotice(body: GetnetNotice): Promise<boolean> {
  if (!validSignature(await getCardConfig(), body)) return false;
  const [t] = await q<{ id: string }>("SELECT id FROM tabs WHERE pay_provider=? AND (pay_request_id=? OR pay_token=?) LIMIT 1", [CARD_PROVIDER, String(body.requestId), String(body.reference ?? "")]);
  if (t) {
    // Charged, but its answer never reached us: now we know which charge to ask about
    await db().query("UPDATE tabs SET pay_request_id=? WHERE id=? AND pay_token=? AND pay_request_id IS NULL", [String(body.requestId), t.id, String(body.reference ?? "")]);
    await syncCard(t.id);
  }
  return true;
}
