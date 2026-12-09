import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { getDb, clp } from "@/lib/db";
import { getMenuRoles, getPosMenu } from "@/lib/pos";
import { BRAND } from "@/lib/brand";
import { getWebStoreConfig } from "@/lib/webstore";
import { getSiteInfo, socialLinks } from "@/lib/site";
import { SiteHeader } from "@/components/site/SiteHeader";
import { SiteFooter } from "@/components/site/SiteFooter";
import { ChipScroller } from "@/components/site/ChipScroller";
import { CategorySidebar } from "@/components/site/CategorySidebar";
import Link from "next/link";

export const metadata: Metadata = { title: `Carta · ${BRAND.name}` };

/** Public menu for customers: Delivery price list, only categories open right now for delivery. */
export default function CartaPage() {
  return (
    <Suspense fallback={<p className="p-6 text-center text-stone-500">Cargando carta…</p>}>
      <Carta />
    </Suspense>
  );
}

async function Carta() {
  await connection();
  if (!getDb()) return <p className="p-6 text-center text-stone-500">Carta no disponible.</p>;
  const { delivery } = await getMenuRoles();
  if (!delivery) return <p className="p-6 text-center text-stone-500">Carta no disponible.</p>;
  const [menu, cfg, site] = await Promise.all([getPosMenu(delivery, "delivery"), getWebStoreConfig(), getSiteInfo()]);

  return (
    <div data-public className="-m-4 min-h-screen bg-white">
      <SiteHeader logo={BRAND.logoWide} name={BRAND.name} delivery={cfg.delivery} pickup={cfg.pickup} open={cfg.open} />
      <div className="bg-stone-900 px-6 py-10 text-center text-white">
        <h1 className="text-4xl font-black uppercase tracking-tight sm:text-5xl">Nuestra carta</h1>
        <p className="mt-2 text-stone-300">Precios para retiro y delivery.</p>
        {cfg.open && <Link href="/pedir" className="mt-5 inline-block rounded-full bg-red-600 px-7 py-3 font-extrabold uppercase tracking-wide hover:bg-red-500">Pedir ahora</Link>}
      </div>
      <nav className="sticky top-16 z-10 sm:top-20 lg:hidden border-b border-stone-200 bg-white/95 backdrop-blur"><ChipScroller>
        {menu.categories.map((c) => (
          <a key={c.id} href={`#c-${c.id}`} draggable={false} className="whitespace-nowrap rounded-full border border-stone-200 px-4 py-1.5 text-sm font-medium text-stone-700 hover:border-red-400">{c.name}</a>
        ))}
      </ChipScroller></nav>
      <div className="mx-auto max-w-6xl gap-8 px-4 py-6 lg:grid lg:grid-cols-[250px_minmax(0,1fr)]">
      <CategorySidebar className="sticky top-24 self-start" cats={menu.categories.map((c) => ({ id: c.id, name: c.name, count: menu.products.filter((p) => p.category_id === c.id).length }))} />
      <div className="min-w-0 max-w-3xl space-y-10">
        {menu.categories.map((c) => (
          <section key={c.id} id={`c-${c.id}`} className="scroll-mt-36 lg:scroll-mt-24">
            <h2 className="mb-3 text-xl font-bold text-stone-900">{c.name}</h2>
            <ul className="divide-y divide-stone-100">
              {menu.products.filter((p) => p.category_id === c.id).map((p) => (
                <li key={p.id} className="flex gap-4 py-4">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-stone-900">{p.name}</p>
                    {p.description && <p className="mt-1 line-clamp-3 text-sm text-stone-500">{p.description}</p>}
                    <p className="mt-2 font-bold text-red-700">{clp(p.price)}</p>
                  </div>
                  {p.image_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.image_url} alt="" loading="lazy" className="h-24 w-24 shrink-0 rounded-xl object-cover" />
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
        {menu.categories.length === 0 && <p className="py-10 text-center text-stone-500">No hay productos disponibles en este horario.</p>}
      </div>
      </div>
      <SiteFooter name={BRAND.name} links={socialLinks(site)} address={site.address} />
    </div>
  );
}
