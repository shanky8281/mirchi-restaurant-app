import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getT } from "@/lib/lang";
import { getDb } from "@/lib/db";
import { getGuestInfo, realTable } from "@/lib/guest";
import type { GuestInfo } from "@/lib/guest-rules";
import { getSiteInfo, socialLinks } from "@/lib/site";
import { BRAND, WEBSITE_ICONS } from "@/lib/brand";
import { CLUB } from "@/lib/club-rules";
import { LangSwitch } from "@/components/Lang";
import { Row, ROW } from "./Row";
import { FeedbackRow, WifiRow } from "./GuestRows";

// Only for guests in the restaurant (it shows the Wi-Fi password): search engines are asked to leave it out
export const metadata: Metadata = { ...WEBSITE_ICONS, title: BRAND.name, robots: { index: false, follow: false } };

/** What guests see when they scan the QR code on the table. Always light, like the picture Shanky chose (2026-12-30). */
export default function QrPage(props: PageProps<"/qr">) {
  return <Suspense fallback={<div data-public className="-m-4 min-h-screen bg-[#e4e2df]" />}><Guest {...props} /></Suspense>;
}

const EMPTY: GuestInfo = { wifiName: "", wifiPassword: "", reviewUrl: "" };
const PILL = "inline-flex min-h-11 items-center rounded-full border border-[#b9b6b1] px-5 text-[15px] font-medium text-[#3a3a38] active:bg-white";

async function Guest({ searchParams }: PageProps<"/qr">) {
  const tr = await getT();
  await connection();
  const ok = !!getDb();
  const { mesa } = await searchParams;
  const [guest, site, table] = await Promise.all([
    ok ? getGuestInfo().catch(() => EMPTY) : EMPTY, ok ? getSiteInfo(tr.lang).catch(() => null) : null, ok ? realTable(mesa).catch(() => null) : null,
  ]);
  const address = site?.address || BRAND.address;
  const review = guest.reviewUrl || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([BRAND.name, address].filter(Boolean).join(", "))}`;
  const instagram = (site && socialLinks(site).find((l) => l.key === "instagram")?.href) || (BRAND.instagram ? `https://instagram.com/${BRAND.instagram}` : "");
  const branch = BRAND.address.split(",").pop()?.trim() || tr(BRAND.about);
  return (
    <div data-public className="paper -m-4 min-h-screen !bg-[#e4e2df] text-[#1b1b1a]">
      <div className="mx-auto max-w-md px-4 pb-10 pt-3">
        <div className="mb-3 flex justify-end"><LangSwitch /></div>
        <header className="rounded-[20px] bg-[#24352d] p-6 text-white">
          <span className="grid h-16 w-16 place-items-center overflow-hidden rounded-full bg-white">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={BRAND.logoLight} alt="" className="h-14 w-14 object-contain" />
          </span>
          <h1 className="mt-10 text-4xl font-bold leading-none">{BRAND.name}</h1>
          <p className="mt-2 text-lg text-[#8fd0ae]">{branch}{table && ` · ${tr("Mesa {0}", table)}`}</p>
        </header>
        <div className="mt-4 grid gap-3">
          <Link href={`/carta?mesa=${encodeURIComponent(table ?? "")}`} className={ROW}><Row icon="more" title={tr("Menú")} action={tr("Ver la carta")} /></Link>
          {guest.wifiName && <WifiRow name={guest.wifiName} password={guest.wifiPassword} />}
          <Link href="/pedir/club" className={ROW}><Row icon="card" title={CLUB.name} action={tr("Suma {0}", CLUB.points)} strong /></Link>
          {ok && <FeedbackRow table={table} />}
        </div>
        <div className="mt-6 flex flex-wrap gap-2.5">
          <a href={review} target="_blank" rel="noopener" className={PILL}>{tr("Reseña en Google")}</a>
          {instagram && <a href={instagram} target="_blank" rel="noopener" className={PILL}>Instagram</a>}
        </div>
        <p className="mt-6 text-[15px] text-[#5f5d5a]">{tr("Sin app. Se abre en el navegador.")}</p>
      </div>
    </div>
  );
}
