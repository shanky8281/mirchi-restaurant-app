import { Suspense } from "react";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { listMenus, getMenuRoles, getSchedules, q } from "@/lib/pos";
import { NotConnected } from "@/components/NotConnected";
import { MenuRoles } from "./MenuRoles";
import { ScheduleEditor } from "./ScheduleEditor";
import { MenuEditor, type EditorProduct, type EditorCategory } from "./MenuEditor";
import { MenuTabs } from "./MenuTabs";

export default function MenuPage() {
  return (
    <Suspense fallback={<p className="text-stone-500">Cargando menú…</p>}>
      <MenuAdmin />
    </Suspense>
  );
}

type ProductRow = {
  id: string; name: string; description: string | null; kitchen_note: string | null; image_url: string | null;
  category_id: string | null; prices: string | null;
};

async function MenuAdmin() {
  await connection();
  if (!getDb()) return <NotConnected />;

  let menus, roles, schedules, categories, rows: ProductRow[];
  try {
    [menus, roles, schedules, categories, rows] = await Promise.all([
      listMenus(), getMenuRoles(), getSchedules(),
      q<{ id: string; name: string }>("SELECT id, name FROM categories ORDER BY sort_index, name"),
      q<ProductRow>(`
        SELECT p.id, p.name, p.description, p.kitchen_note, p.image_url,
               (SELECT pc.category_id FROM product_categories pc WHERE pc.product_id = p.id LIMIT 1) AS category_id,
               (SELECT GROUP_CONCAT(CONCAT(pp.menu_id, '|', pp.price, '|', pp.available) SEPARATOR ';') FROM product_prices pp WHERE pp.product_id = p.id) AS prices
        FROM products p WHERE p.active = 1 ORDER BY p.sort_index, p.name`),
    ]);
  } catch (e) {
    return <NotConnected message={(e as Error).message} />;
  }

  const lists = [
    roles.mesa ? { id: roles.mesa, label: "Mesa" } : null,
    roles.delivery ? { id: roles.delivery, label: "Delivery" } : null,
  ].filter((x): x is { id: string; label: string } => !!x);

  const products: EditorProduct[] = rows.map((r) => {
    const all = new Map((r.prices ?? "").split(";").filter(Boolean).map((x) => {
      const [m, pr, av] = x.split("|");
      return [m, { price: Number(pr), available: av === "1" }] as const;
    }));
    return {
      id: r.id, name: r.name, description: r.description ?? "", kitchenNote: r.kitchen_note ?? "", imageUrl: r.image_url ?? "",
      categoryId: r.category_id ?? "",
      prices: Object.fromEntries(lists.map((l) => [l.id, all.get(l.id) ?? null])),
    };
  });
  const counts = new Map<string, number>();
  for (const p of products) counts.set(p.categoryId, (counts.get(p.categoryId) ?? 0) + 1);
  const cats: EditorCategory[] = categories.map((c) => ({ id: c.id, name: c.name, count: counts.get(c.id) ?? 0 }));

  const plain = (s: ReturnType<typeof schedules.get>) => (s ? { mode: s.mode, days: s.days, from_minute: s.from_minute, to_minute: s.to_minute } : null);

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-stone-900">Menú y precios</h1>
      <MenuTabs
        productos={<MenuEditor products={products} categories={cats} lists={lists} />}
        horarios={
          <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <h2 className="font-semibold text-stone-900">Horarios por categoría</h2>
            <p className="mt-1 text-sm text-stone-500">Elige cuándo aparece cada categoría en las mesas y en la web/delivery. Hora de Chile.</p>
            <div className="mt-4 divide-y divide-stone-100">
              {cats.filter((c) => c.count > 0).map((c) => (
                <ScheduleEditor key={c.id} categoryId={c.id} name={c.name} count={c.count}
                  mesa={plain(schedules.get(`${c.id}:mesa`))} delivery={plain(schedules.get(`${c.id}:delivery`))} />
              ))}
            </div>
          </section>
        }
        listas={<MenuRoles menus={menus.map((m) => ({ id: m.id, name: m.name }))} roles={roles} />}
      />
    </div>
  );
}
