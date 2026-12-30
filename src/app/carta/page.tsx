import { getT } from "@/lib/lang";
import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { getDb, clp } from "@/lib/db";
import { getMenuRoles, getPosMenu } from "@/lib/pos";
import { BRAND, WEBSITE_ICONS } from "@/lib/brand";
import { getWebStoreConfig } from "@/lib/webstore";
import { getSiteInfo, socialLinks } from "@/lib/site";
import { SiteHeader } from "@/components/site/SiteHeader";
import { SiteFooter } from "@/components/site/SiteFooter";
import { ChipScroller } from "@/components/site/ChipScroller";
import { CategorySidebar } from "@/components/site/CategorySidebar";
import { LangSwitch } from "@/components/Lang";
import Link from "next/link";

export const metadata: Metadata = { ...WEBSITE_ICONS, title: `Carta · ${BRAND.name}` };

/** Public menu for customers: Delivery price list, only categories open right now for delivery.
 * /carta?mesa=4 (from the QR code on the table, src/app/qr) shows the price list of the tables instead. */
export default async function CartaPage(props: PageProps<"/carta">) {
  const tr = await getT();
  return (
    <Suspense fallback={<p className="p-6 text-center text-stone-500">{tr("Cargando carta…")}</p>}>
      <Carta {...props} />
    </Suspense>
  );
}

async function Carta({ searchParams }: PageProps<"/carta">) {
  const tr = await getT();
  await connection();
  if (!getDb()) return <p className="p-6 text-center text-stone-500">{tr("Carta no disponible.")}</p>;
  const { mesa: table } = await searchParams;
  const atTable = table !== undefined;
  const roles = await getMenuRoles();
  const list = atTable ? roles.mesa : roles.delivery;
  if (!list) return <p className="p-6 text-center text-stone-500">{tr("Carta no disponible.")}</p>;
  const [menu, cfg, site] = await Promise.all([getPosMenu(list, atTable ? "mesa" : "delivery", tr.lang), getWebStoreConfig(), getSiteInfo()]);

  return (
    <div data-public className="-m-4 min-h-screen bg-page">
      {atTable ? (
        <header className="sticky top-0 z-40 border-b border-stone-200 bg-page">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:h-20">
            <Link href={typeof table === "string" && table ? `/qr?mesa=${encodeURIComponent(table)}` : "/qr"} className="py-3 font-semibold">← {BRAND.name}</Link>
            <LangSwitch />
          </div>
        </header>
      ) : <SiteHeader name={BRAND.name} delivery={cfg.delivery} pickup={cfg.pickup} open={cfg.open} />}
      <div className="border-b border-stone-200 bg-page px-6 py-8 text-center">
        <p className="eyebrow">{BRAND.about}</p>
        <h1 className="display mt-3 text-4xl sm:text-6xl">{tr("Nuestra")}{" "}<span className="text-brand">{tr("carta")}</span></h1>
        <p className="mt-2 text-stone-700">{atTable ? tr("Precios en el local.") : tr("Precios para retiro y delivery.")}</p>
        {cfg.open && !atTable && <Link href="/pedir" className="btn btn-main mt-7">{tr("Pedir ahora")}</Link>}
      </div>
      <nav className="sticky top-16 z-10 sm:top-20 lg:hidden border-b border-stone-200 bg-page/95 backdrop-blur"><ChipScroller>
        {menu.categories.map((c) => (
          <a key={c.id} href={`#c-${c.id}`} draggable={false} className="whitespace-nowrap rounded-xl border border-stone-200 px-4 py-1.5 text-sm font-medium text-stone-700 hover:border-brand">{c.name}</a>
        ))}
      </ChipScroller></nav>
      <div className="mx-auto max-w-6xl gap-8 px-4 py-6 lg:grid lg:grid-cols-[250px_minmax(0,1fr)]">
      <CategorySidebar className="sticky top-24 self-start" cats={menu.categories.map((c) => ({ id: c.id, name: c.name, count: menu.products.filter((p) => p.category_id === c.id).length }))} />
      <div className="min-w-0 max-w-3xl space-y-10">
        {menu.categories.map((c) => (
          <section key={c.id} id={`c-${c.id}`} className="scroll-mt-36 lg:scroll-mt-24">
            <h2 className="display mb-3 text-3xl text-stone-900">{c.name}</h2>
            <ul className="divide-y divide-stone-100">
              {menu.products.filter((p) => p.category_id === c.id).map((p) => (
                <li key={p.id} className="flex gap-4 py-4">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-stone-900">{p.name}</p>
                    {p.description && <p className="mt-1 line-clamp-3 text-sm text-stone-500">{p.description}</p>}
                    <p className="mt-2 font-semibold text-brand">{clp(p.price)}</p>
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
        {menu.categories.length === 0 && <p className="py-10 text-center text-stone-500">{tr("No hay productos disponibles en este horario.")}</p>}
      </div>
      </div>
      <SiteFooter name={BRAND.name} links={socialLinks(site)} address={site.address} />
    </div>
  );
}
