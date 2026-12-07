/** Where a delivery order came from. Shared by server and client code. */
export const CHANNELS = [
  { key: "ubereats", name: "Uber Eats", badge: "bg-black text-white" },
  { key: "rappi", name: "Rappi", badge: "bg-[#ff441f] text-white" },
  { key: "pedidosya", name: "PedidosYa", badge: "bg-[#fa0050] text-white" },
  { key: "telefono", name: "Teléfono", badge: "bg-sky-600 text-white" },
  { key: "whatsapp", name: "WhatsApp", badge: "bg-emerald-600 text-white" },
  { key: "web", name: "Web", badge: "bg-red-600 text-white" },
  { key: "otro", name: "Otro", badge: "bg-stone-600 text-white" },
] as const;
export type ChannelKey = (typeof CHANNELS)[number]["key"];
export const channelName = (k: string | null | undefined) => CHANNELS.find((c) => c.key === k)?.name ?? (k ? k : "Delivery");
export const channelBadge = (k: string | null | undefined) => CHANNELS.find((c) => c.key === k)?.badge ?? "bg-stone-600 text-white";
