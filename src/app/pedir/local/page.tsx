import { getT } from "@/lib/lang";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { BRAND } from "@/lib/brand";
import { getDb } from "@/lib/db";
import { getSiteInfo, socialLinks } from "@/lib/site";
import { StorePageShell } from "../StoreHeader";

export const metadata: Metadata = { title: `Dónde estamos · ${BRAND.name}`, description: `Dirección, horario y contacto de ${BRAND.name}.` };

export default async function Page() {
  const tr = await getT();
  return <StorePageShell page="local" title={tr("Dónde estamos")} wide><Suspense fallback={<p className="py-10 text-center text-stone-500">{tr("Cargando…")}</p>}><Local /></Suspense></StorePageShell>;
}

async function Local() {
  const tr = await getT();
  await connection();
  const site = getDb() ? await getSiteInfo(tr.lang) : null;
  const address = site?.address || BRAND.address, phone = site?.phone || BRAND.phone, wa = (site?.whatsapp || phone).replace(/\D/g, "");
  const place = encodeURIComponent(`${BRAND.name}, ${address}`);
  const links = site ? socialLinks(site).filter((l) => l.key !== "whatsapp") : [];
  const title = "eyebrow text-brand";
  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_1.4fr]">
      <div className="space-y-7">
        {address && <section><h2 className={title}>{tr("Dirección")}</h2><p className="mt-2 text-xl text-stone-900">{address}</p>
          <a href={`https://www.google.com/maps/dir/?api=1&destination=${place}`} target="_blank" rel="noopener" className="btn btn-main mt-4">{tr("Cómo llegar")}</a></section>}
        {site?.hours && <section><h2 className={title}>{tr("Horario")}</h2><p className="mt-2 whitespace-pre-line text-lg text-stone-900">{site.hours}</p></section>}
        {phone && <section><h2 className={title}>{tr("Contacto")}</h2><p className="mt-2 flex flex-wrap gap-x-6 gap-y-2 text-lg"><a href={`tel:${phone.replace(/[^\d+]/g, "")}`} className="text-stone-900 underline hover:text-brand">{phone}</a>{wa && <a href={`https://wa.me/${wa}`} target="_blank" rel="noopener" className="text-stone-900 underline hover:text-brand">{tr("WhatsApp")}</a>}</p></section>}
        {links.length > 0 && <section><h2 className={title}>{tr("Síguenos")}</h2><p className="mt-2 flex flex-wrap gap-x-6 gap-y-2 text-lg">{links.map((l) => <a key={l.key} href={l.href} target="_blank" rel="noopener" className="text-stone-900 underline hover:text-brand">{tr(l.label)}</a>)}</p></section>}
        {!address && !phone && <p className="text-lg text-stone-700">{tr("Pronto publicaremos aquí la dirección y el horario.")}</p>}
        <section><h2 className={title}>{tr("¿Vienes a comer?")}</h2><Link href="/pedir/reservar" className="btn btn-line mt-3">{tr("Reserva tu mesa")}</Link></section>
      </div>
      {address && <iframe src={`https://www.google.com/maps?q=${place}&output=embed`} title={tr("Mapa de {0}", BRAND.name)} loading="lazy" className="h-80 w-full border-0 bg-card lg:h-full lg:min-h-[460px]" />}
    </div>
  );
}
