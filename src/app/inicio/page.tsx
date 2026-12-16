import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { getMenuRoles, getPosMenu, type PosMenu } from "@/lib/pos";
import { getSiteInfo, socialLinks, type SiteInfo } from "@/lib/site";
import { getWebStoreConfig, type WebStoreConfig } from "@/lib/webstore";
import { BRAND } from "@/lib/brand";
import { clp } from "@/lib/money";
import { SiteHeader } from "@/components/site/SiteHeader";
import { SiteFooter } from "@/components/site/SiteFooter";

export const metadata: Metadata = {
  title: `${BRAND.name} · Pide online`,
  description: `${BRAND.name}: pide online para retiro o delivery, o mira nuestra carta.`,
};

/** Home page of the public website (casaji.cl shows this at "/"). */
export default function InicioPage() {
  return (
    <Suspense fallback={<div data-public className="-m-4 min-h-screen bg-black" />}>
      <Inicio />
    </Suspense>
  );
}

const EMPTY_SITE: SiteInfo = { heroTitle: BRAND.name, tagline: "", heroImage: "", about: "", hours: "", phone: "", whatsapp: "", instagram: "", facebook: "", tiktok: "", address: "", promos: [] };

async function Inicio() {
  await connection();
  const ok = !!getDb();
  const [site, cfg, roles] = await Promise.all([
    ok ? getSiteInfo().catch(() => EMPTY_SITE) : EMPTY_SITE,
    ok ? getWebStoreConfig().catch(() => null) : null,
    ok ? getMenuRoles().catch(() => null) : null,
  ]);
  const menu = roles?.delivery ? await getPosMenu(roles.delivery, "delivery").catch(() => null) : null;
  return (
    <div data-public className="-m-4 min-h-screen bg-stone-50 text-stone-900">
      <SiteHeader logo={BRAND.logoWide} name={BRAND.name} delivery={!!cfg?.delivery} pickup={!!cfg?.pickup} open={!!cfg?.open} />
      <Hero site={site} menu={menu} cfg={cfg} />
      <Promos site={site} />
      <Categories menu={menu} />
      <OrderBand cfg={cfg} />
      <Local site={site} />
      <SiteFooter name={BRAND.name} links={socialLinks(site)} address={site.address} />
    </div>
  );
}

function Hero({ site, menu, cfg }: { site: SiteInfo; menu: PosMenu | null; cfg: WebStoreConfig | null }) {
  const image = site.heroImage || menu?.products.find((p) => p.image_url)?.image_url || "";
  return (
    <section className="relative isolate flex min-h-[78vh] items-end overflow-hidden bg-black text-white sm:min-h-[640px] sm:items-center">
      {image
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={image} alt="" className="absolute inset-0 -z-10 h-full w-full object-cover" />
        : <div aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(circle_at_70%_30%,#7f1d1d_0,#000_60%)]" />}
      <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-black via-black/60 to-black/10 sm:bg-gradient-to-r sm:from-black/90 sm:via-black/50 sm:to-transparent" />
      <div className="mx-auto w-full max-w-6xl px-6 pb-12 pt-24 sm:py-20">
        <p className="mb-3 inline-block rounded-full bg-red-600 px-3 py-1 text-xs font-extrabold uppercase tracking-widest">
          {cfg?.open ? "Pedidos online abiertos" : "Bienvenidos"}
        </p>
        <h1 className="max-w-xl text-5xl font-black uppercase leading-[0.95] tracking-tight sm:text-7xl">{site.heroTitle}</h1>
        {site.tagline && <p className="mt-4 max-w-md text-lg text-stone-200 sm:text-xl">{site.tagline}</p>}
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Link href="/pedir" className="rounded-full bg-red-600 px-8 py-4 text-center text-lg font-extrabold uppercase tracking-wide shadow-lg shadow-red-900/40 transition hover:bg-red-500">Pedir ahora</Link>
          <Link href="/carta" className="rounded-full border-2 border-white px-8 py-4 text-center text-lg font-extrabold uppercase tracking-wide transition hover:bg-white hover:text-black">Ver la carta</Link>
        </div>
      </div>
    </section>
  );
}

function Promos({ site }: { site: SiteInfo }) {
  if (!site.promos.length) return null;
  const wideFirst = site.promos.length % 2 === 1;
  return (
    <section id="promos" className="scroll-mt-20 bg-white py-14 sm:py-20">
      <div className="mx-auto max-w-6xl px-4">
        <h2 className="text-center text-4xl font-black uppercase tracking-tight sm:text-5xl">Promociones</h2>
        <div className="mt-10 grid gap-6 md:grid-cols-2">
          {site.promos.map((p, i) => {
            const wide = i === 0 && wideFirst;
            return (
              <article key={i} className={`group overflow-hidden rounded-3xl bg-stone-900 text-white shadow-xl ${wide ? "md:col-span-2 md:grid md:grid-cols-2" : ""}`}>
                <div className={`overflow-hidden bg-stone-800 ${wide ? "aspect-[4/3] md:aspect-auto md:h-full" : "aspect-[16/10]"}`}>
                  {p.image
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={p.image} alt="" loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
                    : <div className="h-full w-full bg-[radial-gradient(circle_at_30%_30%,#dc2626,#450a0a)]" />}
                </div>
                <div className="flex flex-col justify-center p-6 sm:p-8">
                  <h3 className="text-3xl font-black uppercase leading-none tracking-tight">{p.title}</h3>
                  {p.text && <p className="mt-3 text-stone-300">{p.text}</p>}
                  {p.button && (
                    <Link href={p.link || "/pedir"} className="mt-6 w-fit rounded-full bg-red-600 px-6 py-3 font-extrabold uppercase tracking-wide transition hover:bg-red-500">{p.button}</Link>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function Categories({ menu }: { menu: PosMenu | null }) {
  if (!menu?.categories.length) return null;
  const cats = menu.categories.map((c) => {
    const items = menu.products.filter((p) => p.category_id === c.id);
    return { ...c, count: items.length, image: items.find((p) => p.image_url)?.image_url ?? null, from: Math.min(...items.map((p) => p.price)) };
  });
  return (
    <section className="py-14 sm:py-20">
      <div className="mx-auto max-w-6xl px-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 className="text-4xl font-black uppercase tracking-tight sm:text-5xl">Nuestra carta</h2>
          <Link href="/carta" className="font-extrabold uppercase tracking-wide text-red-600 hover:underline">Ver carta completa →</Link>
        </div>
        <ul className="mt-8 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
          {cats.map((c) => (
            <li key={c.id}>
              <Link href={`/carta#c-${c.id}`} className="group relative block aspect-square overflow-hidden rounded-2xl bg-stone-900 text-white shadow-md">
                {c.image
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={c.image} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-110" />
                  : <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,#b91c1c,#1c1917_70%)]" />}
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-3 sm:p-4">
                  <p className="text-lg font-black uppercase leading-tight tracking-tight sm:text-xl">{c.name}</p>
                  <p className="text-xs text-stone-300 sm:text-sm">{c.count} {c.count === 1 ? "plato" : "platos"} · desde {clp(c.from)}</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function OrderBand({ cfg }: { cfg: WebStoreConfig | null }) {
  const perks = [
    cfg?.delivery && { icon: "🛵", title: "Delivery", text: cfg.etaDelivery ? `Llega en ${cfg.etaDelivery}` : "A tu puerta" },
    cfg?.pickup && { icon: "🛍️", title: "Retiro en local", text: cfg.etaPickup ? `Listo en ${cfg.etaPickup}` : "Sin esperas" },
    cfg?.online && { icon: "💳", title: "Pago online", text: "Débito, crédito o prepago" },
    { icon: "📱", title: "Sigue tu pedido", text: "En vivo desde el celular" },
  ].filter(Boolean) as { icon: string; title: string; text: string }[];
  return (
    <section className="bg-red-600 text-white">
      <div className="mx-auto grid max-w-6xl gap-8 px-6 py-14 lg:grid-cols-[1fr_1.4fr] lg:items-center">
        <div>
          <h2 className="text-4xl font-black uppercase leading-none tracking-tight sm:text-5xl">Pide online,<br />sin complicaciones</h2>
          <Link href="/pedir" className="mt-6 inline-block rounded-full bg-black px-8 py-4 text-lg font-extrabold uppercase tracking-wide transition hover:bg-stone-900">Empezar pedido</Link>
        </div>
        <ul className="grid grid-cols-2 gap-3">
          {perks.map((p) => (
            <li key={p.title} className="rounded-2xl bg-white/10 p-4 backdrop-blur">
              <p className="text-3xl" aria-hidden>{p.icon}</p>
              <p className="mt-2 font-extrabold uppercase">{p.title}</p>
              <p className="text-sm text-red-100">{p.text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Local({ site }: { site: SiteInfo }) {
  const wa = site.whatsapp.replace(/\D/g, "");
  if (!site.address && !site.hours && !site.phone && !wa && !site.about) return null;
  const map = site.address ? `https://www.google.com/maps?q=${encodeURIComponent(site.address)}&output=embed` : null;
  return (
    <section id="local" className="scroll-mt-20 bg-white py-14 sm:py-20">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 lg:grid-cols-2">
        <div>
          <h2 className="text-4xl font-black uppercase tracking-tight sm:text-5xl">Visítanos</h2>
          {site.about && <p className="mt-4 whitespace-pre-line text-lg text-stone-700">{site.about}</p>}
          <dl className="mt-6 space-y-5">
            {site.address && (
              <div>
                <dt className="text-sm font-extrabold uppercase tracking-wide text-red-600">Dirección</dt>
                <dd className="mt-1 text-lg">{site.address} · <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(site.address)}`} target="_blank" rel="noopener" className="font-semibold text-red-600 underline">Cómo llegar</a></dd>
              </div>
            )}
            {site.hours && <div><dt className="text-sm font-extrabold uppercase tracking-wide text-red-600">Horario</dt><dd className="mt-1 whitespace-pre-line text-lg">{site.hours}</dd></div>}
            {(site.phone || wa) && (
              <div id="contacto" className="scroll-mt-24">
                <dt className="text-sm font-extrabold uppercase tracking-wide text-red-600">Contacto</dt>
                <dd className="mt-2 flex flex-wrap gap-2">
                  {wa && <a href={`https://wa.me/${wa}`} target="_blank" rel="noopener" className="rounded-full bg-emerald-600 px-5 py-2.5 font-bold text-white hover:bg-emerald-500">WhatsApp</a>}
                  {site.phone && <a href={`tel:${site.phone.replace(/[^\d+]/g, "")}`} className="rounded-full border-2 border-stone-900 px-5 py-2 font-bold hover:bg-stone-900 hover:text-white">Llamar {site.phone}</a>}
                </dd>
              </div>
            )}
          </dl>
        </div>
        {map && <iframe src={map} title="Mapa" loading="lazy" className="h-80 w-full rounded-3xl border-0 shadow-lg lg:h-full lg:min-h-[420px]" />}
      </div>
    </section>
  );
}
