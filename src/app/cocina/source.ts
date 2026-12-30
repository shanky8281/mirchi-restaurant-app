import { channelName } from "@/lib/channels";
import type { KitchenTicket } from "@/lib/pos";

/**
 * Where an order comes from, for the first line of its card. Mesa blue and Uber Eats green (Shanky, 2026-12-30),
 * Rappi and PedidosYa in their own brand colours. The letters use a darker or lighter tone where the brand one can't be read (globals.css).
 */
const CLASS: Record<string, string> = { mesa: "src-mesa", ubereats: "src-ubereats", rappi: "src-rappi", pedidosya: "src-pedidosya", web: "src-web", llevar: "src-llevar" };

export function sourceOf(t: KitchenTicket): { title: string; detail: string; look: string } {
  const code = `#${t.code}`;
  if (t.channel) {
    const title = channelName(t.channel);
    return { title, detail: t.label.startsWith(`${title} `) ? t.label.slice(title.length + 1) : code, look: CLASS[t.channel] ?? "src-other" };
  }
  if (t.service === "enMesa" || t.label.startsWith("Mesa ")) return { title: t.label, detail: code, look: CLASS.mesa };
  const name = t.label === `Cuenta ${t.code}` ? code : `${code} · ${t.label}`;
  return t.service === "paraLlevar" ? { title: "Para llevar", detail: name, look: CLASS.llevar } : { title: "Mesón", detail: name, look: "src-other" };
}
