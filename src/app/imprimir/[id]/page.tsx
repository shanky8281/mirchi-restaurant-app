import { Suspense } from "react";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { getTab } from "@/lib/pos";
import { BRAND } from "@/lib/brand";
import { toBill, type BillData } from "@/lib/bill";
import { getBillSettings } from "@/lib/bill-settings";
import { PrintTicket } from "./PrintTicket";
import { guardPage } from "@/lib/auth";

/** Printable bill, 80 mm receipt printers. ?auto=1 prints right away (used from a hidden frame). */
export default function PrintPage(props: PageProps<"/imprimir/[id]">) {
  return <Suspense><Ticket {...props} /></Suspense>;
}

async function Ticket({ params, searchParams }: PageProps<"/imprimir/[id]">) {
  await connection();
  await guardPage();
  if (!getDb()) return <p data-print>Sin base de datos.</p>;
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const [tab, cfg] = await Promise.all([getTab(id), getBillSettings()]);
  if (!tab) return <p data-print>La cuenta no existe.</p>;
  return <PrintTicket bill={toBill(tab) as unknown as BillData} brand={BRAND.name} logo={BRAND.logoPrint} {...cfg} auto={sp.auto === "1"} win={sp.win === "1"} boleta={sp.boleta === "1"} />;
}
