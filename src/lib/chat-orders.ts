import "server-only";
import { BRAND } from "./brand";
import { isDeliveryFee } from "./bill";
import { clp } from "./money";
import { db, q } from "./pos";
import { addMessage, addOrder, createWebSession, getSession, lastMessages, type BillCard } from "./chat-store";
import { getWebOrder, getWebStoreConfig } from "./webstore";

/** Web orders inside the customer's chat: which conversation an order belongs to, and the "payment received" message with the bill. */

export async function linkOrderToChat(sessionId: string, order: { id: string; token: string }) {
  const s = await getSession(sessionId);
  if (!s) return;
  await db().query("UPDATE tabs SET chat_session_id=? WHERE id=?", [s.id, order.id]);
  if (!s.orders.includes(order.token)) await addOrder(s.id, s.orders, order.token);
}

/** An order from the cart: joins this browser's conversation, or starts one so the customer gets the payment message there. */
export async function chatForWebOrder(chatId: string | null | undefined, order: { id: string; token: string }): Promise<string> {
  const known = chatId ? await getSession(String(chatId)) : null;
  const s = known?.channel === "web" ? known : await createWebSession();
  await linkOrderToChat(s.id, order);
  return s.id;
}

/** The payment went through: thanks the customer in their chat, with the bill and the approximate time. */
export async function announcePayment(tabId: string) {
  const [t] = await q<{ chat_session_id: string | null; channel_order_id: string | null }>("SELECT chat_session_id, channel_order_id FROM tabs WHERE id=?", [tabId]);
  if (!t?.chat_session_id || !t.channel_order_id) return;
  const [s, o, cfg] = await Promise.all([getSession(t.chat_session_id), getWebOrder(t.channel_order_id), getWebStoreConfig()]);
  if (!s || !o) return;
  const lang = (await lastMessages(s.id)).findLast((m) => m.card)?.card?.lang ?? "es";
  const en = lang === "en", delivery = o.service === "delivery", first = o.name?.trim().split(/\s+/)[0];
  const eta = delivery ? (o.etaMinutes ? `${o.etaMinutes} min` : cfg.etaDelivery) : cfg.etaPickup;
  const place = !delivery && cfg.address ? (en ? ` at ${cfg.address}` : ` en ${cfg.address}`) : "";
  const text = en
    ? `We received your payment of ${clp(o.total)}. Thank you for your order${first ? `, ${first}` : ""}! ${delivery ? `Estimated delivery time: ${eta}.` : `It should be ready for pickup${place} in about ${eta}.`} Here is your bill.`
    : `¡Recibimos tu pago de ${clp(o.total)}! Gracias por tu pedido${first ? `, ${first}` : ""}. ${delivery ? `Tiempo aproximado de entrega: ${eta}.` : `Estará listo para retirar${place} en ${eta} aproximadamente.`} Aquí tienes tu cuenta.`;
  const food = o.items.filter((i) => !isDeliveryFee(i.name));
  const card: BillCard = {
    type: "bill", lang, token: t.channel_order_id, code: o.code, brand: BRAND.name, at: new Date().toISOString(),
    lines: food.map((i) => ({ qty: i.quantity, name: i.name, detail: [i.mods, i.comment ? `“${i.comment}”` : ""].filter(Boolean).join(", "), total: i.total })),
    service: delivery ? "delivery" : "pickup", address: o.address, name: o.name ?? "", phone: o.phone ?? "",
    payment: o.payProvider === "mercadopago" ? "Mercado Pago" : o.payProvider === "webpay" ? "Webpay" : "Getnet",
    fee: o.items.filter((i) => isDeliveryFee(i.name)).reduce((n, i) => n + i.total, 0), total: o.total,
  };
  await addMessage(s.id, "bot", text, { card });
  if (s.channel === "whatsapp") await (await import("./chat-whatsapp")).sendReply(s.externalId!, { text, card });
}
