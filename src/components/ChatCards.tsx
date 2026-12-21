import type { DraftCard } from "@/lib/chat-store";
import { clp } from "@/lib/money";

/** Order summary inside a conversation (customer's chat and the team's Chatbot page). */
export function DraftSummary({ card }: { card: DraftCard }) {
  const en = card.lang === "en";
  return (
    <div className="text-sm text-stone-700">
      <ul className="divide-y divide-stone-100">
        {card.lines.map((l, i) => (
          <li key={i} className="flex justify-between gap-3 py-1.5">
            <span className="min-w-0"><b>{l.qty}×</b> {l.name}{l.detail && <span className="block text-xs text-stone-500">{l.detail}</span>}</span>
            <span className="shrink-0 tabular-nums">{clp(l.total)}</span>
          </li>
        ))}
        {card.service === "delivery" && <li className="flex justify-between gap-3 py-1.5"><span>{en ? "Delivery fee" : "Despacho"}</span><span className="tabular-nums">{card.fee ? clp(card.fee) : en ? "Free" : "Gratis"}</span></li>}
        <li className="flex justify-between gap-3 py-1.5 text-base font-bold text-stone-900"><span>Total</span><span className="tabular-nums">{clp(card.total)}</span></li>
      </ul>
      <p className="mt-1 text-xs text-stone-500">
        {card.service === "pickup" ? (en ? "Pickup at the restaurant" : "Retiro en local") : `Delivery: ${card.address}`}<br />
        {card.name} · {card.phone}<br />{en ? "Payment" : "Pago"}: {card.payment}
      </p>
    </div>
  );
}
