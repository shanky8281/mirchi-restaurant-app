import { getT } from "@/lib/lang";
import Link from "next/link";
import type { PosMenu } from "@/lib/pos";
import { socialLinks, type SiteInfo } from "@/lib/site";
import type { WebStoreConfig } from "@/lib/webstore";
import { openState, rangesOn, rangesText, type ShopHours } from "@/lib/hours-rules";
import { chileYmd } from "@/lib/time";
import { toHHMM } from "@/lib/schedule";
import { CLUB } from "@/lib/club-rules";
import { BRAND, SISTER } from "@/lib/brand";
import { SiteHeader } from "@/components/site/SiteHeader";
import { Icon } from "@/components/Icon";
import { SiteFooter } from "@/components/site/SiteFooter";

// Box colours (Shanky, 2026-12-29): ají yellow, leaf green and chili red on black
const BOX = "relative overflow-hidden rounded-3xl border border-stone-200 bg-card p-6 sm:p-7";
const YELLOW = "rounded-3xl bg-[#ffc400] p-6 text-black sm:p-7";
const GREEN = "rounded-3xl bg-[#1f8f4e] p-6 text-white sm:p-7";
const RED = "rounded-3xl bg-[#e5322d] p-6 text-white sm:p-7";
const RED_BTN = "btn bg-[#e5322d] text-white hover:bg-[#c92823]";
const LABEL = "text-sm font-medium opacity-80";

/** Folder of this restaurant's pictures (/brand or /brand/mirchi). */
const ASSETS = BRAND.logo.replace(/\/logo\.png$/, "");

/** "40-60 min" → "40'" for the big number in the box. */
const firstMinutes = (eta: string) => { const m = eta.match(/\d+/); return m ? `${m[0]}'` : ""; };

/** The page itself, from its data (also used by the preview with sample data). */
export async function HomeView({ site, cfg, menu, hours }: { site: SiteInfo; cfg: WebStoreConfig | null; menu: PosMenu | null; hours: ShopHours | null }) {
  const tr = await getT();
  const address = site.address || BRAND.address;
  const wa = site.whatsapp.replace(/\D/g, "");
  return (
    <div data-public className="-m-4 min-h-screen bg-page text-stone-900">
      <SiteHeader name={BRAND.name} delivery={!!cfg?.delivery} pickup={!!cfg?.pickup} open={!!cfg?.open} />
      <div className="mx-auto grid max-w-6xl grid-cols-2 gap-3 px-4 pb-16 pt-4 sm:gap-4 lg:grid-cols-4 lg:auto-rows-[minmax(170px,auto)]">
        {/* Name and the order button */}
        <section className={`${BOX} col-span-2 flex min-h-[320px] flex-col justify-between lg:row-span-2`}>
          <p className="eyebrow text-brand">{tr(BRAND.about)}</p>
          <h1 className="display my-6 text-7xl leading-[0.9] sm:text-8xl lg:text-9xl">{BRAND.name}</h1>
          <div className="flex flex-wrap gap-3">
            <Link href="/pedir" className={RED_BTN}><Icon name="bag" />{tr("Pedir ahora")}</Link>
            <Link href="/carta" className="btn border-stone-900 hover:bg-stone-900 hover:text-page">{tr("Ver la carta")}</Link>
          </div>
        </section>
        {cfg?.delivery && (
          <Link href="/pedir?modo=delivery" className={`${YELLOW} transition hover:brightness-105`}>
            <p className={LABEL}>{tr("Delivery")}</p>
            <p className="mt-2 font-[family-name:var(--font-body)] text-6xl font-bold">{firstMinutes(cfg.etaDelivery)}</p>
            <p>{cfg.etaDelivery ? tr("Llega en {0}", cfg.etaDelivery) : tr("A tu puerta")}</p>
          </Link>
        )}
        {cfg?.pickup && (
          <Link href="/pedir?modo=retiro" className={`${GREEN} transition hover:brightness-110`}>
            <p className={LABEL}>{tr("Retiro en local")}</p>
            <p className="mt-2 text-6xl font-bold">{firstMinutes(cfg.etaPickup)}</p>
            <p>{cfg.etaPickup ? tr("Listo en {0}", cfg.etaPickup) : tr("Sin esperas")}</p>
          </Link>
        )}
        <MenuBox menu={menu} />
        <Link href="/pedir/club" className={`${RED} transition hover:brightness-110`}>
          <p className={LABEL}>{CLUB.name}</p>
          <p className="display mt-3 text-3xl leading-tight sm:text-4xl">{tr("Suma {0}", CLUB.points)}</p>
        </Link>
        <Link href="/pedir/reservar" className={`${BOX} transition hover:border-brand`}>
          <p className={LABEL}>{tr("Reservas")}</p>
          <p className="display mt-3 text-3xl leading-tight sm:text-4xl">{tr("Tu mesa")} ↗</p>
        </Link>
        <a href={SISTER.url} className={`${BOX} col-span-2 transition hover:border-brand`}>
          <p className={LABEL}>{tr("Del mismo grupo")}</p>
          <p className="display mt-3 text-3xl leading-tight sm:text-4xl">{SISTER.name} — {tr(SISTER.about).toLowerCase()} ↗</p>
        </a>
        {(wa || site.phone) && (
          <div id="contacto" className={`${BOX} col-span-2 scroll-mt-24 lg:col-span-4`}>
            <p className={LABEL}>{tr("Contacto")}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {wa && <a href={`https://wa.me/${wa}`} target="_blank" rel="noopener" className="btn bg-[#1f8f4e] text-white hover:brightness-110">{tr("WhatsApp")}</a>}
              {site.phone && <a href={`tel:${site.phone.replace(/[^\d+]/g, "")}`} className="btn border-stone-900 hover:bg-stone-900 hover:text-page">{tr("Llamar {0}", site.phone)}</a>}
            </div>
          </div>
        )}
        <Promos site={site} />
      </div>
      <Location address={address} hours={hours} text={site.hours} />
      <SiteFooter name={BRAND.name} links={socialLinks(site)} address={address} />
    </div>
  );
}

/** Static street map, full height, with address and hours floating on it (Shanky, 2026-12-29). */
async function Location({ address, hours, text }: { address: string; hours: ShopHours | null; text: string }) {
  const tr = await getT();
  const directions = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`;
  const today = hours ? rangesOn(hours, chileYmd()) : [];
  const state = hours ? openState(hours) : null;
  const next = state?.next;
  return (
    <section id="local" className="relative h-[100svh] min-h-[560px] scroll-mt-16 overflow-hidden bg-card">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`${ASSETS}/mapa-oscuro.webp`} alt="" className="absolute inset-0 h-full w-full object-cover light:hidden" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`${ASSETS}/mapa-claro.webp`} alt="" className="absolute inset-0 hidden h-full w-full object-cover light:block" />
      <p className="absolute bottom-1 right-2 text-[10px] text-stone-500">© OpenStreetMap</p>
      <div className="relative mx-auto flex h-full max-w-6xl items-end px-4 pb-8 lg:items-center lg:pb-0">
        <div className="w-full max-w-sm rounded-3xl border border-stone-200 bg-page/95 p-6 shadow-2xl backdrop-blur sm:p-7">
          <p className={LABEL}>{tr("Local y horario")}</p>
          <p className="display mt-2 text-2xl leading-snug sm:text-3xl">{address}</p>
          <a href={directions} target="_blank" rel="noopener" className={`${RED_BTN} mt-4`}>{tr("Cómo llegar")} ↗</a>
          {state ? (
            <div className="mt-6 border-t border-stone-200 pt-5">
              <p className={`${LABEL} flex items-center gap-2`}>
                <span aria-hidden className={`inline-block h-2.5 w-2.5 rounded-full ${state.open ? "bg-[#3ccf6e]" : "bg-[#e5322d]"}`} />
                {state.open ? tr("Abierto ahora") : tr("Cerrado ahora")}
              </p>
              <p className="mt-1 text-3xl font-bold">{today.length ? rangesText(today, tr.lang) : tr("Hoy cerrado")}</p>
              {!state.open && next && <p className="mt-1 text-stone-600">{next.inDays === 0 ? tr("Abre hoy a las {0}", toHHMM(next.minute)) : next.inDays === 1 ? tr("Abre mañana a las {0}", toHHMM(next.minute)) : tr("Abre el {0} a las {1}", next.day.slice(8, 10) + "/" + next.day.slice(5, 7), toHHMM(next.minute))}</p>}
            </div>
          ) : null}
          {text && (
            <details className="mt-3" open={!state}>
              <summary className="cursor-pointer text-sm font-semibold text-brand">{tr("Ver todos los horarios")}</summary>
              <p className="mt-2 whitespace-pre-line text-stone-700">{text}</p>
            </details>
          )}
        </div>
      </div>
    </section>
  );
}

async function MenuBox({ menu }: { menu: PosMenu | null }) {
  const tr = await getT();
  if (!menu?.categories.length) return null;
  const cats = menu.categories.map((c) => ({ ...c, count: menu.products.filter((p) => p.category_id === c.id).length }));
  return (
    <div className={`${BOX} col-span-2 lg:row-span-2`}>
      <div className="flex items-baseline justify-between">
        <p className={LABEL}>{tr("La carta")}</p>
        <Link href="/carta" className="text-sm font-semibold text-brand">{tr("Ver carta completa →")}</Link>
      </div>
      <ul className="mt-3 max-h-[300px] overflow-y-auto">
        {cats.map((c) => (
          <li key={c.id}>
            <Link href={`/carta#c-${c.id}`} className="flex justify-between gap-3 border-b border-stone-200 py-2.5 text-lg font-semibold hover:text-brand">
              <span>{c.name}</span><span className="font-normal text-stone-600">{c.count}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

async function Promos({ site }: { site: SiteInfo }) {
  const tr = await getT();
  if (!site.promos.length) return null;
  return (
    <section id="promos" className="col-span-2 scroll-mt-24 lg:col-span-4">
      <h2 className="display mb-3 mt-6 text-4xl sm:text-5xl">{tr("Promociones")}</h2>
      <div className="grid gap-3 sm:gap-4 md:grid-cols-2 lg:grid-cols-3">
        {site.promos.map((p, i) => (
          <Link key={i} href={p.link || "/pedir"} className={`${BOX} group flex gap-4 transition hover:border-brand`}>
            {p.image && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.image} alt="" loading="lazy" className="h-24 w-24 shrink-0 rounded-2xl object-cover" />
            )}
            <span className="min-w-0">
              <span className="display block text-2xl leading-tight">{tr(p.title)}</span>
              {p.text && <span className="mt-1 block text-sm text-stone-700">{tr(p.text)}</span>}
              {p.button && <span className="mt-2 block text-sm font-semibold text-brand">{tr(p.button)} →</span>}
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
