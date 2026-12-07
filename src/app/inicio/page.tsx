import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { getMenuRoles, getPosMenu } from "@/lib/pos";
import { getSiteInfo } from "@/lib/site";
import { getWebStoreConfig } from "@/lib/webstore";
import { BRAND } from "@/lib/brand";
import { clp } from "@/lib/money";

export const metadata: Metadata = {
  title: `${BRAND.name} · Pide online`,
  description: `${BRAND.name}: pide online para retiro o delivery, o mira nuestra carta.`,
};

/** Home page of the public website (casaji.cl shows this at "/"). */
export default function InicioPage() {
  return (
    <Suspense fallback={<div className="-m-4 min-h-screen bg-black" />}>
      <Inicio />
    </Suspense>
  );
}

async function Inicio() {
  await connection();
  const site = getDb() ? await getSiteInfo().catch(() => null) : null;
  const cfg = getDb() ? await getWebStoreConfig().catch(() => null) : null;
  const roles = getDb() ? await getMenuRoles().catch(() => null) : null;
  const menu = roles?.delivery ? await getPosMenu(roles.delivery, "delivery").catch(() => null) : null;
  const featured = (menu?.products ?? []).filter((p) => p.image_url).slice(0, 6);
  const wa = site?.whatsapp.replace(/\D/g, "");
  const ig = site?.instagram.replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/\/$/, "");
  const mapUrl = site?.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(site.address)}` : null;

  return (
    <div data-public className="-m-4 min-h-screen bg-stone-50 text-stone-900">
      {/* Hero */}
      <section className="relative overflow-hidden bg-black px-6 pb-14 pt-10 text-center text-white">
        <div aria-hidden className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-red-600/30 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-32 -right-20 h-80 w-80 rounded-full bg-red-700/25 blur-3xl" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={BRAND.logo} alt={BRAND.name} className="relative mx-auto h-40 w-40 object-contain sm:h-52 sm:w-52" />
        {site?.tagline && <p className="relative mx-auto mt-3 max-w-md text-lg text-stone-200 sm:text-xl">{site.tagline}</p>}
        <div className="relative mx-auto mt-7 flex max-w-sm flex-col gap-3 sm:max-w-md sm:flex-row">
          <Link href="/pedir" className="flex-1 rounded-2xl bg-red-600 px-6 py-4 text-lg font-bold text-white shadow-lg shadow-red-900/40 transition hover:bg-red-500">
            Pedir online
          </Link>
          <Link href="/carta" className="flex-1 rounded-2xl border border-white/30 px-6 py-4 text-lg font-semibold text-white transition hover:bg-white/10">
            Ver la carta
          </Link>
        </div>
        {cfg && (
          <p className="relative mt-5 text-sm text-stone-300">
            {cfg.open ? <span className="text-emerald-300">● Recibiendo pedidos</span> : <span className="text-red-300">● Pedidos online cerrados por ahora</span>}
            {cfg.open && [cfg.delivery && "Delivery", cfg.pickup && "Retiro en local"].filter(Boolean).length > 0 && (
              <> · {[cfg.delivery && "Delivery", cfg.pickup && "Retiro en local"].filter(Boolean).join(" y ")}</>
            )}
          </p>
        )}
      </section>

      {/* Featured dishes */}
      {featured.length > 0 && (
        <section className="mx-auto max-w-5xl px-4 py-12">
          <div className="mb-5 flex items-end justify-between gap-3">
            <h2 className="text-2xl font-bold">Algunos favoritos</h2>
            <Link href="/carta" className="text-sm font-semibold text-red-600 hover:underline">Ver todo →</Link>
          </div>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {featured.map((p) => (
              <li key={p.id}>
                <Link href="/pedir" className="block overflow-hidden rounded-2xl bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.image_url!} alt="" loading="lazy" className="aspect-[4/3] w-full object-cover" />
                  <span className="block p-3">
                    <span className="line-clamp-1 block font-semibold">{p.name}</span>
                    <span className="block text-sm font-bold text-red-700">{clp(p.price)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* About */}
      {site?.about && (
        <section className="mx-auto max-w-3xl px-6 pb-4 pt-10 text-center">
          <p className="whitespace-pre-line text-lg leading-relaxed text-stone-700">{site.about}</p>
        </section>
      )}

      {/* Info */}
      {site && (site.address || site.hours || site.phone || wa || ig) && (
        <section className="mx-auto grid max-w-5xl gap-3 px-4 py-10 sm:grid-cols-3">
          {site.address && (
            <Info title="Dónde estamos" icon="📍">
              <p>{site.address}</p>
              {mapUrl && <a href={mapUrl} target="_blank" rel="noopener" className="mt-2 inline-block font-semibold text-red-600 hover:underline">Cómo llegar →</a>}
            </Info>
          )}
          {site.hours && <Info title="Horario" icon="🕒"><p className="whitespace-pre-line">{site.hours}</p></Info>}
          {(site.phone || wa || ig) && (
            <Info title="Contacto" icon="💬">
              <ul className="space-y-1.5">
                {wa && <li><a href={`https://wa.me/${wa}`} target="_blank" rel="noopener" className="font-semibold text-emerald-700 hover:underline">WhatsApp</a></li>}
                {site.phone && <li><a href={`tel:${site.phone.replace(/[^\d+]/g, "")}`} className="hover:underline">{site.phone}</a></li>}
                {ig && <li><a href={`https://instagram.com/${ig}`} target="_blank" rel="noopener" className="hover:underline">@{ig}</a></li>}
              </ul>
            </Info>
          )}
        </section>
      )}

      <footer className="bg-black px-6 py-8 text-center text-sm text-stone-400">
        <p className="font-semibold text-white">{BRAND.name}</p>
        <p className="mt-2 space-x-4">
          <Link href="/pedir" className="hover:text-white">Pedir online</Link>
          <Link href="/carta" className="hover:text-white">Carta</Link>
          <Link href="/privacidad" className="hover:text-white">Privacidad</Link>
        </p>
      </footer>
    </div>
  );
}

function Info({ title, icon, children }: { title: string; icon: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
      <p className="text-2xl" aria-hidden>{icon}</p>
      <h3 className="mt-2 font-bold">{title}</h3>
      <div className="mt-1 text-sm text-stone-600">{children}</div>
    </div>
  );
}
