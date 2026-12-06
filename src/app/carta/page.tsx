import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { getDb, clp } from "@/lib/db";
import { getMenuRoles, getPosMenu } from "@/lib/pos";
import { BRAND } from "@/lib/brand";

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
  const menu = await getPosMenu(delivery, "delivery");

  return (
    <div className="-m-4 min-h-screen bg-white">
      <div className="bg-black py-6 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={BRAND.logo} alt={BRAND.name} className="mx-auto h-36 w-36 object-contain" />
      </div>
      <nav className="sticky top-0 z-10 border-b border-stone-200 bg-white/95 backdrop-blur"><div className="no-scrollbar mx-auto flex max-w-3xl gap-2 overflow-x-auto px-4 py-3">
        {menu.categories.map((c) => (
          <a key={c.id} href={`#c-${c.id}`} className="whitespace-nowrap rounded-full border border-stone-200 px-4 py-1.5 text-sm font-medium text-stone-700 hover:border-red-400">{c.name}</a>
        ))}
      </div></nav>
      <div className="mx-auto max-w-3xl space-y-10 px-4 py-6">
        {menu.categories.map((c) => (
          <section key={c.id} id={`c-${c.id}`} className="scroll-mt-20">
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
  );
}
