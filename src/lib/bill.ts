import { channelName } from "./channels";

/** A cuenta as plain data (dates as text), for the dashboard detail and the printed bill. */
export type BillData = {
  id: string; code: string; status: string; service: string; customer_name: string | null; channel: string | null;
  customer_phone: string | null; delivery_address: string | null; notes: string | null; guests: number;
  opened_at: string; closed_at: string | null; void_reason: string | null; tables: { name: string }[];
  boleta_folio?: number | null;
  items: { id: string; brand?: string | null; name: string; quantity: number; unit_price: number; comment: string | null; modifiers: { name: string; unit_price: number; quantity: number; group: string | null; sort: number | null }[] }[];
  payments: { id: string; method: string; amount: number; tip_amount: number }[];
  discounts: { id: string; name: string; amount: number }[];
  subtotal: number; discountTotal: number; paid: number; balance: number;
};

/** Delivery charges (Uber Direct or own delivery) are stored as items, but bills show them below the subtotal. */
export const isDeliveryFee = (name: string) => name === "Uber Delivery" || name === "Despacho";

/** Orders taken by our own staff that leave the restaurant: they type the Despacho themselves. Web and delivery-app orders bring their own. */
export const canSetFee = (t: { service: string; channel: string | null; justo_tab_id?: string | null }) =>
  !t.justo_tab_id && (t.channel ? ["telefono", "whatsapp", "otro"].includes(t.channel) : t.service === "paraLlevar");

export const lineTotal = (i: BillData["items"][number]) => i.quantity * (i.unit_price + i.modifiers.reduce((s, m) => s + m.unit_price * m.quantity, 0));

/** The lines and amounts of a bill, the same on screen and on paper. */
export function billSummary(bill: BillData) {
  // Mesa bills show the tip (the one paid, or the suggested 10% while nothing is paid); delivery and take-away don't
  const isMesa = bill.tables.length > 0;
  // Food first; delivery charges go below the subtotal (subtotal + delivery = total)
  const food = bill.items.filter((i) => !isDeliveryFee(i.name));
  const fees = bill.items.filter((i) => isDeliveryFee(i.name));
  // Dishes of both restaurants on one bill: listed under each restaurant's name, our own first
  const sections = [...new Set(food.map((i) => i.brand ?? null))].sort((a, b) => Number(!!a) - Number(!!b))
    .map((brand) => ({ brand, items: food.filter((i) => (i.brand ?? null) === brand) }));
  const foodSubtotal = food.reduce((s, i) => s + lineTotal(i), 0);
  const tipSuggested = isMesa && bill.status === "open" && bill.payments.length === 0;
  const tip = !isMesa ? 0 : tipSuggested ? Math.round(foodSubtotal * 0.1) : bill.payments.reduce((s, p) => s + p.tip_amount, 0);
  return { isMesa, fees, sections, foodSubtotal, tipSuggested, tip, grand: bill.subtotal - bill.discountTotal + tip };
}

export function billKind(b: Pick<BillData, "tables" | "service" | "channel">) {
  if (b.tables.length) return `Mesa ${b.tables.map((t) => t.name).join(", ")}`;
  if (b.channel || b.service === "delivery") return b.service === "delivery" || b.channel === "ubereats" || b.channel === "rappi" || b.channel === "pedidosya" ? `Delivery · ${channelName(b.channel)}` : `Para llevar · ${channelName(b.channel)}`;
  if (b.service === "paraLlevar") return "Para llevar";
  return "Mostrador";
}

/** TabDetail from the server → plain data for client components. */
export function toBill<T extends { opened_at: Date | string; closed_at: Date | string | null }>(t: T) {
  return { ...t, opened_at: new Date(t.opened_at).toISOString(), closed_at: t.closed_at ? new Date(t.closed_at).toISOString() : null };
}
