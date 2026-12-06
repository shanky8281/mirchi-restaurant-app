import { Suspense } from "react";
import { connection } from "next/server";
import type { RowDataPacket } from "mysql2";
import { getDb, clp } from "@/lib/db";
import { listMenus, getMenuRoles, getSchedules, q } from "@/lib/pos";
import { NotConnected } from "@/components/NotConnected";
import { MenuRoles } from "./MenuRoles";
import { ScheduleEditor } from "./ScheduleEditor";

type Row = RowDataPacket & {
  id: string; name: string; description: string | null; category: string | null; prices: string | null;
};

export default function MenuPage() {
  return (
    <Suspense fallback={<p>Cargando menú…</p>}>
      <MenuAdmin />
    </Suspense>
  );
}

async function MenuAdmin() {
  await connection();
  const db = getDb();
  if (!db) return <NotConnected />;

  let menus, roles, schedules, categories, rows: Row[];
  try {
    [menus, roles, schedules, categories] = await Promise.all([
      listMenus(), getMenuRoles(), getSchedules(),
      q<{ id: string; name: string; products: number }>(`SELECT c.id, c.name, (SELECT COUNT(*) FROM product_categories pc WHERE pc.category_id=c.id) AS products
        FROM categories c ORDER BY c.sort_index, c.name`),
    ]);
    [rows] = await db.query<Row[]>(`
      SELECT p.id, p.name, p.description, c.name AS category,
             (SELECT GROUP_CONCAT(CONCAT(pp.menu_id, '|', pp.price, '|', pp.available) SEPARATOR ';') FROM product_prices pp WHERE pp.product_id = p.id) AS prices
      FROM products p
      LEFT JOIN categories c ON c.id = (SELECT pc.category_id FROM product_categories pc WHERE pc.product_id = p.id LIMIT 1)
      WHERE p.active = 1 AND c.id IS NOT NULL
      ORDER BY c.sort_index, p.sort_index`);
  } catch (e) {
    return <NotConnected message={(e as Error).message} />;
  }

  const shown = [roles.mesa, roles.delivery].filter(Boolean) as string[];
  const menuName = (id: string) => menus.find((m) => m.id === id)?.name ?? "?";
  const groups = new Map<string, Row[]>();
  for (const r of rows) {
    if (!groups.has(r.category!)) groups.set(r.category!, []);
    groups.get(r.category!)!.push(r);
  }
  const plain = (s: ReturnType<typeof schedules.get>) => (s ? { mode: s.mode, days: s.days, from_minute: s.from_minute, to_minute: s.to_minute } : null);

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold text-stone-900">Menú y precios</h1>

      <MenuRoles menus={menus.map((m) => ({ id: m.id, name: m.name }))} roles={roles} />

      <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <h2 className="font-semibold text-stone-900">Horarios por categoría</h2>
        <p className="mt-1 text-sm text-stone-500">Elige cuándo aparece cada categoría en las mesas y en la web/delivery. Hora de Chile.</p>
        <div className="mt-4 divide-y divide-stone-100">
          {categories.filter((c) => c.products > 0).map((c) => (
            <ScheduleEditor key={c.id} categoryId={c.id} name={c.name} count={c.products}
              mesa={plain(schedules.get(`${c.id}:mesa`))} delivery={plain(schedules.get(`${c.id}:delivery`))} />
          ))}
        </div>
      </section>

      <section className="space-y-6">
        <h2 className="font-semibold text-stone-900">Productos ({rows.length})</h2>
        {[...groups.entries()].map(([name, items]) => (
          <div key={name}>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-stone-500">{name}</h3>
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((p) => {
                const prices = new Map((p.prices ?? "").split(";").filter(Boolean).map((x) => { const [m, pr, av] = x.split("|"); return [m, { price: Number(pr), available: av === "1" }]; }));
                return (
                  <li key={p.id} className="rounded-xl border border-stone-200 bg-white p-3 text-sm">
                    <p className="font-medium text-stone-900">{p.name}</p>
                    <div className="mt-1 flex flex-wrap gap-x-3 text-xs">
                      {shown.map((m) => {
                        const v = prices.get(m);
                        return (
                          <span key={m} className={v?.available ? "text-stone-700" : "text-stone-400 line-through"}>
                            {m === roles.mesa ? "Mesa" : "Delivery"}: {v ? clp(v.price) : "—"}
                          </span>
                        );
                      })}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        {shown.length === 0 && <p className="text-sm text-stone-500">Elige arriba qué lista de precios usan las mesas y la web.</p>}
        <p className="text-xs text-stone-400">Listas: {shown.map(menuName).join(" · ")}. Los precios tachados están desactivados en Justo para esa lista.</p>
      </section>
    </div>
  );
}
