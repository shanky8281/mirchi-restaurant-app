"use client";
import { clp } from "@/lib/money";
import { groupModifiers } from "@/lib/modifiers";
import { billKind, isDeliveryFee, type BillData } from "@/lib/bill";
import { BRANDS } from "@/lib/brands";
import { QrCode } from "./QrCode";

const fmt = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleString("es-CL", { timeZone: "America/Santiago", ...o });
const lineTotal = (i: BillData["items"][number]) => i.quantity * (i.unit_price + i.modifiers.reduce((s, m) => s + m.unit_price * m.quantity, 0));

/** The SII part of a printed boleta: issuer, folio box, IVA and the timbre (PDF417 barcode as SVG). */
export type BoletaSii = {
  folio: number; fecha: string; total: number; iva: number; cert: boolean; rut: string; razon: string; giro: string; dir: string;
  resNro: string; resYear: string; web: string; barcodeSvg: string;
};

export function BillView({ bill, brand, logo, reviewUrl, footer, address, printMode = false, onQrReady, sii }: {
  bill: BillData; brand: string; logo?: string; reviewUrl?: string | null; footer?: string | null; address?: string | null; printMode?: boolean; onQrReady?: () => void;
  sii?: BoletaSii | null;
}) {
  // Mesa bills show the tip (the one paid, or the suggested 10% while nothing is paid); delivery and take-away don't
  const isMesa = bill.tables.length > 0;
  // Food first; delivery charges go below the subtotal (subtotal + delivery = total)
  const food = bill.items.filter((i) => !isDeliveryFee(i.name));
  const fees = bill.items.filter((i) => isDeliveryFee(i.name));
  // Dishes of both restaurants on one bill: listed under each restaurant's name
  const sections = [...new Set(food.map((i) => i.brand ?? null))].sort((a, b) => Number(!!a) - Number(!!b));
  const foodSubtotal = food.reduce((s, i) => s + lineTotal(i), 0);
  const paidTips = bill.payments.reduce((s, p) => s + p.tip_amount, 0);
  const tipSuggested = isMesa && bill.status === "open" && bill.payments.length === 0;
  const tip = !isMesa ? 0 : tipSuggested ? Math.round(foodSubtotal * 0.1) : paidTips;
  const grand = bill.subtotal - bill.discountTotal + tip;
  const muted = printMode ? "text-black" : "text-stone-500";
  const line = printMode ? "border-black border-dashed" : "border-stone-200";
  return (
    <div className={printMode ? "text-[12px] leading-snug text-black" : "text-sm text-stone-800"}>
      <div className="text-center">
        {logo
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={logo} alt={brand} className={`mx-auto w-auto object-contain ${printMode ? "max-h-[22mm] max-w-[60mm]" : "max-h-16 max-w-[240px]"}`} />
          : <p className={printMode ? "text-[16px] font-extrabold" : "text-lg font-extrabold text-stone-900"}>{brand}</p>}
        {sii ? (
          <>
            <p className="mt-1 font-bold">{sii.razon}</p>
            <p>Giro: {sii.giro}</p>
            <p>{sii.dir}</p>
            <div className="mx-auto mt-2 w-[52mm] border-2 border-black p-1 font-bold">
              <p>R.U.T.: {sii.rut}</p><p>BOLETA ELECTRÓNICA</p><p>N° {sii.folio}</p>
            </div>
            {sii.cert && <p className="mt-1 text-[10px]">Ambiente de certificación SII (sin validez tributaria)</p>}
          </>
        ) : address && <p className={muted}>{address}</p>}
      </div>
      <div className={`my-2 border-t ${line}`} />
      <div className="flex justify-between gap-2"><span className="font-bold">{billKind(bill)}</span><span className="font-mono font-bold">#{bill.code}</span></div>
      {bill.customer_name && <p>Cliente: <b>{bill.customer_name}</b></p>}
      {bill.customer_phone && <p className={muted}>Tel: {bill.customer_phone}</p>}
      {bill.delivery_address && <p className={muted}>Dirección: {bill.delivery_address}</p>}
      <p className={muted}>{fmt(bill.opened_at, { dateStyle: "short" })} · {fmt(bill.opened_at, { timeStyle: "short" })}{bill.closed_at && bill.status !== "open" ? ` → ${fmt(bill.closed_at, { timeStyle: "short" })}` : ""}</p>
      {bill.boleta_folio && !sii ? <p className="font-bold">Boleta electrónica N° {bill.boleta_folio}</p> : null}
      {bill.status === "voided" && <p className="font-bold">ANULADA{bill.void_reason ? `: ${bill.void_reason}` : ""}</p>}
      <div className={`my-2 border-t ${line}`} />
      <ul className="space-y-1.5">
        {sections.flatMap((s) => food.filter((i) => (i.brand ?? null) === s).map((i, n) => (
          <li key={i.id}>
            {n === 0 && s !== null || n === 0 && sections.length > 1 ? <p className="font-bold uppercase">{s ? BRANDS[s]?.name ?? s : brand}</p> : null}
            <div className="flex justify-between gap-2"><span><b>{i.quantity}×</b> {i.name}</span><span className="shrink-0">{clp(lineTotal(i))}</span></div>
            {groupModifiers(i.modifiers).map((g, k) => <div key={k} className={`pl-4 text-[0.9em] ${muted}`}>{g.label ? `${g.label}: ` : "+ "}{g.items.join(", ")}</div>)}
            {i.comment && <div className={`pl-4 text-[0.9em] italic ${muted}`}>“{i.comment}”</div>}
          </li>
        )))}
        {food.length === 0 && <li className={muted}>Sin productos</li>}
      </ul>
      <div className={`my-2 border-t ${line}`} />
      <dl className="space-y-0.5">
        <div className="flex justify-between"><dt>Subtotal</dt><dd>{clp(foodSubtotal)}</dd></div>
        {fees.map((i) => <div key={i.id} className="flex justify-between"><dt>{i.name}</dt><dd>{clp(lineTotal(i))}</dd></div>)}
        {bill.discounts.map((d) => <div key={d.id} className="flex justify-between"><dt>{d.name}</dt><dd>−{clp(d.amount)}</dd></div>)}
        {isMesa && <div className="flex justify-between"><dt>{tipSuggested ? "Propina sugerida (10%)" : "Propina"}</dt><dd>{clp(tip)}</dd></div>}
        <div className={`flex justify-between font-extrabold ${printMode ? "text-[15px]" : "text-base text-stone-900"}`}><dt>Total</dt><dd>{clp(grand)}</dd></div>
        {bill.payments.map((p) => <div key={p.id} className="flex justify-between"><dt>Pagado {p.method}</dt><dd>{clp(isMesa ? p.amount + p.tip_amount : p.amount)}</dd></div>)}
        {(bill.payments.length > 0 || bill.status !== "open") && <div className="flex justify-between font-bold"><dt>Por pagar</dt><dd>{clp(Math.max(0, bill.balance))}</dd></div>}
      </dl>
      {sii && (
        <div className="mt-2 text-center">
          {sii.total !== grand && <p className="font-bold">Total boleta: {clp(sii.total)}</p>}
          <p>El IVA de esta boleta es: {clp(sii.iva)}</p>
          <div className="mx-auto mt-2 w-[64mm] [&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: sii.barcodeSvg }} />
          <p className="mt-1 text-[11px] font-bold">Timbre Electrónico SII</p>
          <p className="text-[11px]">Res. N° {sii.resNro} de {sii.resYear}</p>
          <p className="text-[11px]">Verifique documento: {sii.web}</p>
        </div>
      )}
      {reviewUrl && (
        <div className="mt-3 flex flex-col items-center text-center">
          <div className={`mb-2 w-full border-t ${line}`} />
          <p className="font-bold">¿Te gustó? ¡Déjanos tu reseña en Google! ⭐</p>
          <div className="mt-1"><QrCode value={reviewUrl} size={printMode ? 120 : 140} onReady={onQrReady} /></div>
        </div>
      )}
      <p className={`mt-2 text-center ${muted}`}>{footer || "¡Gracias por tu visita!"}</p>
      {printMode && !bill.boleta_folio && <p className="mt-1 text-center text-[10px]">Documento interno, no válido como boleta</p>}
    </div>
  );
}

