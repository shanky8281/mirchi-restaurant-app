import type { Audience, Channel, Campaign } from "@/lib/marketing";

export const btn = "inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition disabled:opacity-50";
export const box = "rounded-2xl border border-stone-200 bg-white p-5 shadow-sm";

export const CHANNEL: Record<Channel, { icon: string; label: string }> = {
  email: { icon: "✉️", label: "Email" },
  whatsapp: { icon: "💬", label: "WhatsApp" },
};

export const STATUS: Record<Campaign["status"], { label: string; cls: string }> = {
  draft: { label: "Borrador", cls: "bg-stone-100 text-stone-600" },
  sending: { label: "Enviando", cls: "bg-amber-100 text-amber-800" },
  sent: { label: "Enviada", cls: "bg-emerald-100 text-emerald-800" },
};

const LABELS: Record<string, string> = {
  all: "Todos los clientes", new: "Una sola compra", frequent: "Clientes frecuentes", top: "Los que más gastan", never: "Registrados sin compra",
};

export const audienceText = (a: Audience) => (a.segment === "inactive" ? `Sin pedir hace ${a.days ?? 60}+ días` : LABELS[a.segment] ?? a.segment);
