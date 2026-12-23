import "server-only";
import { currentMemberId } from "./club";
import { currentCustomerId } from "./customers";
import { isDeliveryFee } from "./bill";
import type { Lang } from "./i18n";
import { q } from "./pos";
import { WEB_CHANNEL } from "./webstore";

/** A line that can go back into the cart as it was. */
export type OrderLine = { productId: string | null; name: string; quantity: number; comment: string | null; modifiers: { optionId: string; quantity: number }[] };
export type MyOrder = {
  /** Opens the order's page (web orders only). */ token: string | null;
  id: string; code: string; at: string; total: number; label: string; tone: "wait" | "go" | "done" | "bad"; active: boolean; /** Online order not paid yet: it can be cancelled. */ unpaid: boolean; picas: number | null; lines: OrderLine[];
};

const HOUR = 3600_000;

/**
 * The orders of whoever is looking: the ones placed from this browser (it keeps their secret links), and those of the
 * signed-in club member or Google customer.
 */
export async function myOrders(tokens: string[], lang: Lang = "es"): Promise<MyOrder[]> {
  const safe = tokens.filter((t) => typeof t === "string" && /^[A-Za-z0-9_-]{10,40}$/.test(t)).slice(0, 40);
  const [member, customer] = await Promise.all([currentMemberId(), currentCustomerId()]);
  const or: string[] = [], params: unknown[] = [];
  if (safe.length) { or.push("(t.channel=? AND t.channel_order_id IN (?))"); params.push(WEB_CHANNEL, safe); }
  if (member) { or.push("t.club_member_id=?"); params.push(member); }
  if (customer) { or.push("t.customer_id=?"); params.push(customer); }
  if (!or.length) return [];
  const tabs = await q<{
    id: string; code: string; channel: string | null; channel_order_id: string | null; channel_state: string | null; status: string; service: string; pay_status: string | null;
    courier_status: string | null; opened_at: Date; changed: Date; club_points: number | null; total: number;
  }>(`SELECT t.id, t.code, t.channel, t.channel_order_id, t.channel_state, t.status, t.service, t.pay_status, t.courier_status, t.opened_at, COALESCE(t.state_changed_at, t.opened_at) AS changed, t.club_points,
      (SELECT COALESCE(SUM(i.quantity*(i.unit_price+COALESCE((SELECT SUM(m.unit_price*m.quantity) FROM tab_item_modifiers m WHERE m.tab_item_id=i.id),0))),0) FROM tab_items i WHERE i.tab_id=t.id AND i.voided_at IS NULL)
      - (SELECT COALESCE(SUM(d.amount),0) FROM tab_discounts d WHERE d.tab_id=t.id AND d.voided_at IS NULL) AS total
    FROM tabs t WHERE (${or.join(" OR ")}) AND (t.channel IS NOT NULL OR t.status='closed') ORDER BY t.opened_at DESC LIMIT 60`, params);
  if (!tabs.length) return [];
  const ids = tabs.map((t) => t.id);
  const [items, mods] = await Promise.all([
    q<{ id: string; tab_id: string; product_id: string | null; name: string; quantity: number; comment: string | null }>(
      `SELECT i.id, i.tab_id, i.product_id, ${lang === "en" ? "COALESCE((SELECT NULLIF(p.name_en, '') FROM products p WHERE p.id=i.product_id), i.name) AS name" : "i.name"}, i.quantity, i.comment FROM tab_items i WHERE i.tab_id IN (?) AND i.voided_at IS NULL ORDER BY i.created_at, i.id`, [ids]),
    q<{ tab_item_id: string; option_id: string; quantity: number }>(
      "SELECT m.tab_item_id, m.option_id, m.quantity FROM tab_item_modifiers m JOIN tab_items i ON i.id=m.tab_item_id WHERE i.tab_id IN (?) AND m.option_id IS NOT NULL", [ids]),
  ]);
  const now = Date.now();
  return tabs.flatMap((t): MyOrder[] => {
    const pickup = t.service !== "delivery", web = t.channel === WEB_CHANNEL, age = now - new Date(t.opened_at).getTime();
    const unpaid = t.pay_status != null && t.pay_status !== "approved" && t.pay_status !== "refunded";
    if (unpaid && (t.status !== "open" || age > 3 * HOUR)) return []; // started and never paid
    const s: Pick<MyOrder, "label" | "tone" | "active"> =
      t.status === "voided" || t.channel_state === "rejected" || t.channel_state === "cancelled" ? { label: "Cancelado", tone: "bad", active: false }
      : unpaid ? { label: t.pay_status === "pending" ? "Esperando el pago" : "Falta pagar", tone: "wait", active: true }
      : t.channel_state === "pending" ? { label: "Recibido", tone: "wait", active: true }
      : t.channel_state === "accepted" ? { label: "En preparación", tone: "go", active: true }
      : t.channel_state === "ready" ? { label: pickup ? "Listo para retirar" : "Por salir", tone: "go", active: true }
      : t.channel_state === "picked_up" && !pickup && t.courier_status !== "delivered" && now - new Date(t.changed).getTime() < 2 * HOUR ? { label: "En camino", tone: "go", active: true }
      : { label: !t.channel ? "En el local" : pickup ? "Retirado" : "Entregado", tone: "done", active: false };
    return [{
      ...s, unpaid: web && unpaid, id: t.id, code: t.code, token: web ? t.channel_order_id : null, at: new Date(t.opened_at).toISOString(), total: Number(t.total), picas: t.club_points == null ? null : Number(t.club_points),
      lines: items.filter((i) => i.tab_id === t.id && !isDeliveryFee(i.name)).map((i) => ({
        productId: i.product_id, name: i.name, quantity: i.quantity, comment: i.comment,
        modifiers: mods.filter((m) => m.tab_item_id === i.id).map((m) => ({ optionId: m.option_id, quantity: m.quantity })),
      })),
    }];
  });
}
