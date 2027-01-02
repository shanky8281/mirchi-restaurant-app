import { Suspense } from "react";
import { connection } from "next/server";
import { Inconsolata } from "next/font/google";
import { toSVG } from "bwip-js/node";
import { getDb } from "@/lib/db";
import { BRAND } from "@/lib/brand";
import type { BillData } from "@/lib/bill";
import { getBillSettings } from "@/lib/bill-settings";
import { guardPage } from "@/lib/auth";
import { testBoleta } from "@/lib/sii";
import { PrintTicket } from "../../[id]/PrintTicket";

const receipt = Inconsolata({ subsets: ["latin"], axes: ["wdth"] });
const RECEIPT_STYLE = { fontSize: "3.75mm", lineHeight: "3.75mm", fontStretch: "80%", fontWeight: 500, fontVariantLigatures: "none" } as const;

/** Printed sample of a certification boleta (SII Set de Pruebas), which has no cuenta behind it. */
export default function SiiSamplePage(props: PageProps<"/imprimir/sii/[folio]">) {
  return <Suspense><Sample {...props} /></Suspense>;
}

async function Sample({ params }: PageProps<"/imprimir/sii/[folio]">) {
  await connection();
  await guardPage("ajustes");
  if (!getDb()) return <p data-print>Sin base de datos.</p>;
  const { folio } = await params;
  const [b, cfg] = await Promise.all([testBoleta(Number(folio)), getBillSettings()]);
  if (!b) return <p data-print>No existe esa boleta de certificación.</p>;
  const now = new Date().toISOString();
  const bill = {
    id: `sii-${b.folio}`, code: b.ref ?? String(b.folio), status: "closed", service: "mostrador", customer_name: null, channel: null,
    customer_phone: null, delivery_address: null, notes: null, guests: 1, opened_at: now, closed_at: now, void_reason: null, tables: [],
    boleta_folio: b.folio,
    items: b.lines.map((l, i) => ({ id: String(i), name: `${l.name}${l.unit ? ` (${l.unit})` : ""}${l.exempt ? " (exento)" : ""}`, quantity: l.qty, unit_price: l.price, comment: null, modifiers: [] })),
    payments: [], discounts: [], subtotal: b.total, discountTotal: 0, paid: b.total, balance: 0,
  } as unknown as BillData;
  const sii = { ...b, barcodeSvg: toSVG({ bcid: "pdf417", text: b.ted, eclevel: 5, columns: 12, rowmult: 2 } as Parameters<typeof toSVG>[0]) };
  return <div className={receipt.className} style={RECEIPT_STYLE}><PrintTicket bill={bill} brand={BRAND.name} logo={BRAND.logoPrint} website={BRAND.domain} {...cfg} reviewUrl={null} auto={false} win={false} raw={false} boleta={false} sii={sii} /></div>;
}
