import { Suspense } from "react";
import { connection } from "next/server";
import type { RowDataPacket } from "mysql2";
import { getDb, clp } from "@/lib/db";
import { listMenus, getDineInMenuId } from "@/lib/pos";
import { setDineInMenu } from "../pos-actions";

type Row = RowDataPacket & {
  id: string; name: string; description: string | null; image_url: string | null;
  category: string | null; category_sort: number | null; prices: string | null;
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
  const db = getDb();
  if (!db) return <NotConnected />;

  let rows: Row[];
  try {
    [rows] = await db.query<Row[]>(`
      SELECT p.id, p.name, p.description, p.image_url,
             c.name AS category, c.sort_index AS category_sort,
             (SELECT GROUP_CONCAT(CONCAT(m.name, '|', pp.price) ORDER BY m.name SEPARATOR ';')
                FROM product_prices pp JOIN menus m ON m.id = pp.menu_id WHERE pp.product_id = p.id) AS prices
      FROM products p
      LEFT JOIN categories c ON c.id = (SELECT pc.category_id FROM product_categories pc WHERE pc.product_id = p.id LIMIT 1)
      WHERE p.active = 1
      ORDER BY c.sort_index, p.sort_index`);
  } catch (e) {
    return <p className="text-red-700">Error al cargar el menú: {(e as Error).message}</p>;
  }

  const groups = new Map<string, Row[]>();
  for (const r of rows) {
    const key = r.category ?? "Sin categoría";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(r);
  }

  const [menus, dineIn] = await Promise.all([listMenus(), getDineInMenuId()]);

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold">Menú ({rows.length} productos)</h1>
      {menus.length > 0 && (
        <div className="rounded-xl bg-white p-4 text-sm shadow-sm">
          <p className="font-semibold">Lista de precios para mesas</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {menus.map((m) => (
              <form key={m.id} action={setDineInMenu.bind(null, m.id)}>
                <button className={`rounded-full px-3 py-1 ${m.id === dineIn ? "bg-orange-700 text-white" : "bg-stone-100"}`}>{m.name}</button>
              </form>
            ))}
          </div>
        </div>
      )}
      {[...groups.entries()].map(([name, items]) => (
        <section key={name}>
          <h2 className="mb-3 text-lg font-semibold">{name}</h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((p) => (
              <li key={p.id} className="flex gap-3 rounded-lg bg-white p-3 shadow-sm">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {p.image_url && <img src={p.image_url} alt="" className="h-16 w-16 rounded object-cover" />}
                <div className="min-w-0">
                  <p className="font-medium">{p.name}</p>
                  <p className="text-xs text-stone-500 line-clamp-2">{p.description}</p>
                  <p className="mt-1 text-xs">
                    {(p.prices ?? "").split(";").filter(Boolean).map((s) => {
                      const [menu, price] = s.split("|");
                      return `${menu}: ${clp(Number(price))}`;
                    }).join(" · ")}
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
    <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
      <h1 className="text-xl font-bold text-stone-900">Base de datos no conectada</h1>
      <p className="mt-2 text-sm text-stone-600">
        Agrega <code>DATABASE_URL</code> con los datos de tu base MySQL de cPanel y ejecuta el importador de Justo (ver README).
      </p>
    </div>
  );
}
