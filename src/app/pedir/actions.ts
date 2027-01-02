"use server";

import { headers } from "next/headers";
import { createWebOrder, getWebOrder, getWebStoreConfig, DiscountGone, FeeChanged, type WebOrderInput } from "@/lib/webstore";
import { getDirectConfig, quoteDelivery } from "@/lib/uber-direct";
import { startOnlinePayment, payGateway, cancelUnpaid } from "@/lib/payments";
import { BRAND } from "@/lib/brand";
import { currentCustomer, currentCustomerId, linkOrderToCustomer } from "@/lib/customers";
import { dropOffer, offerFor, ownsCard, payWithCard, startCard } from "@/lib/cards";
import { parseRut } from "@/lib/sii";
import { getChatbotConfig } from "@/lib/chatbot";
import { chatForWebOrder } from "@/lib/chat-orders";
import { currentMemberId } from "@/lib/club";
import { cleanEmail } from "@/lib/email";
import { db } from "@/lib/pos";
import { saveOrderSource } from "@/lib/ads";

type Res = { ok: true; token: string; payUrl?: string; chatId?: string } | { ok: false; error: string; fee?: number; /** The saved card discount shown does not apply. */ noDiscount?: boolean };

// Simple protection against spam: at most 5 orders per 10 minutes from one address.
const recent = new Map<string, number[]>();

async function client() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const proto = /^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? "http" : "https";
  const ip = (h.get("x-forwarded-for") ?? h.get("x-real-ip") ?? "127.0.0.1").split(",")[0].trim();
  return { origin: `${proto}://${host}`, ip, userAgent: h.get("user-agent") ?? "" };
}

/** The payment message goes to the customer's chat. Never stops an order. */
async function joinChat(chatId: string | null | undefined, order: { id: string; token: string }) {
  try {
    const bot = await getChatbotConfig();
    return bot.web && bot.key ? await chatForWebOrder(chatId, order) : undefined;
  } catch (e) { console.error("joinChat", e); return undefined; }
}

export async function placeWebOrder(input: WebOrderInput & { website?: string; /** This browser's conversation with the chatbot. */ chatId?: string | null; /** Where the customer came from (ad-events.ts). */ from?: unknown; /** Payment "card": a saved card, or without it the RUT to save a new one. */ card?: { id?: string; rut?: string } }): Promise<Res> {
  try {
    if (input.website) return { ok: false, error: "No se pudo enviar el pedido." }; // hidden field only bots fill in
    const c = await client();
    const now = Date.now();
    const list = (recent.get(c.ip) ?? []).filter((t) => now - t < 10 * 60_000);
    if (list.length >= 5) return { ok: false, error: "Demasiados pedidos seguidos. Espera unos minutos o llámanos." };
    const email = cleanEmail(input.email) ?? (await currentCustomer())?.email ?? undefined;
    // Saved cards belong to a signed-in customer: never trust the card id alone
    const cardOwner = input.payment === "card" ? await currentCustomerId() : null, cardId = input.card?.id ? String(input.card.id) : null;
    if (input.payment === "card") {
      if (!cardOwner) return { ok: false, error: "Ingresa con Google para pagar con una tarjeta guardada." };
      if (cardId && !(await ownsCard(cardOwner, cardId))) return { ok: false, error: "Esa tarjeta ya no está guardada. Elige otra forma de pago." };
      if (!cardId && !parseRut(String(input.card?.rut ?? ""))) return { ok: false, error: "Escribe un RUT válido." };
      if (!email) return { ok: false, error: "Falta tu correo para pagar con tarjeta guardada." };
    }
    const order = await createWebOrder({ ...input, email }, cardOwner ? await offerFor(cardOwner, cardId ? null : input.card?.rut) : null);
    recent.set(c.ip, [...list, now]);
    await linkOrderToCustomer(order, input);
    await saveOrderSource(order.id, input.from);
    const memberId = await currentMemberId().catch(() => null);
    if (memberId) await db().query("UPDATE tabs SET club_member_id=? WHERE id=?", [memberId, order.id]);
    const chatId = await joinChat(input.chatId, order);
    if (input.payment === "local") return { ok: true, token: order.token, chatId };
    try {
      if (input.payment === "card") {
        await db().query("UPDATE tabs SET customer_id=? WHERE id=?", [cardOwner, order.id]);
        if (!cardId) return { ok: true, token: order.token, chatId, payUrl: await startCard({ ...order, email }, cardOwner!, String(input.card?.rut), { origin: c.origin, orderToken: order.token, ipAddress: c.ip, userAgent: c.userAgent, brand: BRAND.name }) };
        await payWithCard(order.id, cardOwner!, cardId);
        return { ok: true, token: order.token, chatId, payUrl: `${c.origin}/pedir/estado/${order.token}?pago=1` };
      }
      const payUrl = await startOnlinePayment(input.payment, { ...order, email },
        { origin: c.origin, orderToken: order.token, ipAddress: c.ip, userAgent: c.userAgent, brand: BRAND.name });
      return { ok: true, token: order.token, payUrl, chatId };
    } catch {
      // The order is saved; the status page offers to try the payment again.
      return { ok: true, token: order.token, chatId };
    }
  } catch (e) {
    if (e instanceof DiscountGone) return { ok: false, error: e.message, noDiscount: true };
    if (e instanceof FeeChanged) return { ok: false, error: e.message, fee: e.fee };
    return { ok: false, error: (e as Error).message || "No se pudo enviar el pedido." };
  }
}

/** Delivery price for the customer's address (Uber Direct quote). */
const quotes = new Map<string, number[]>();
export async function quoteWebDelivery(input: { address: string; comuna: string; phone?: string }):
  Promise<{ ok: true; fee: number; eta: number | null } | { ok: false; error: string }> {
  try {
    const cfg = await getWebStoreConfig();
    if (!cfg.courier || !cfg.delivery) return { ok: false, error: "El despacho a domicilio no está disponible ahora." };
    const c = await client();
    const now = Date.now();
    const list = (quotes.get(c.ip) ?? []).filter((t) => now - t < 10 * 60_000);
    if (list.length >= 20) return { ok: false, error: "Demasiadas consultas seguidas. Espera unos minutos." };
    quotes.set(c.ip, [...list, now]);
    const q = await quoteDelivery(await getDirectConfig(), { street: String(input.address ?? "").slice(0, 250), comuna: String(input.comuna ?? "").slice(0, 60), phone: input.phone });
    return { ok: true, fee: cfg.feeFromUber ? q.fee : cfg.deliveryFee, eta: q.etaMinutes };
  } catch (e) {
    return { ok: false, error: (e as Error).message || "No pudimos calcular el despacho." };
  }
}

/** "Pagar de nuevo" on the status page: a fresh online payment for the same order. */
export async function retryPayment(token: string, typedEmail?: string): Promise<{ ok: true; payUrl: string } | { ok: false; error: string }> {
  try {
    const o = await getWebOrder(token);
    if (!o) return { ok: false, error: "No encontramos el pedido." };
    if (o.payStatus === "approved") return { ok: false, error: "Este pedido ya está pagado." };
    if (o.status !== "open") return { ok: false, error: "Este pedido ya no está activo. Haz un pedido nuevo." };
    if (o.payUnsure) return { ok: false, error: "Estamos confirmando tu pago. Espera un momento." };
    const gateway = await payGateway(o.id);
    if (!gateway) return { ok: false, error: "El pago online no está disponible ahora. Llámanos, por favor." };
    const c = await client();
    const email = cleanEmail(typedEmail) ?? o.email ?? (await currentCustomer())?.email ?? null;
    await db().query("UPDATE tabs SET customer_email=?, customer_id=COALESCE(customer_id, ?) WHERE id=?", [email, await currentCustomerId(), o.id]);
    // The discount was for paying with a saved card
    if (o.discount) await dropOffer(o.id);
    const payUrl = await startOnlinePayment(gateway, { id: o.id, code: o.code, total: o.total + o.discount, name: o.name, phone: o.phone, email },
      { origin: c.origin, orderToken: token, ipAddress: c.ip, userAgent: c.userAgent, brand: BRAND.name });
    return { ok: true, payUrl };
  } catch (e) {
    return { ok: false, error: (e as Error).message || "No se pudo iniciar el pago." };
  }
}

/** "Cancelar pedido": only online orders that were never paid. Paid ones are already with the restaurant. */
export async function cancelUnpaidOrder(token: string): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const o = await getWebOrder(token);
    if (!o) return { ok: false, error: "No encontramos el pedido." };
    const r = await cancelUnpaid(o.id);
    if (r === "cancelled") return { ok: true };
    if (r === "approved") return { ok: false, error: "Tu pago sí se aprobó y el local ya tiene tu pedido. Para cancelarlo, llámanos." };
    if (r === "processing") return { ok: false, error: "Tu pago se está procesando. Espera un momento y mira cómo quedó." };
    return { ok: false, error: "Este pedido ya no se puede cancelar aquí. Llámanos." };
  } catch (e) {
    console.error("cancelUnpaidOrder", e);
    return { ok: false, error: "No pudimos revisar si el pago pasó. Intenta de nuevo en un momento." };
  }
}
