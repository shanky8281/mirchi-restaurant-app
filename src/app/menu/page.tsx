import { Suspense } from "react";
import { connection } from "next/server";
import { getSupabase, clp } from "@/lib/supabase";

type Product = {
  id: string; name: string; description: string | null; image_url: string | null;
  product_prices: { price: number; available: boolean; menus: { name: string } | null }[];
  product_categories: { categories: { id: string; name: string; sort_index: number } | null }[];
};

export default function MenuPage() {
  return (
    <Suspense fallback={<p>Cargando menú…</p>}>
      <MenuList />
    </Suspense>
  );
}

async function MenuList() {
  await connection();
  const db = getSupabase();
  if (!db) return <NotConnected />;

  const { data, error } = await db
    .from("products")
    .select("id, name, description, image_url, product_prices(price, available, menus(name)), product_categories(categories(id, name, sort_index))")
    .eq("active", true)
    .order("sort_index");
  if (error) return <p className="text-red-700">Error al cargar el menú: {error.message}</p>;

  const products = (data ?? []) as unknown as Product[];
  const groups = new Map<string, { name: string; sort: number; items: Product[] }>();
  for (const p of products) {
    const c = p.product_categories[0]?.categories ?? { id: "none", name: "Sin categoría", sort_index: 999 };
    if (!groups.has(c.id)) groups.set(c.id, { name: c.name, sort: c.sort_index, items: [] });
    groups.get(c.id)!.items.push(p);
  }

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold">Menú ({products.length} productos)</h1>
      {[...groups.values()].sort((a, b) => a.sort - b.sort).map((g) => (
        <section key={g.name}>
          <h2 className="mb-3 text-lg font-semibold">{g.name}</h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {g.items.map((p) => (
              <li key={p.id} className="flex gap-3 rounded-lg bg-white p-3 shadow-sm">
                {p.image_url && <img src={p.image_url} alt="" className="h-16 w-16 rounded object-cover" />}
                <div className="min-w-0">
                  <p className="font-medium">{p.name}</p>
                  <p className="text-xs text-stone-500 line-clamp-2">{p.description}</p>
                  <p className="mt-1 text-xs">
                    {p.product_prices.map((pp) => `${pp.menus?.name ?? "?"}: ${clp(pp.price)}`).join(" · ")}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function NotConnected() {
  return (
    <div className="rounded-xl bg-white p-6 shadow-sm">
      <h1 className="text-xl font-bold">Base de datos no conectada</h1>
      <p className="mt-2 text-sm text-stone-600">
        Copia <code>.env.example</code> a <code>.env.local</code>, agrega las claves de Supabase y ejecuta el importador de Justo (ver README).
      </p>
    </div>
  );
}
