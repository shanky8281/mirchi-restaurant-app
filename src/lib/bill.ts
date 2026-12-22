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
