import QRCode from "qrcode";
import { GoogleG, Stars } from "./GoogleReview";
import { clp } from "@/lib/money";
import { groupModifiers } from "@/lib/modifiers";
import { billKind, billSummary, lineTotal, type BillData } from "@/lib/bill";
import { channelName } from "@/lib/channels";
import { BRANDS } from "@/lib/brands";

/*
 * The bill on thermal paper, in the format of Justo's printed cuenta (owner's wish, 2026-12-24).
 * A receipt printer only prints black dots (8 per mm, no greys), so everything is pure black and sized in whole dots:
 * letters 12 dots wide on lines of 30 dots, like the printer's own, and the title at double size.
 * 80 mm paper prints 72 mm wide; 58 mm paper prints 48 mm wide and the same bill just wraps more.
 */

/** The SII part of a printed boleta: issuer, folio box, IVA and the timbre (PDF417 barcode as SVG). */
export type BoletaSii = {
  folio: number; fecha: string; total: number; iva: number; cert: boolean; rut: string; razon: string; giro: string; dir: string;
  resNro: string; resYear: string; web: string; barcodeSvg: string;
};

const TZ = "America/Santiago";
const day = (iso: string) => new Date(iso).toLocaleDateString("es-CL", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric" }).replaceAll("-", "/");
const hour = (iso: string) => new Date(iso).toLocaleTimeString("es-CL", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

const when = (iso: string) => `${hour(iso)} ${day(iso)}`;

const Rule = () => <div aria-hidden className="overflow-hidden whitespace-nowrap">{"-".repeat(48)}</div>;

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-[3mm]">
      <span className="min-w-0 break-words">{label}</span><span className="min-w-0 max-w-[75%] shrink-0 break-words text-right">{value}</span>
    </div>
  );
}

/** QR with every square exactly 8 printer dots wide, so its edges stay sharp. */
function PrintedQr({ value }: { value: string }) {
  const { size, data } = QRCode.create(value, { errorCorrectionLevel: "M" }).modules;
  let d = "";
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (data[y * size + x]) d += `M${x} ${y}h1v1h-1z`;
  return (
    <svg viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" className="mx-auto my-[1.5mm] block" style={{ width: `${size}mm`, height: `${size}mm` }}>
      <path d={d} fill="#000" />
    </svg>
  );
}

export function PrintedBill({ bill, brand, logo, reviewUrl, footer, address, website, sii }: {
  bill: BillData; brand: string; logo: string; reviewUrl: string | null; footer: string | null; address: string | null; website: string; sii: BoletaSii | null;
}) {
  const { isMesa, fees, sections, foodSubtotal, tipSuggested, tip, grand } = billSummary(bill);
  const type = isMesa ? "Mesa" : billKind(bill).split(" · ")[0];
  const title = isMesa ? billKind(bill) : bill.channel ? channelName(bill.channel) : type;
  const closed = bill.closed_at && bill.status !== "open";
  return (
    <div className="text-black">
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
        <p className="my-[3mm] break-words text-[7.5mm] leading-[7.5mm]">{title} #{bill.code}</p>
      </div>
      <Rule />
      <Row label="ID" value={bill.code} />
      <Row label="Tipo" value={type} />
      <Row label="Fecha" value={when(bill.opened_at)} />
      {closed && <Row label="Cierre" value={when(bill.closed_at!)} />}
      {(bill.customer_name || bill.customer_phone || bill.delivery_address) && <Rule />}
      {bill.customer_name && <Row label="Nombre" value={bill.customer_name} />}
      {bill.customer_phone && <Row label="Teléfono" value={bill.customer_phone} />}
      {bill.delivery_address && <Row label="Dirección" value={bill.delivery_address} />}
      {bill.boleta_folio && !sii ? <p>Boleta electrónica N° {bill.boleta_folio}</p> : null}
      {bill.status === "voided" && <p>ANULADA{bill.void_reason ? `: ${bill.void_reason}` : ""}</p>}
      <Rule />
      {sections.map((s) => (
        <div key={s.brand ?? ""}>
          {(s.brand || sections.length > 1) && <p className="uppercase">{s.brand ? BRANDS[s.brand]?.name ?? s.brand : brand}</p>}
          {s.items.map((i) => (
            <div key={i.id} className="break-inside-avoid break-words">
              <Row label={`${i.quantity}x ${i.name}`} value={clp(lineTotal(i))} />
              {groupModifiers(i.modifiers).map((g, k) => <p key={k}>- {g.label ? `${g.label}: ` : ""}{g.items.join(", ")}</p>)}
              {i.comment && <p>- {i.comment}</p>}
            </div>
          ))}
        </div>
      ))}
      {sections.length === 0 && <p>Sin productos</p>}
      <Rule />
      {(isMesa || fees.length > 0 || bill.discounts.length > 0) && <Row label="Subtotal" value={clp(foodSubtotal)} />}
      {fees.map((i) => <Row key={i.id} label={i.name} value={clp(lineTotal(i))} />)}
      {bill.discounts.map((d) => <Row key={d.id} label={d.name} value={`-${clp(d.amount)}`} />)}
      {isMesa && <Row label={tipSuggested ? "Propina sugerida (10%)" : "Propina"} value={clp(tip)} />}
      <Row label="Total" value={clp(grand)} />
      <Rule />
      {bill.payments.map((p) => <Row key={p.id} label={`Pagado ${p.method}`} value={clp(isMesa ? p.amount + p.tip_amount : p.amount)} />)}
      {bill.payments.length > 0 && bill.balance > 0 && <Row label="Por pagar" value={clp(bill.balance)} />}
      {bill.payments.length > 0 && <Rule />}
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
      <div className="text-center">
        {reviewUrl && (
          // Google review: a frame with Google's logo on a black band (Shanky, 2027-01-02)
          <div className="mx-auto my-[2mm] max-w-[62mm] overflow-hidden rounded-[3mm] border-[0.5mm] border-black break-inside-avoid">
            <div className="flex items-center justify-center gap-[2.5mm] bg-black py-[2mm] text-white [print-color-adjust:exact]">
              <GoogleG color="#fff" style={{ width: "8mm", height: "8mm" }} />
              <p className="text-left text-[4.5mm] font-bold leading-[5mm]">Evalúanos<br />en Google</p>
            </div>
            <Stars color="#000" className="mx-auto mt-[2.5mm] block" style={{ width: "36mm", height: "7mm" }} />
            <PrintedQr value={reviewUrl} />
            <p className="px-[2mm] pb-[2mm] text-balance">Escanea y cuéntanos qué te pareció</p>
          </div>
        )}
        <p>{website}</p>
        {footer && <p>{footer}</p>}
      </div>
    </div>
  );
}
