import { channelName } from "@/lib/channels";
import type { KitchenTicket } from "@/lib/pos";

/**
 * Where an order comes from, for the first line of its card. Mesa blue and Uber Eats green (Shanky, 2026-12-30),
 * Rappi and PedidosYa in their own brand colours (globals.css).
 */
const CLASS: Record<string, string> = { mesa: "src-mesa", ubereats: "src-ubereats", rappi: "src-rappi", pedidosya: "src-pedidosya", web: "src-web", llevar: "src-llevar" };

export function sourceOf(t: KitchenTicket): { title: string; /** Number of the cuenta */ number: string; /** Whose it is */ who: string; look: string } {
  const number = `#${t.code}`;
  if (t.channel) {
    const title = channelName(t.channel);
    return { title, number, who: t.label.split(" · ").slice(1).join(" · "), look: CLASS[t.channel] ?? "src-other" };
  }
  if (t.service === "enMesa" || t.label.startsWith("Mesa ")) return { title: t.label, number, who: "", look: CLASS.mesa };
  const who = t.label === `Cuenta ${t.code}` ? "" : t.label;
  return t.service === "paraLlevar" ? { title: "Para llevar", number, who, look: CLASS.llevar } : { title: "Mesón", number, who, look: "src-other" };
}
