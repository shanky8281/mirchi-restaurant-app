import "server-only";
import { db, q } from "./pos";
import { CARD_PROVIDER, getCardConfig, syncCard } from "./cards";
import { getWebStoreConfig } from "./webstore";
import { startPayment as startGetnet, syncPayment as syncGetnet, syncWaitingGetnet, getnetReady } from "./getnet";
import { startWebpay, syncWebpay, getWebpayConfig, webpayReady } from "./webpay";
import { startMercadoPago, syncMercadoPago, closeMercadoPago, getMercadoPagoConfig, mercadoPagoReady } from "./mercadopago";

/** Online payment gateways of the web store. "online" is Getnet (its original key, kept for old orders). Saved cards are in cards.ts. */
export type OnlineGateway = "online" | "webpay" | "mercadopago";

/** Starts the payment of a web order with the gateway the customer chose. Returns where to send the customer. */
export async function startOnlinePayment(gateway: OnlineGateway,
  tab: { id: string; code: string; total: number; name: string | null; phone: string | null; email?: string | null },
  opts: { origin: string; orderToken: string; ipAddress: string; userAgent: string; brand: string }) {
  if (gateway === "webpay") return startWebpay(tab, opts);
  if (gateway === "mercadopago") return startMercadoPago(tab, opts);
  return startGetnet(tab, { returnUrl: `${opts.origin}/pedir/estado/${opts.orderToken}?pago=1`, ipAddress: opts.ipAddress, userAgent: opts.userAgent, brand: opts.brand });
}

/** Which gateway an order uses: what it last opened, otherwise what the customer chose at checkout. */
export async function orderGateway(tabId: string): Promise<OnlineGateway | "card"> {
  const [t] = await q<{ pay_provider: string | null; channel_data: string | null }>("SELECT pay_provider, channel_data FROM tabs WHERE id=?", [tabId]);
  const known = (v: unknown): OnlineGateway => (v === "webpay" || v === "mercadopago" ? v : "online");
  if (t?.pay_provider) return t.pay_provider === CARD_PROVIDER ? "card" : known(t.pay_provider);
  try { return known(JSON.parse(t?.channel_data ?? "{}").payment); } catch { return "online"; }
}

/** Gateway for paying an order now: its own one, or another if that was switched off since, or if a saved card did not work. */
export async function payGateway(tabId: string): Promise<OnlineGateway | null> {
  const [own, cfg] = await Promise.all([orderGateway(tabId), getWebStoreConfig()]);
  const on = (["mercadopago", "webpay", "online"] as const).filter((g) => (g === "online" ? cfg.getnet : cfg[g]));
  return own !== "card" && on.includes(own) ? own : on[0] ?? null;
}

/** Asks the order's gateway how the payment went. */
export async function syncOrderPayment(tabId: string) {
  const gateway = await orderGateway(tabId);
  return gateway === "card" ? syncCard(tabId) : gateway === "webpay" ? syncWebpay(tabId) : gateway === "mercadopago" ? syncMercadoPago(tabId) : syncGetnet(tabId);
}

/** A saved card whose charge was already sent wins over a cancellation. Before that nothing was charged, and a cancelled order never is. */
async function chargeUnderWay(tabId: string) {
  const [t] = await q<{ pay_token: string | null; pay_status: string | null }>("SELECT pay_token, pay_status FROM tabs WHERE id=?", [tabId]);
  return t?.pay_token && t.pay_status === "pending" ? syncCard(tabId) : null;
}

/** Reason saved when the customer cancels an order they had not paid. */
export const CANCELED_BY_CUSTOMER = "Cancelado por el cliente";

/**
 * The customer cancels an online order that was never paid (so the restaurant never got it). Asks the gateway first: a
 * payment that did go through, or is under way, wins. If one still arrives later, markWebPaid opens the order again.
 */
export async function cancelUnpaid(tabId: string): Promise<"cancelled" | "approved" | "processing" | "gone"> {
  const [t] = await q<{ pay_provider: string | null }>("SELECT pay_provider FROM tabs WHERE id=? AND pay_status IS NOT NULL", [tabId]);
  if (!t) return "gone";
  // No provider: the payment page was never opened, so there is nothing to ask
  const s = !t.pay_provider ? null : t.pay_provider === CARD_PROVIDER ? await chargeUnderWay(tabId) : t.pay_provider === "mercadopago" ? await closeMercadoPago(tabId) : await syncOrderPayment(tabId);
  if (s === "approved" || s === "processing") return s;
  const [r] = await db().query(`UPDATE tabs SET pay_status='expired', status='voided', void_reason=?, state_changed_at=NOW()
    WHERE id=? AND channel='web' AND status='open' AND channel_state IS NULL AND pay_status IN ('pending','rejected','failed')`, [CANCELED_BY_CUSTOMER, tabId]) as unknown as [{ affectedRows: number }];
  return r.affectedRows ? "cancelled" : "gone";
}

/** Orders still waiting for a payment (customer closed the page…): check each at most once a minute, then close abandoned ones. */
const lastCheck = new Map<string, number>();
export async function syncWaitingPayments() {
  await syncWaitingGetnet().catch(() => null);
  for (const [provider, isReady, sync] of [
    ["webpay", webpayReady(await getWebpayConfig()), syncWebpay],
    ["mercadopago", mercadoPagoReady(await getMercadoPagoConfig()), syncMercadoPago],
    [CARD_PROVIDER, getnetReady(await getCardConfig()), syncCard],
  ] as const) {
    if (!isReady) continue;
    const waiting = await q<{ id: string }>("SELECT id FROM tabs WHERE (pay_status='pending' OR (pay_status='expired' AND state_changed_at >= NOW() - INTERVAL 35 MINUTE)) AND pay_provider=? AND opened_at >= NOW() - INTERVAL 2 HOUR LIMIT 10", [provider]);
    for (const w of waiting) {
      if (Date.now() - (lastCheck.get(w.id) ?? 0) < 60_000) continue;
      lastCheck.set(w.id, Date.now());
      await sync(w.id).catch(() => null);
    }
  }
  // Abandoned payments: the order never reached the kitchen, so it is just closed.
  await db().query(`UPDATE tabs SET pay_status='expired', status='voided', void_reason='Pago web no completado'
    WHERE pay_status IN ('pending','rejected','failed') AND channel_state IS NULL AND opened_at < NOW() - INTERVAL 2 HOUR`);
}
