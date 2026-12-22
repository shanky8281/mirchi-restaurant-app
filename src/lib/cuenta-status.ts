import { channelName } from "./channels";

/** A cuenta row as plain data for client components. */
export type CuentaView = {
  id: string; code: string; status: string; service: string; channel: string | null; channel_state: string | null;
  customer_name: string | null; opened_at: string; closed_at: string | null; pay_status: string | null; void_reason: string | null;
  tables: string | null; subtotal: number; discounts: number; paid: number; tips: number; methods: string | null;
  items: number; unsent: number; cooking: number; ready: number;
  /** Part of the subtotal that is dishes of the other restaurant. */ sister: number;
};
export type Kind = "mesa" | "llevar" | "delivery";

export const kindOf = (r: Pick<CuentaView, "tables" | "service">): Kind => r.tables ? "mesa" : r.service === "delivery" ? "delivery" : "llevar";
export const KIND_LABEL: Record<Kind, string> = { mesa: "Mesa", llevar: "Para llevar", delivery: "Delivery" };

export function cuentaTitle(r: CuentaView) {
  if (r.tables) return `Mesa ${r.tables}`;
  return r.customer_name || (r.channel ? channelName(r.channel) : KIND_LABEL[kindOf(r)]);
}
export const cuentaTotal = (r: Pick<CuentaView, "subtotal" | "discounts">) => r.subtotal - r.discounts;

/** What the other restaurant's dishes add to a bill after their share of its discounts. */
export const sisterNet = (subtotal: number, sister: number, discounts: number) => sister - (subtotal > 0 ? Math.round(discounts * sister / subtotal) : 0);

/** Status text and color for a cuenta. */
export function cuentaStatus(r: CuentaView): { label: string; tone: string } {
  if (r.status === "voided") return { label: "Anulada", tone: "bg-stone-200 text-stone-600" };
  if (r.status === "closed") return { label: "Cerrada", tone: "bg-stone-800 text-black" };
  if (r.channel_state === "pending") return { label: "Nuevo · por aceptar", tone: "bg-amber-500 text-black" };
  if (r.channel_state === "ready") return { label: "Listo para entregar", tone: "bg-sky-600 text-white" };
  if (r.channel_state === "picked_up") return { label: "Entregado · por cerrar", tone: "bg-violet-600 text-white" };
  if (r.items === 0) return { label: "Abierta · sin pedido", tone: "bg-stone-100 text-stone-700" };
  if (r.unsent > 0) return { label: "Sin enviar a cocina", tone: "bg-amber-100 text-amber-800" };
  if (r.cooking > 0) return { label: "En cocina", tone: "bg-orange-500 text-black" };
  const balance = cuentaTotal(r) - r.paid;
  if (r.paid > 0 && balance > 0) return { label: "Pago parcial", tone: "bg-rose-100 text-rose-800" };
  if (balance <= 0) return { label: "Pagada · por cerrar", tone: "bg-emerald-600 text-white" };
  return { label: r.ready > 0 ? "Servida · por cobrar" : "Por cobrar", tone: "bg-emerald-100 text-emerald-800" };
}
