import { Suspense } from "react";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { getTab } from "@/lib/pos";
import { BRAND } from "@/lib/brand";
import { toBill, type BillData } from "@/lib/bill";
import { getBillSettings } from "@/lib/bill-settings";
import { PrintTicket } from "./PrintTicket";
import { guardPage } from "@/lib/auth";
import { boletaPrint } from "@/lib/sii";
import { Inconsolata } from "next/font/google";
import { toSVG } from "bwip-js/node";

// Same proportions as the built-in letters of receipt printers: every character half as wide as it is tall
const receipt = Inconsolata({ subsets: ["latin"], weight: "700" });

/** Printable bill, 80 mm receipt printers. ?auto=1 prints right away (used from a hidden frame). */
export default function PrintPage(props: PageProps<"/imprimir/[id]">) {
  return <Suspense><Ticket {...props} /></Suspense>;
}

async function Ticket({ params, searchParams }: PageProps<"/imprimir/[id]">) {
  await connection();
  await guardPage();
  if (!getDb()) return <p data-print>Sin base de datos.</p>;
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const [tab, cfg, boleta] = await Promise.all([getTab(id), getBillSettings(), boletaPrint(id).catch(() => null)]);
  if (!tab) return <p data-print>La cuenta no existe.</p>;
  // SII timbre as PDF417 (security level 5), drawn here so the printer gets a sharp vector barcode
  const sii = boleta ? { ...boleta, barcodeSvg: toSVG({ bcid: "pdf417", text: boleta.ted, eclevel: 5, columns: 12, rowmult: 2 } as Parameters<typeof toSVG>[0]) } : null;
  return <div className={receipt.className}><PrintTicket bill={toBill(tab) as unknown as BillData} brand={BRAND.name} logo={BRAND.logoPrint} {...cfg} auto={sp.auto === "1"} win={sp.win === "1"} boleta={sp.boleta === "1"} sii={sii} /></div>;
}
