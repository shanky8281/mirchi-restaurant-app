import "server-only";
import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { db, q, getStoreId, getMenuRoles, getPosMenu } from "./pos";
import { getGetnetConfig, getnetReady } from "./getnet";
import { addOffer, CARD_PROVIDER, getCardConfig, getCardOffer, type CardOffer } from "./cards";
import { getWebpayConfig, webpayReady } from "./webpay";
import { getMercadoPagoConfig, mercadoPagoReady } from "./mercadopago";
import { getDirectConfig, directActive, quoteDelivery, parseCourierInfo } from "./uber-direct";
import { cleanEmail } from "./email";
import { getShopHours } from "./hours";
import { openState, type NextOpening } from "./hours-rules";
import type { Lang } from "./i18n";
import { SHOP_OFF } from "./shop-rules";
import { MOD_CONCAT_SQL, MOD_CONCAT_EN_SQL, MOD_JOIN_SQL, parseMods, modifiersText } from "./modifiers";

export const WEB_CHANNEL = "web";
/** Name of the delivery line on the bill when an Uber Direct courier takes the order. */
export const UBER_DELIVERY_ITEM = "Uber Delivery";

/** "mercadopago" = Mercado Pago Checkout Pro, "webpay" = Transbank Webpay Plus, "online" = Getnet Web Checkout (any order). "local" = pay at the counter (pickup orders only; no paying on delivery). */
/** "card" = a card saved with Getnet Click, or saving one now (customers signed in with Google). */
export type WebPayment = "mercadopago" | "webpay" | "online" | "card" | "local";
export const WEB_PAYMENTS: { key: WebPayment; label: string; hint: string }[] = [
  { key: "mercadopago", label: "Mercado Pago", hint: "Tarjeta de débito, crédito o prepago, o tu saldo de Mercado Pago" },
  { key: "webpay", label: "Webpay", hint: "Tarjeta de débito, crédito o prepago con Webpay (Transbank)" },
  { key: "online", label: "Getnet", hint: "Tarjeta de débito, crédito o prepago con Getnet" },
  { key: "local", label: "Pagar en el local al retirar", hint: "Solo si vienes a buscar tu pedido: pagas en la caja, con efectivo o tarjeta. No es pago al recibir delivery." },
];

export type WebStoreConfig = {
  /** Taking orders now: switched on and inside the opening hours. */ open: boolean;
  /** The on/off switch of Tienda web. */ switchOn: boolean;
  /** False while the whole shop is switched off with the ON/OFF button of the staff app (src/lib/shop.ts). */ shopOn: boolean;
  /** Closed only because of the hours: when it opens. */ opens: NextOpening | null;
  pickup: boolean; delivery: boolean;
  deliveryFee: number; minOrder: number;
  etaPickup: string; etaDelivery: string;
  message: string; address: string;
  /** online = any online gateway is ready (Mercado Pago, Webpay or Getnet). */
  online: boolean; mercadopago: boolean; getnet: boolean; webpay: boolean; /** Saved cards (Getnet Click), always next to one of the others. */ card: boolean; /** Discount for paying with one. */ cardOffer: CardOffer | null; payAtPickup: boolean;
  /** Delivery by an Uber Direct courier: the customer gives a comuna and the fee is quoted for their address. */
  courier: boolean; feeFromUber: boolean;
};

export const WEB_KEYS = ["web_open", "web_pickup", "web_delivery", "web_delivery_fee", "web_min_order", "web_eta_pickup", "web_eta_delivery",
  "web_message", "web_address", "web_pay_local"] as const;

export async function getWebStoreConfig(): Promise<WebStoreConfig> {
  const rows = await q<{ k: string; v: string }>("SELECT k, v FROM settings WHERE k IN (?)", [[...WEB_KEYS, SHOP_OFF]]);
  const v = Object.fromEntries(rows.map((r) => [r.k, r.v])) as Record<string, string | undefined>;
  const [hours, mercadopago, getnet, webpay, card, offer, direct] = await Promise.all([getShopHours(), getMercadoPagoConfig().then((c) => c.on && mercadoPagoReady(c)), getGetnetConfig().then((c) => c.on && getnetReady(c)), getWebpayConfig().then((c) => c.on && webpayReady(c)), getCardConfig().then((c) => c.on && getnetReady(c)), getCardOffer(), getDirectConfig()]);
  const online = mercadopago || getnet || webpay;
  const switchOn = v.web_open !== "0", shopOn = v[SHOP_OFF] !== "1", now = hours ? openState(hours) : { open: true, next: null };
  return {
    open: switchOn && shopOn && now.open, switchOn, shopOn, opens: switchOn && shopOn ? now.next : null,
    pickup: v.web_pickup !== "0",
    // Delivery orders must be paid online, so delivery needs Mercado Pago, Webpay or Getnet
    delivery: v.web_delivery !== "0" && online,
    deliveryFee: Number(v.web_delivery_fee ?? 0) || 0,
    minOrder: Number(v.web_min_order ?? 0) || 0,
    etaPickup: v.web_eta_pickup ?? "20-30 min",
    etaDelivery: v.web_eta_delivery ?? "40-60 min",
    message: v.web_message ?? "",
    address: v.web_address ?? "",
    online, mercadopago, getnet, webpay, card: card && online, cardOffer: card && online && offer.amount ? { amount: offer.amount, min: offer.min } : null,
    payAtPickup: v.web_pay_local !== "0",
    courier: directActive(direct),
    feeFromUber: directActive(direct) && direct.feeMode === "uber",
  };
}

export type WebOrderInput = {
  service: "pickup" | "delivery";
  name: string; phone: string; /** For the payment page. */ email?: string; address?: string; comuna?: string; addressNote?: string; note?: string;
  payment: WebPayment;
  /** Delivery fee the customer saw (Uber Direct quote): never charge more than that without telling them. */
  shownFee?: number;
  /** Saved card discount the customer saw: never charge more than that without telling them. */
  shownDiscount?: number;
  /** Total the customer confirmed (chatbot): never charge more than that without telling them. */
  shownTotal?: number;
  items: { productId: string; quantity: number; comment?: string; modifiers: { optionId: string; quantity: number }[] }[];
};

/** The Uber delivery price went up since the customer saw it: show the new one and let them confirm. */
export class FeeChanged extends Error {
  constructor(public fee: number) { super(`El costo de despacho ahora es ${pesos(fee)}. Revisa el total y confirma.`); }
}

/** The customer saw a saved card discount they cannot have (for example, their RUT already used it). */
export class DiscountGone extends Error {
  constructor(total: number) { super(`Ese descuento ya se usó. El total de tu pedido es ${pesos(total)}. Revísalo y confirma.`); }
}

/** A price in the menu went up since the customer saw the total. */
export class TotalChanged extends Error {
  constructor(public total: number) { super(`El total de tu pedido ahora es ${pesos(total)}. Revísalo y confirma.`); }
}

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const newCode = () => "W" + Array.from({ length: 3 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join("");
const pesos = (n: number) => `$${Math.round(n).toLocaleString("es-CL")}`;

/** Checks the order against the current Delivery menu: prices come from the server, never from the browser or the chatbot. */
export async function checkWebOrder(input: WebOrderInput) {
  const cfg = await getWebStoreConfig();
  if (!cfg.open) throw new Error(cfg.switchOn && cfg.shopOn ? "Ahora estamos cerrados. Revisa nuestro horario en la tienda." : "En este momento no estamos recibiendo pedidos por la web.");
  if (input.service === "pickup" && !cfg.pickup) throw new Error("El retiro en local no está disponible ahora.");
  if (input.service === "delivery" && !cfg.delivery) throw new Error("El despacho a domicilio no está disponible ahora.");
  const name = input.name?.trim().slice(0, 120), phone = input.phone?.trim().slice(0, 40);
  if (!name) throw new Error("Escribe tu nombre.");
  if (!phone || phone.replace(/\D/g, "").length < 8) throw new Error("Escribe un teléfono válido.");
  const street = input.service === "delivery" ? input.address?.trim().slice(0, 250) : null;
  if (input.service === "delivery" && !street) throw new Error("Escribe la dirección de despacho.");
  const comuna = cfg.courier && input.service === "delivery" ? input.comuna?.trim().slice(0, 60) : null;
  if (cfg.courier && input.service === "delivery" && !comuna) throw new Error("Escribe la comuna.");
  const address = street && comuna ? `${street}, ${comuna}` : street;
  if (input.payment !== "online" && input.payment !== "webpay" && input.payment !== "mercadopago" && input.payment !== "card" && input.payment !== "local") throw new Error("Elige cómo pagar.");
  if ((input.payment === "online" && !cfg.getnet) || (input.payment === "webpay" && !cfg.webpay) || (input.payment === "mercadopago" && !cfg.mercadopago) || (input.payment === "card" && !cfg.card)) throw new Error("Ese medio de pago no está disponible ahora. Elige otro.");
  if (input.payment === "local" && (input.service !== "pickup" || !cfg.payAtPickup)) throw new Error("Este pedido se paga online.");
  const paysOnline = input.payment !== "local";
  if (!input.items?.length || input.items.length > 60) throw new Error("Tu pedido está vacío.");

  const storeId = await getStoreId();
  const { delivery: menuId } = await getMenuRoles();
  if (!storeId || !menuId) throw new Error("La tienda no está configurada.");
  const menu = await getPosMenu(menuId, "delivery");

  type Line = {
    productId: string; name: string; price: number; qty: number; comment: string | null;
    mods: { optionId: string; name: string; price: number; qty: number; group: string; sort: number }[];
  };
  const lines: Line[] = [];
  for (const it of input.items) {
    const p = menu.products.find((x) => x.id === it.productId);
    if (!p) throw new Error("Un producto de tu carro ya no está disponible. Revisa tu pedido.");
    const qty = Math.min(50, Math.max(1, Math.floor(it.quantity || 1)));
    const chosen = it.modifiers ?? [];
    const known = new Set(p.groups.flatMap((gid) => menu.groups[gid].options.map((o) => o.id)));
    if (chosen.some((m) => !known.has(m.optionId))) throw new Error(`Una opción de ${p.name} ya no está disponible.`);
    const mods: Line["mods"] = [];
    p.groups.forEach((gid, sort) => {
      const g = menu.groups[gid];
      let count = 0;
      for (const m of chosen) {
        const o = g.options.find((x) => x.id === m.optionId);
        if (!o) continue;
        const mq = Math.min(o.max_qty || 1, Math.max(1, Math.floor(m.quantity || 1)));
        count += mq;
        mods.push({ optionId: o.id, name: o.name, price: o.price, qty: mq, group: g.name, sort });
      }
      const possible = g.options.reduce((s, o) => s + (o.max_qty || 1), 0);
      if (g.options.length && count < Math.min(g.min_select, possible)) throw new Error(`Falta elegir “${g.name}” en ${p.name}.`);
      if (g.max_select && count > g.max_select) throw new Error(`Elegiste demasiadas opciones en “${g.name}” (${p.name}).`);
    });
    lines.push({ productId: p.id, name: p.name, price: p.price, qty, comment: it.comment?.trim().slice(0, 200) || null, mods });
  }
  const subtotal = lines.reduce((s, l) => s + l.qty * (l.price + l.mods.reduce((t, m) => t + m.price * m.qty, 0)), 0);
  if (subtotal < cfg.minOrder) throw new Error(`El pedido mínimo es de ${pesos(cfg.minOrder)}.`);
  let fee = input.service === "delivery" ? cfg.deliveryFee : 0;
  let quote: { id: string; fee: number; raw: number; eta: number | null } | null = null;
  if (input.service === "delivery" && cfg.courier) {
    // Ask Uber again now (prices change): also checks that Uber delivers to this address
    const qd = await quoteDelivery(await getDirectConfig(), { street: street!, comuna: comuna!, phone });
    quote = { id: qd.id, fee: qd.fee, raw: qd.rawFee, eta: qd.etaMinutes };
    if (cfg.feeFromUber) {
      fee = qd.fee;
      if (input.shownFee == null || fee > input.shownFee) throw new FeeChanged(fee);
    }
  }
  const total = subtotal + fee;
  if (input.shownTotal != null && total > input.shownTotal) throw new TotalChanged(total);
  return { storeId, menuId, lines, subtotal, fee, total, quote, name, phone, street, comuna, address, paysOnline };
}

/** Checks the order and saves it. */
export async function createWebOrder(input: WebOrderInput, /** Saved card discount this customer can have. */ offer: CardOffer | null = null): Promise<{ token: string; id: string; code: string; total: number; name: string; phone: string }> {
  const { storeId, menuId, lines, subtotal, fee, total: full, quote, name, phone, street, comuna, address, paysOnline } = await checkWebOrder(input);
  const discount = offer && subtotal >= offer.min ? Math.min(offer.amount, subtotal) : 0, total = full - discount;
  if ((input.shownDiscount ?? 0) > discount) throw new DiscountGone(total);
  const notes = [
    input.payment === "mercadopago" ? "Pago: online (Mercado Pago)" : input.payment === "webpay" ? "Pago: online (Webpay)" : input.payment === "online" ? "Pago: online (Getnet)" : input.payment === "card" ? "Pago: online (Getnet, tarjeta guardada)" : "Pago: al retirar en el local",
    input.addressNote?.trim() ? `Depto/indicaciones: ${input.addressNote.trim().slice(0, 200)}` : null,
    input.note?.trim() ? `Nota: ${input.note.trim().slice(0, 300)}` : null,
  ].filter(Boolean).join("\n");

  const id = randomUUID(), token = randomBytes(12).toString("base64url"), code = newCode();
  // Paid online: the order stays hidden from the restaurant until the gateway approves the payment.
  const state = paysOnline ? null : "pending";
  await db().query(`INSERT INTO tabs (id, store_id, code, type, origin, service, channel, channel_order_id, channel_state, customer_name, customer_phone, customer_email,
      delivery_address, notes, menu_id, channel_total, channel_data, pay_status, state_changed_at)
    VALUES (?,?,?,'virtual','web',?,?,?,?,?,?,?,?,?,?,?,?,?,NOW())`,
    [id, storeId, code, input.service === "delivery" ? "delivery" : "paraLlevar", WEB_CHANNEL, token, state, name, phone, cleanEmail(input.email), address, notes, menuId, total,
      JSON.stringify({ payment: input.payment, ...(quote ? { quote, street, comuna, addressNote: input.addressNote?.trim().slice(0, 200) || undefined } : {}) }),
      // "failed" until the gateway opens a payment for it (then "pending"), so a failed start shows "Intentar de nuevo"
      paysOnline ? "failed" : null]);
  for (const l of lines) {
    const itemId = randomUUID();
    await db().query("INSERT INTO tab_items (id, tab_id, product_id, name, unit_price, quantity, comment) VALUES (?,?,?,?,?,?,?)",
      [itemId, id, l.productId, l.name, l.price, l.qty, l.comment]);
    for (const m of l.mods) {
      await db().query("INSERT INTO tab_item_modifiers (id, tab_item_id, option_id, name, unit_price, quantity, group_name, group_sort) VALUES (?,?,?,?,?,?,?,?)",
        [randomUUID(), itemId, m.optionId, m.name, m.price, m.qty, m.group, m.sort]);
    }
  }
  if (fee > 0) {
    await db().query("INSERT INTO tab_items (id, tab_id, product_id, name, unit_price, quantity, sent_to_kitchen_at, kitchen_status) VALUES (?,?,NULL,?,?,1,NOW(),'served')", [randomUUID(), id, quote ? UBER_DELIVERY_ITEM : "Despacho", fee]);
  }
  if (discount) await addOffer(id, discount);
  return { token, id, code, total, name, phone };
}

export type WebOrderStatus = {
  /** Saved card discount, already taken off the total. */ discount: number;
  /** A saved card was charged and Getnet has not answered: do not offer to pay again. */ payUnsure: boolean;
  code: string; state: string; status: string; service: string; name: string | null; phone: string | null; email: string | null; address: string | null; notes: string | null;
  openedAt: Date; total: number; reason: string | null; payStatus: string | null; payUrl: string | null; payProvider: string | null; id: string;
  /** Minutes to the door that Uber estimated when the order was made. */ etaMinutes: number | null;
  courierStatus: string | null; courierUrl: string | null; courierName: string | null; courierError: string | null;
  map: { at: [number, number] | null; from: [number, number] | null; to: [number, number] | null; eta: string | null } | null;
  items: { name: string; quantity: number; unit_price: number; total: number; mods: string | null; comment: string | null }[];
};

const quotedEta = (data: string | null): number | null => {
  try { return Number(JSON.parse(data ?? "{}").quote?.eta) || null; } catch { return null; }
};

/** lang "en": the dishes' English names, for the customer's page. */
export async function getWebOrder(token: string, lang: Lang = "es"): Promise<WebOrderStatus | null> {
  if (!/^[A-Za-z0-9_-]{10,40}$/.test(token)) return null;
  const [t] = await q<{
    id: string; code: string; channel_state: string; status: string; service: string; customer_name: string | null; customer_phone: string | null; customer_email: string | null; channel_data: string | null; pay_provider: string | null;
    delivery_address: string | null; notes: string | null; opened_at: Date; channel_total: number | null; void_reason: string | null;
    pay_status: string | null; pay_token: string | null; pay_url: string | null; courier_status: string | null; courier_url: string | null; courier_info: string | null; courier_error: string | null;
  }>(`SELECT id, code, channel_state, status, service, customer_name, customer_phone, customer_email, channel_data, delivery_address, notes, opened_at, channel_total, void_reason, pay_status, pay_provider, pay_token, pay_url,
        courier_status, courier_url, courier_info, courier_error
      FROM tabs WHERE channel=? AND channel_order_id=?`, [WEB_CHANNEL, token]);
  if (!t) return null;
  const items = await q<{ name: string; quantity: number; unit_price: number; total: number; mods: string | null; comment: string | null }>(`
    SELECT ${lang === "en" ? "COALESCE((SELECT NULLIF(p.name_en, '') FROM products p WHERE p.id=i.product_id), i.name) AS name" : "i.name"}, i.quantity, i.unit_price, i.comment,
      i.quantity * (i.unit_price + COALESCE((SELECT SUM(m.unit_price*m.quantity) FROM tab_item_modifiers m WHERE m.tab_item_id=i.id),0)) AS total,
      (SELECT ${lang === "en" ? MOD_CONCAT_EN_SQL : MOD_CONCAT_SQL} FROM tab_item_modifiers m ${MOD_JOIN_SQL} WHERE m.tab_item_id=i.id) AS mods
    FROM tab_items i WHERE i.tab_id=? AND i.voided_at IS NULL ORDER BY i.product_id IS NULL, i.created_at`, [t.id]);
  const [{ off }] = await q<{ off: number }>("SELECT COALESCE(SUM(amount),0) AS off FROM tab_discounts WHERE tab_id=? AND voided_at IS NULL", [t.id]);
  return {
    discount: Number(off),
    code: t.code, state: t.channel_state, status: t.status, service: t.service, name: t.customer_name, phone: t.customer_phone, email: t.customer_email, address: t.delivery_address, notes: t.notes,
    openedAt: t.opened_at, total: Number(t.channel_total ?? 0), reason: t.void_reason,
    payUnsure: t.pay_provider === CARD_PROVIDER && t.pay_status === "pending" && !!t.pay_token,
    payStatus: t.pay_status, payUrl: t.pay_url, payProvider: t.pay_provider, id: t.id, etaMinutes: quotedEta(t.channel_data),
    courierStatus: t.courier_status, courierUrl: t.courier_url, courierError: t.courier_error,
    courierName: parseCourierInfo(t.courier_info).name ?? null,
    map: t.courier_info ? (({ at, from, to, eta }) => ({ at: at ?? null, from: from ?? null, to: to ?? null, eta: eta ?? null }))(parseCourierInfo(t.courier_info)) : null,
    items: items.map((i) => ({ ...i, total: Number(i.total), mods: i.mods ? modifiersText(parseMods(i.mods)) : null })),
  };
}

/**
 * Dishes for the store's top sections: "Más vendidos" (most units sold in the last 60 days, any channel) and
 * "Recomendados" (dishes with a photo that are not best sellers, a different mix each day).
 */
export async function getStoreHighlights(products: { id: string; image_url: string | null }[]): Promise<{ best: string[]; picks: string[] }> {
  const productIds = products.map((p) => p.id);
  if (!productIds.length) return { best: [], picks: [] };
  const rows = await q<{ product_id: string; n: number }>(`
    SELECT i.product_id, SUM(i.quantity) AS n FROM tab_items i JOIN tabs t ON t.id=i.tab_id
    WHERE i.product_id IS NOT NULL AND i.voided_at IS NULL AND t.status<>'voided' AND i.created_at >= NOW() - INTERVAL 60 DAY
    GROUP BY i.product_id ORDER BY n DESC LIMIT 40`).catch(() => []);
  const available = new Set(productIds);
  const best = rows.map((r) => r.product_id).filter((id) => available.has(id)).slice(0, 10);
  const day = Math.floor(Date.now() / 86_400_000);
  const score = (id: string) => [...id].reduce((h, ch) => (h * 31 + ch.charCodeAt(0) + day) % 100_003, day);
  const withPhoto = products.filter((p) => p.image_url).map((p) => p.id);
  const picks = withPhoto.filter((id) => !best.includes(id)).sort((a, b) => score(a) - score(b)).slice(0, 10);
  return { best, picks };
}
