import { getT } from "@/lib/lang";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { getMenuRoles, getPosMenu, type PosMenu } from "@/lib/pos";
import { getSiteInfo, socialLinks, type SiteInfo } from "@/lib/site";
import { getWebStoreConfig, type WebStoreConfig } from "@/lib/webstore";
import { BRAND, WEBSITE_ICONS } from "@/lib/brand";
import { clp } from "@/lib/money";
import { SiteHeader } from "@/components/site/SiteHeader";
import { Icon, TwoTone, type IconName } from "@/components/Icon";
import { SiteFooter } from "@/components/site/SiteFooter";

export const metadata: Metadata = { ...WEBSITE_ICONS,
  title: `${BRAND.name} · Pide online`,
  description: `${BRAND.name}: pide online para retiro o delivery, o mira nuestra carta.`,
};

/** Home page of the public website (casaji.cl shows this at "/"). */
export default function InicioPage() {
  return (
    <Suspense fallback={<div data-public className="-m-4 min-h-screen bg-page" />}>
      <Inicio />
    </Suspense>
  );
}

const EMPTY_SITE: SiteInfo = { heroTitle: BRAND.name, tagline: "", heroImage: "", about: "", hours: "", phone: "", whatsapp: "", instagram: "", facebook: "", tiktok: "", address: "", promos: [] };

async function Inicio() {
  const tr = await getT();
  await connection();
  const ok = !!getDb();
  const [site, cfg, roles] = await Promise.all([
    ok ? getSiteInfo(tr.lang).catch(() => EMPTY_SITE) : EMPTY_SITE,
    ok ? getWebStoreConfig().catch(() => null) : null,
    ok ? getMenuRoles().catch(() => null) : null,
  ]);
  const menu = roles?.delivery ? await getPosMenu(roles.delivery, "delivery", tr.lang).catch(() => null) : null;
  return (
    <div data-public className="-m-4 min-h-screen bg-page text-stone-900">
      <SiteHeader name={BRAND.name} delivery={!!cfg?.delivery} pickup={!!cfg?.pickup} open={!!cfg?.open} />
      <Hero site={site} menu={menu} />
      <Promos site={site} />
      <Categories menu={menu} />
      <OrderBand cfg={cfg} />
      <Local site={site} />
      <SiteFooter name={BRAND.name} links={socialLinks(site)} address={site.address} />
    </div>
  );
}

async function Hero({ site, menu }: { site: SiteInfo; menu: PosMenu | null }) {
  const tr = await getT();
  const image = site.heroImage || menu?.products.find((p) => p.image_url)?.image_url || "";
  return (
    <section className="relative isolate flex min-h-[50svh] items-center on-dark overflow-hidden bg-black text-white sm:min-h-[480px]">
      {image
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={image} alt="" className="absolute inset-0 -z-10 h-full w-full object-cover" />
        : <div aria-hidden className="bg-card absolute inset-0 -z-10" />}
      <div aria-hidden className="absolute inset-0 -z-10 bg-black/70" />
      <div className="mx-auto w-full max-w-5xl px-6 py-20 text-center">
        <p className="eyebrow">
          {BRAND.about}
        </p>
        <h1 className="display mt-5 text-balance text-4xl leading-tight sm:text-7xl"><TwoTone text={site.heroTitle} /></h1>
        {site.tagline && <p className="mx-auto mt-6 max-w-lg text-lg leading-relaxed text-neutral-200">{site.tagline}</p>}
        <div className="mt-10 flex flex-col justify-center gap-3 sm:flex-row">
          <Link href="/pedir" className="btn btn-main px-10"><Icon name="bag" />{tr("Pedir ahora")}</Link>
          <Link href="/carta" className="btn btn-line px-10">{tr("Ver la carta")}</Link>
        </div>
      </div>
    </section>
  );
}

async function Promos({ site }: { site: SiteInfo }) {
  const tr = await getT();
  if (!site.promos.length) return null;
  const wideFirst = site.promos.length % 2 === 1;
  return (
    <section id="promos" className="scroll-mt-20 bg-stone-50 py-16 sm:py-24">
      <div className="mx-auto max-w-6xl px-4">
        <h2 className="display text-center text-4xl sm:text-6xl">{tr("Promociones")}</h2>
        <div className="mt-10 grid gap-6 md:grid-cols-2">
          {site.promos.map((p, i) => {
            const wide = i === 0 && wideFirst;
            return (
              <article key={i} className={`group overflow-hidden rounded-3xl bg-page text-stone-900 ${wide ? "md:col-span-2 md:grid md:grid-cols-2" : ""}`}>
                <div className={`overflow-hidden bg-card ${wide ? "aspect-[4/3] md:aspect-auto md:h-full" : "aspect-[16/10]"}`}>
                  {p.image
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={p.image} alt="" loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
                    : <div className="bg-card h-full w-full" />}
                </div>
                <div className="flex flex-col justify-center p-6 sm:p-8">
                  <h3 className="display text-4xl leading-tight">{tr(p.title)}</h3>
                  {p.text && <p className="mt-3 text-stone-700">{tr(p.text)}</p>}
                  {p.button && (
                    <Link href={p.link || "/pedir"} className="btn btn-line mt-6 w-fit">{tr(p.button)}</Link>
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

async function Categories({ menu }: { menu: PosMenu | null }) {
  const tr = await getT();
  if (!menu?.categories.length) return null;
  const cats = menu.categories.map((c) => {
    const items = menu.products.filter((p) => p.category_id === c.id);
    return { ...c, count: items.length, image: items.find((p) => p.image_url)?.image_url ?? null, from: Math.min(...items.map((p) => p.price)) };
  });
  return (
    <section className="bg-page py-16 sm:py-24">
      <div className="mx-auto max-w-6xl px-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 className="display text-4xl sm:text-6xl">{tr("Nuestra")}{" "}<span className="text-brand">{tr("carta")}</span></h2>
          <Link href="/carta" className="text-xs font-semibold uppercase tracking-[0.12em] text-brand hover:text-brand">{tr("Ver carta completa →")}</Link>
        </div>
        <ul className="mt-8 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
          {cats.map((c) => (
            <li key={c.id}>
              <Link href={`/carta#c-${c.id}`} className="group relative block aspect-square overflow-hidden rounded-xl bg-card text-white">
                {c.image
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={c.image} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-110" />
                  : <div className="bg-card absolute inset-0" />}
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-3 sm:p-4">
                  <p className="display text-xl leading-tight sm:text-2xl">{c.name}</p>
                  <p className="text-xs text-neutral-300 sm:text-sm">{tr("{0} {1} · desde {2}", c.count, c.count === 1 ? tr("plato") : tr("platos"), clp(c.from))}</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

async function OrderBand({ cfg }: { cfg: WebStoreConfig | null }) {
  const tr = await getT();
  const perks = [
    cfg?.delivery && { icon: "delivery", title: tr("Delivery"), text: cfg.etaDelivery ? tr("Llega en {0}", cfg.etaDelivery) : tr("A tu puerta") },
    cfg?.pickup && { icon: "bag", title: tr("Retiro en local"), text: cfg.etaPickup ? tr("Listo en {0}", cfg.etaPickup) : tr("Sin esperas") },
    cfg?.online && { icon: "card", title: tr("Pago online"), text: tr("Débito, crédito o prepago") },
    { icon: "phone", title: tr("Sigue tu pedido"), text: tr("En vivo desde el celular") },
  ].filter(Boolean) as { icon: IconName; title: string; text: string }[];
  return (
    <section className="bg-brand text-black">
      <div className="mx-auto grid max-w-6xl gap-8 px-6 py-14 lg:grid-cols-[1fr_1.4fr] lg:items-center">
        <div>
          <h2 className="display text-4xl leading-tight sm:text-6xl">{tr("Pide online,")}<br />{tr("sin complicaciones")}</h2>
          <Link href="/pedir" className="btn mt-8 bg-black text-white hover:bg-neutral-800">{tr("Empezar pedido")}</Link>
        </div>
        <ul className="grid grid-cols-2 gap-3">
          {perks.map((p) => (
            <li key={p.title} className="border-t-2 border-black pt-4">
              <Icon name={p.icon} className="h-6 w-6" />
              <p className="mt-3 font-semibold">{tr(p.title)}</p>
              <p className="text-sm text-black/70">{tr(p.text)}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

async function Local({ site }: { site: SiteInfo }) {
  const tr = await getT();
  const wa = site.whatsapp.replace(/\D/g, "");
  if (!site.address && !site.hours && !site.phone && !wa && !site.about) return null;
  const map = site.address ? `https://www.google.com/maps?q=${encodeURIComponent(site.address)}&output=embed` : null;
  return (
    <section id="local" className="scroll-mt-20 bg-stone-50 py-16 sm:py-24">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 lg:grid-cols-2">
        <div>
          <h2 className="display text-4xl sm:text-6xl">{tr("Visítanos")}</h2>
          {site.about && <p className="mt-4 whitespace-pre-line text-lg text-stone-700">{site.about}</p>}
          <dl className="mt-6 space-y-5">
            {site.address && (
              <div>
                <dt className="eyebrow text-brand">{tr("Dirección")}</dt>
                <dd className="mt-1 text-lg">{site.address} · <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(site.address)}`} target="_blank" rel="noopener" className="font-semibold text-brand underline">{tr("Cómo llegar")}</a></dd>
              </div>
            )}
            {site.hours && <div><dt className="eyebrow text-brand">{tr("Horario")}</dt><dd className="mt-1 whitespace-pre-line text-lg">{site.hours}</dd></div>}
            {(site.phone || wa) && (
              <div id="contacto" className="scroll-mt-24">
                <dt className="eyebrow text-brand">{tr("Contacto")}</dt>
                <dd className="mt-2 flex flex-wrap gap-2">
                  {wa && <a href={`https://wa.me/${wa}`} target="_blank" rel="noopener" className="btn btn-main">{tr("WhatsApp")}</a>}
                  {site.phone && <a href={`tel:${site.phone.replace(/[^\d+]/g, "")}`} className="btn border-stone-900 hover:bg-stone-900 hover:text-page">{tr("Llamar {0}", site.phone)}</a>}
                </dd>
              </div>
            )}
          </dl>
        </div>
        {map && <iframe src={map} title={tr("Mapa")} loading="lazy" className="h-80 w-full rounded-3xl border-0 lg:h-full lg:min-h-[420px]" />}
      </div>
    </section>
  );
}
