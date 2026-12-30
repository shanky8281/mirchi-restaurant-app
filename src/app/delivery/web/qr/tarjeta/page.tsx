import { Suspense } from "react";
import QRCode from "qrcode";
import { connection } from "next/server";
import { BRAND } from "@/lib/brand";
import { CLUB } from "@/lib/club-rules";
import { GUEST_URL, listTables, tableUrl } from "@/lib/guest";
import { guardPage } from "@/lib/auth";
import { getDb } from "@/lib/db";

/** One card per table, four on each A4 sheet, to print and cut. Always Spanish and English: guests of both read them. */
export default function CardsPage() {
  return <Suspense><Cards /></Suspense>;
}

async function Cards() {
  await connection();
  await guardPage("ajustes");
  const tables: (string | null)[] = getDb() ? await listTables() : [];
  // Without tables, a sheet of cards that work anywhere (also for the counter)
  const cards = await Promise.all((tables.length ? [...tables, null] : [null, null, null, null]).map(async (table) => (
    { table, svg: await QRCode.toString(table ? tableUrl(table) : GUEST_URL, { type: "svg", margin: 0, errorCorrectionLevel: "M" }) })));
  const sheets = Array.from({ length: Math.ceil(cards.length / 4) }, (_, i) => cards.slice(i * 4, i * 4 + 4));
  return (
    <div data-print>
      <style>{"@page { size: A4; margin: 0 } @media screen { .sheet { margin: 0 auto } }"}</style>
      {sheets.map((sheet, n) => (
        <div key={n} className="sheet grid h-[296mm] w-[210mm] break-after-page grid-cols-2 grid-rows-2 overflow-hidden last:break-after-auto">
          {sheet.map(({ table, svg }, i) => (
            <div key={i} className="flex flex-col items-center justify-between border border-dashed border-stone-300 px-[8mm] py-[10mm] text-center text-black">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={BRAND.logoWideLight} alt={BRAND.name} className="h-[14mm] w-auto object-contain" />
              <div className="h-[56mm] w-[56mm] [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
              <div>
                <p className="text-[7mm] font-bold leading-none">Escanéame</p>
                <p className="mt-[1.5mm] text-[4mm]">Scan me</p>
                <p className="mt-[4mm] text-[3.6mm] leading-snug">Carta, Wi‑Fi y {CLUB.name}</p>
                <p className="mt-[1mm] text-[3.6mm] font-bold">{table ? `Mesa ${table}` : GUEST_URL.replace("https://", "")}</p>
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
