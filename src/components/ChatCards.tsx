import type { BillCard, DraftCard } from "@/lib/chat-store";
import { clp } from "@/lib/money";

/** Bill of a paid order inside a conversation. */
export function BillSummary({ card }: { card: BillCard }) {
  const en = card.lang === "en";
  return (
    <div>
      <div className="mb-1 flex items-start justify-between gap-3 border-b border-stone-200 pb-2">
        <p className="font-bold text-stone-900">{card.brand}<span className="block text-xs font-normal text-stone-500">{en ? "Order" : "Pedido"} {card.code} · {new Date(card.at).toLocaleString(en ? "en-GB" : "es-CL", { timeZone: "America/Santiago", dateStyle: "short", timeStyle: "short" })}</span></p>
        <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800">{en ? "Paid" : "Pagado"}</span>
      </div>
      <DraftSummary card={card} />
    </div>
  );
}

/** Order summary inside a conversation (customer's chat and the team's Chatbot page). */
export function DraftSummary({ card }: { card: DraftCard | BillCard }) {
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
