"use client";
import { clp } from "@/lib/money";
import { groupModifiers } from "@/lib/modifiers";
import { billKind, billSummary, lineTotal, type BillData } from "@/lib/bill";
import { BRANDS } from "@/lib/brands";
import { GoogleG, Stars } from "./GoogleReview";
import { QrCode } from "./QrCode";

const fmt = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleString("es-CL", { timeZone: "America/Santiago", ...o });

/** A cuenta on screen. The paper version is PrintedBill. */
export function BillView({ bill, brand, logo, reviewUrl, footer, address }: {
  bill: BillData; brand: string; logo?: string; reviewUrl?: string | null; footer?: string | null; address?: string | null;
}) {
  const { isMesa, fees, sections, foodSubtotal, tipSuggested, tip, grand } = billSummary(bill);
  const muted = "text-stone-500";
  const line = "border-stone-200";
  return (
    <div className="text-sm text-stone-800">
      <div className="text-center">
        {logo
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={logo} alt={brand} className="mx-auto max-h-16 w-auto max-w-[240px] object-contain" />
          : <p className="text-lg font-extrabold text-stone-900">{brand}</p>}
        {address && <p className={muted}>{address}</p>}
      </div>
      <div className={`my-2 border-t ${line}`} />
      <div className="flex justify-between gap-2"><span className="font-bold">{billKind(bill)}</span><span className="font-mono font-bold">#{bill.code}</span></div>
      {bill.customer_name && <p>Cliente: <b>{bill.customer_name}</b></p>}
      {bill.customer_phone && <p className={muted}>Tel: {bill.customer_phone}</p>}
      {bill.delivery_address && <p className={muted}>Dirección: {bill.delivery_address}</p>}
      <p className={muted}>{fmt(bill.opened_at, { dateStyle: "short" })} · {fmt(bill.opened_at, { timeStyle: "short" })}{bill.closed_at && bill.status !== "open" ? ` → ${fmt(bill.closed_at, { timeStyle: "short" })}` : ""}</p>
      {bill.boleta_folio ? <p className="font-bold">Boleta electrónica N° {bill.boleta_folio}</p> : null}
      {bill.status === "voided" && <p className="font-bold">ANULADA{bill.void_reason ? `: ${bill.void_reason}` : ""}</p>}
      <div className={`my-2 border-t ${line}`} />
      <ul className="space-y-1.5">
        {sections.flatMap((s) => s.items.map((i, n) => (
          <li key={i.id}>
            {n === 0 && (s.brand || sections.length > 1) ? <p className="font-bold uppercase">{s.brand ? BRANDS[s.brand]?.name ?? s.brand : brand}</p> : null}
            <div className="flex justify-between gap-2"><span><b>{i.quantity}×</b> {i.name}</span><span className="shrink-0">{clp(lineTotal(i))}</span></div>
            {groupModifiers(i.modifiers).map((g, k) => <div key={k} className={`pl-4 text-[0.9em] ${muted}`}>{g.label ? `${g.label}: ` : "+ "}{g.items.join(", ")}</div>)}
            {i.comment && <div className={`pl-4 text-[0.9em] italic ${muted}`}>“{i.comment}”</div>}
          </li>
        )))}
        {sections.length === 0 && <li className={muted}>Sin productos</li>}
      </ul>
      <div className={`my-2 border-t ${line}`} />
      <dl className="space-y-0.5">
        <div className="flex justify-between"><dt>Subtotal</dt><dd>{clp(foodSubtotal)}</dd></div>
        {fees.map((i) => <div key={i.id} className="flex justify-between"><dt>{i.name}</dt><dd>{clp(lineTotal(i))}</dd></div>)}
        {bill.discounts.map((d) => <div key={d.id} className="flex justify-between"><dt>{d.name}</dt><dd>−{clp(d.amount)}</dd></div>)}
        {isMesa && <div className="flex justify-between"><dt>{tipSuggested ? "Propina sugerida (10%)" : "Propina"}</dt><dd>{clp(tip)}</dd></div>}
        <div className="flex justify-between text-base font-extrabold text-stone-900"><dt>Total</dt><dd>{clp(grand)}</dd></div>
        {bill.payments.map((p) => <div key={p.id} className="flex justify-between"><dt>Pagado {p.method}</dt><dd>{clp(isMesa ? p.amount + p.tip_amount : p.amount)}</dd></div>)}
        {(bill.payments.length > 0 || bill.status !== "open") && <div className="flex justify-between font-bold"><dt>Por pagar</dt><dd>{clp(Math.max(0, bill.balance))}</dd></div>}
      </dl>
      {reviewUrl && (
        <div className="mt-3 flex flex-col items-center text-center">
          <div className={`mb-2 w-full border-t ${line}`} />
          <div className={`w-full max-w-[260px] rounded-2xl border p-3 ${line}`}>
            <p className="flex items-center justify-center gap-2 text-base font-bold text-stone-900"><GoogleG className="h-6 w-6" />Evalúanos en Google</p>
            <Stars color="#fbbc04" className="mx-auto my-2 h-5" />
            <div className="flex justify-center"><QrCode value={reviewUrl} size={140} /></div>
            <p className={`mt-1 ${muted}`}>Escanea y cuéntanos qué te pareció</p>
          </div>
        </div>
      )}
      <p className={`mt-2 text-center ${muted}`}>{footer || "¡Gracias por tu visita!"}</p>
    </div>
  );
}

