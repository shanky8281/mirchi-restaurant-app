import QRCode from "qrcode";
import { clp } from "@/lib/money";
import { groupModifiers } from "@/lib/modifiers";
import { billKind, billSummary, lineTotal, type BillData } from "@/lib/bill";
import { BRANDS } from "@/lib/brands";

/*
 * The bill on thermal paper. A receipt printer only prints black dots (8 per mm, no greys), so:
 * bold evenly spaced letters, pure black, no small print, and sizes that are whole dots (0.125 mm).
 * 80 mm paper prints 72 mm wide; 58 mm paper prints 48 mm wide and the same bill just wraps more.
 */

/** The SII part of a printed boleta: issuer, folio box, IVA and the timbre (PDF417 barcode as SVG). */
export type BoletaSii = {
  folio: number; fecha: string; total: number; iva: number; cert: boolean; rut: string; razon: string; giro: string; dir: string;
  resNro: string; resYear: string; web: string; barcodeSvg: string;
};

const TZ = "America/Santiago";
const day = (iso: string) => new Date(iso).toLocaleDateString("es-CL", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric" });
const hour = (iso: string) => new Date(iso).toLocaleTimeString("es-CL", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

const Rule = () => <div className="my-[2mm] border-t-[0.375mm] border-dashed border-black" />;

function Row({ label, value, big = false }: { label: string; value: string; big?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-[2mm] ${big ? "py-[1mm] text-[5mm] leading-[6mm]" : ""}`}>
      <span className="min-w-0 break-words">{label}</span><span className="shrink-0">{value}</span>
    </div>
  );
}

/** QR with every square exactly 6 printer dots wide, so its edges stay sharp. */
function PrintedQr({ value }: { value: string }) {
  const { size, data } = QRCode.create(value, { errorCorrectionLevel: "M" }).modules;
  let d = "";
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (data[y * size + x]) d += `M${x} ${y}h1v1h-1z`;
  return (
    <svg viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" className="mx-auto my-[3mm] block" style={{ width: `${size * 0.75}mm`, height: `${size * 0.75}mm` }}>
      <path d={d} fill="#000" />
    </svg>
  );
}

export function PrintedBill({ bill, brand, logo, reviewUrl, footer, address, sii }: {
  bill: BillData; brand: string; logo: string; reviewUrl: string | null; footer: string | null; address: string | null; sii: BoletaSii | null;
}) {
  const { isMesa, fees, sections, foodSubtotal, tipSuggested, tip, grand } = billSummary(bill);
  const closed = bill.closed_at && bill.status !== "open";
  return (
    <div className="text-[3.5mm] font-bold leading-[4.5mm] text-black">
      <div className="text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logo} alt={brand} className="mx-auto mb-[2mm] max-h-[16mm] w-auto max-w-[80%] object-contain" />
        {sii ? (
          <>
            <p>{sii.razon}</p>
            <p>Giro: {sii.giro}</p>
            <p>{sii.dir}</p>
            <div className="mx-auto mt-[2mm] max-w-[56mm] border-[0.5mm] border-black p-[1mm]">
              <p>R.U.T.: {sii.rut}</p><p>BOLETA ELECTRÓNICA</p><p>N° {sii.folio}</p>
            </div>
            {sii.cert && <p className="mt-[1mm]">Ambiente de certificación SII (sin validez tributaria)</p>}
          </>
        ) : address && <p>{address}</p>}
      </div>
      <Rule />
      <p className="text-[5mm] leading-[6mm]">{billKind(bill)}</p>
      <Row label="Cuenta" value={`#${bill.code}`} />
      <Row label="Fecha" value={`${day(bill.opened_at)} ${hour(bill.opened_at)}`} />
      {closed && <Row label="Cierre" value={hour(bill.closed_at!)} />}
      {bill.customer_name && <p>Cliente: {bill.customer_name}</p>}
      {bill.customer_phone && <p>Tel: {bill.customer_phone}</p>}
      {bill.delivery_address && <p>Dirección: {bill.delivery_address}</p>}
      {bill.boleta_folio && !sii ? <p>Boleta electrónica N° {bill.boleta_folio}</p> : null}
      {bill.status === "voided" && <p>ANULADA{bill.void_reason ? `: ${bill.void_reason}` : ""}</p>}
      <Rule />
      <div className="flex gap-[1.75mm]"><span className="w-[7mm] shrink-0">Cant</span><span className="flex-1">Producto</span><span>Total</span></div>
      <Rule />
      <div className="space-y-[1.5mm]">
        {sections.map((s) => (
          <div key={s.brand ?? ""} className="space-y-[1.5mm]">
            {(s.brand || sections.length > 1) && <p className="uppercase">{s.brand ? BRANDS[s.brand]?.name ?? s.brand : brand}</p>}
            {s.items.map((i) => (
              <div key={i.id} className="break-inside-avoid">
                <div className="flex gap-[1.75mm]">
                  <span className="w-[7mm] shrink-0">{i.quantity}</span>
                  <span className="min-w-0 flex-1 break-words">{i.name}</span>
                  <span className="shrink-0">{clp(lineTotal(i))}</span>
                </div>
                <div className="break-words pl-[8.75mm]">
                  {groupModifiers(i.modifiers).map((g, k) => <p key={k}>{g.label ? `- ${g.label}: ` : "+ "}{g.items.join(", ")}</p>)}
                  {i.comment && <p>&quot;{i.comment}&quot;</p>}
                </div>
              </div>
            ))}
          </div>
        ))}
        {sections.length === 0 && <p>Sin productos</p>}
      </div>
      <Rule />
      <Row label="Subtotal" value={clp(foodSubtotal)} />
      {fees.map((i) => <Row key={i.id} label={i.name} value={clp(lineTotal(i))} />)}
      {bill.discounts.map((d) => <Row key={d.id} label={d.name} value={`-${clp(d.amount)}`} />)}
      {isMesa && <Row label={tipSuggested ? "Propina sugerida (10%)" : "Propina"} value={clp(tip)} />}
      <Row big label="TOTAL" value={clp(grand)} />
      {bill.payments.map((p) => <Row key={p.id} label={`Pagado ${p.method}`} value={clp(isMesa ? p.amount + p.tip_amount : p.amount)} />)}
      {(bill.payments.length > 0 || bill.status !== "open") && <Row label="Por pagar" value={clp(Math.max(0, bill.balance))} />}
      {sii && (
        <div className="mt-[2mm] text-center">
          {sii.total !== grand && <p>Total boleta: {clp(sii.total)}</p>}
          <p>El IVA de esta boleta es: {clp(sii.iva)}</p>
          <div className="mx-auto my-[2mm] max-w-[64mm] [&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: sii.barcodeSvg }} />
          <p>Timbre Electrónico SII</p>
          <p>Res. N° {sii.resNro} de {sii.resYear}</p>
          <p>Verifique documento: {sii.web}</p>
        </div>
      )}
      <Rule />
      <div className="text-center">
        {reviewUrl && <><p>¿Te gustó? ¡Déjanos tu reseña en Google!</p><PrintedQr value={reviewUrl} /></>}
        <p>{footer || "¡Gracias por tu visita!"}</p>
        {!bill.boleta_folio && <p className="mt-[1mm]">Documento interno, no válido como boleta</p>}
      </div>
    </div>
  );
}
