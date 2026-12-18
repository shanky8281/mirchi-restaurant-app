"use server";

import { headers } from "next/headers";
import { createWebOrder, getWebOrder, getWebStoreConfig, FeeChanged, type WebOrderInput } from "@/lib/webstore";
import { getDirectConfig, quoteDelivery } from "@/lib/uber-direct";
import { startOnlinePayment, orderGateway } from "@/lib/payments";
import { BRAND } from "@/lib/brand";
import { db } from "@/lib/pos";
import { currentCustomerId, rememberOrder } from "@/lib/customers";

type Res = { ok: true; token: string; payUrl?: string } | { ok: false; error: string; fee?: number };

// Simple protection against spam: at most 5 orders per 10 minutes from one address.
const recent = new Map<string, number[]>();

async function client() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const proto = /^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? "http" : "https";
  const ip = (h.get("x-forwarded-for") ?? h.get("x-real-ip") ?? "127.0.0.1").split(",")[0].trim();
  return { origin: `${proto}://${host}`, ip, userAgent: h.get("user-agent") ?? "" };
}

export async function placeWebOrder(input: WebOrderInput & { website?: string }): Promise<Res> {
  try {
    if (input.website) return { ok: false, error: "No se pudo enviar el pedido." }; // hidden field only bots fill in
    const c = await client();
    const now = Date.now();
    const list = (recent.get(c.ip) ?? []).filter((t) => now - t < 10 * 60_000);
    if (list.length >= 5) return { ok: false, error: "Demasiados pedidos seguidos. Espera unos minutos o llámanos." };
    const order = await createWebOrder(input);
    recent.set(c.ip, [...list, now]);
    await linkCustomer(order, input);
    if (input.payment === "local") return { ok: true, token: order.token };
    try {
      const payUrl = await startOnlinePayment(input.payment, order,
        { origin: c.origin, orderToken: order.token, ipAddress: c.ip, userAgent: c.userAgent, brand: BRAND.name });
      return { ok: true, token: order.token, payUrl };
    } catch {
      // The order is saved; the status page offers to try the payment again.
      return { ok: true, token: order.token };
    }
  } catch (e) {
    if (e instanceof FeeChanged) return { ok: false, error: e.message, fee: e.fee };
    return { ok: false, error: (e as Error).message || "No se pudo enviar el pedido." };
  }
}

/** Signed in with Google: the order belongs to the customer, and their phone and address are kept for next time. */
async function linkCustomer(order: { id: string; total: number }, input: WebOrderInput) {
  try {
    const customerId = await currentCustomerId();
    if (!customerId) return;
    await db().query("UPDATE tabs SET customer_id=? WHERE id=?", [customerId, order.id]);
    await rememberOrder(customerId, {
      name: input.name, phone: input.phone, total: order.total,
      ...(input.service === "delivery" ? { street: input.address, extra: input.addressNote, locality: input.comuna } : {}),
    });
  } catch (e) {
    console.error("linkCustomer", e); // the order itself is already saved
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

/** "Pagar de nuevo" on the status page: a fresh Getnet / Webpay payment for the same order. */
export async function retryPayment(token: string): Promise<{ ok: true; payUrl: string } | { ok: false; error: string }> {
  try {
    const o = await getWebOrder(token);
    if (!o) return { ok: false, error: "No encontramos el pedido." };
    if (o.payStatus === "approved") return { ok: false, error: "Este pedido ya está pagado." };
    if (o.status !== "open") return { ok: false, error: "Este pedido ya no está activo. Haz un pedido nuevo." };
    const c = await client();
    const payUrl = await startOnlinePayment(await orderGateway(o.id), { id: o.id, code: o.code, total: o.total, name: o.name, phone: o.phone },
      { origin: c.origin, orderToken: token, ipAddress: c.ip, userAgent: c.userAgent, brand: BRAND.name });
    return { ok: true, payUrl };
  } catch (e) {
    return { ok: false, error: (e as Error).message || "No se pudo iniciar el pago." };
  }
}
