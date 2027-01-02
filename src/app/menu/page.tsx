import { getT } from "@/lib/lang";
import { Suspense } from "react";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { listMenus, getMenuRoles, getSchedules, q } from "@/lib/pos";
import { parseDiet } from "@/lib/diet";
import { NotConnected } from "@/components/NotConnected";
import { MenuRoles } from "./MenuRoles";
import { ScheduleEditor } from "./ScheduleEditor";
import { MenuEditor, type EditorProduct, type EditorCategory } from "./MenuEditor";
import { MenuTabs } from "./MenuTabs";
import { OptionsEditor, type EditorGroup } from "./OptionsEditor";
import { ExcelPanel } from "./ExcelPanel";
import { guardPage } from "@/lib/auth";

export default async function MenuPage() {
  const tr = await getT();
  return (
    <Suspense fallback={<p className="text-stone-500">{tr("Cargando menú…")}</p>}>
      <MenuAdmin />
    </Suspense>
  );
}

type ProductRow = {
  id: string; name: string; name_en: string | null; description: string | null; description_en: string | null; kitchen_note: string | null; image_url: string | null; diet: string | null; sub: string | null;
  category_id: string | null; prices: string | null; group_ids: string | null;
};
type GroupRow = { id: string; name: string; name_en: string | null; min_select: number; max_select: number | null; used: number };
type OptionRow = { id: string; group_id: string; name: string; name_en: string | null; prices: string | null };

const parsePrices = (s: string | null) => new Map((s ?? "").split(";").filter(Boolean).map((x) => {
  const [m, pr, av] = x.split("|");
  return [m, { price: Number(pr), available: av === "1" }] as const;
}));

async function MenuAdmin() {
  const tr = await getT();
  await connection();
  await guardPage("menu");
  if (!getDb()) return <NotConnected />;

  let menus, roles, schedules, categories, rows: ProductRow[], groupRows: GroupRow[], optionRows: OptionRow[];
  try {
    [menus, roles, schedules, categories, rows, groupRows, optionRows] = await Promise.all([
      listMenus(), getMenuRoles(), getSchedules(),
      q<{ id: string; name: string; name_en: string | null; subs: string | null; active: number }>("SELECT id, name, name_en, subs, active FROM categories ORDER BY sort_index, name"),
      q<ProductRow>(`
        SELECT p.id, p.name, p.name_en, p.description, p.description_en, p.kitchen_note, p.image_url, p.diet, p.sub,
               (SELECT pc.category_id FROM product_categories pc WHERE pc.product_id = p.id LIMIT 1) AS category_id,
               (SELECT GROUP_CONCAT(CONCAT(pp.menu_id, '|', pp.price, '|', pp.available) SEPARATOR ';') FROM product_prices pp WHERE pp.product_id = p.id) AS prices,
               (SELECT GROUP_CONCAT(pm.group_id ORDER BY pm.sort_index SEPARATOR ';') FROM product_modifier_groups pm
                  JOIN modifier_groups g ON g.id = pm.group_id AND g.active = 1 WHERE pm.product_id = p.id) AS group_ids
        FROM products p WHERE p.active = 1 ORDER BY p.sort_index, p.name`),
      q<GroupRow>(`
        SELECT g.id, g.name, g.name_en, g.min_select, g.max_select,
               (SELECT COUNT(*) FROM product_modifier_groups pm JOIN products p ON p.id = pm.product_id AND p.active = 1 WHERE pm.group_id = g.id) AS used
        FROM modifier_groups g WHERE g.active = 1 ORDER BY g.name`),
      q<OptionRow>(`
        SELECT o.id, o.group_id, o.name, o.name_en,
               (SELECT GROUP_CONCAT(CONCAT(op.menu_id, '|', op.price, '|', op.available) SEPARATOR ';') FROM modifier_option_prices op WHERE op.option_id = o.id) AS prices
        FROM modifier_options o JOIN modifier_groups g ON g.id = o.group_id AND g.active = 1
        WHERE o.active = 1 ORDER BY o.sort_index, o.name`),
    ]);
  } catch (e) {
    return <NotConnected message={(e as Error).message} />;
  }

  const lists = [
    roles.mesa ? { id: roles.mesa, label: tr("Mesa") } : null,
    roles.delivery ? { id: roles.delivery, label: tr("Delivery") } : null,
  ].filter((x): x is { id: string; label: string } => !!x);

  const products: EditorProduct[] = rows.map((r) => {
    const all = parsePrices(r.prices);
    return {
      id: r.id, name: r.name, nameEn: r.name_en ?? "", description: r.description ?? "", descriptionEn: r.description_en ?? "", kitchenNote: r.kitchen_note ?? "", imageUrl: r.image_url ?? "", diet: parseDiet(r.diet),
      categoryId: r.category_id ?? "", sub: r.sub ?? "",
      prices: Object.fromEntries(lists.map((l) => [l.id, all.get(l.id) ?? null])),
      groupIds: (r.group_ids ?? "").split(";").filter(Boolean),
    };
  });
  const groups: EditorGroup[] = groupRows.map((g) => ({
    id: g.id, name: g.name, nameEn: g.name_en ?? "", min: Number(g.min_select) || 0, max: g.max_select == null ? null : Number(g.max_select), used: Number(g.used),
    options: optionRows.filter((o) => o.group_id === g.id).map((o) => {
      const all = parsePrices(o.prices);
      return { id: o.id, name: o.name, nameEn: o.name_en ?? "", prices: Object.fromEntries(lists.map((l) => [l.id, all.get(l.id) ?? null])) };
    }),
  }));
  const counts = new Map<string, number>();
  for (const p of products) counts.set(p.categoryId, (counts.get(p.categoryId) ?? 0) + 1);
  const cats: EditorCategory[] = categories.map((c) => ({ id: c.id, name: c.name, nameEn: c.name_en ?? "", subs: (c.subs ?? "").split("\n").filter(Boolean), count: counts.get(c.id) ?? 0, on: !!c.active, web: schedules.get(`${c.id}:delivery`)?.mode !== "never" }));

  const plain = (s: ReturnType<typeof schedules.get>) => (s ? { mode: s.mode, days: s.days, from_minute: s.from_minute, to_minute: s.to_minute } : null);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-stone-900">{tr("Menú y precios")}</h1>
        <div className="flex flex-wrap gap-2">
          <a href="/api/menu/excel" download className="rounded-xl border border-stone-300 bg-card px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50">{tr("⬇ Excel")}</a>
          {/* Downloads the whole menu as a file, to load it into another restaurant's app (its /setup page) */}
          <a href="/api/menu/export" download className="rounded-xl border border-stone-300 bg-card px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50">{tr("⬇ Copiar menú (archivo)")}</a>
        </div>
      </div>
      <MenuTabs
        productos={<MenuEditor products={products} categories={cats} lists={lists} groups={groups.map((g) => ({ id: g.id, name: g.name, min: g.min, max: g.max, count: g.options.length }))} />}
        opciones={<OptionsEditor groups={groups} lists={lists} products={products.map((p) => ({ id: p.id, name: p.name, groupIds: p.groupIds }))} />}
        horarios={
          <section className="rounded-2xl border border-stone-200 bg-card p-5 shadow-sm">
            <h2 className="font-semibold text-stone-900">{tr("Horarios por categoría")}</h2>
            <p className="mt-1 text-sm text-stone-500">{tr("Elige cuándo aparece cada categoría en las mesas y en la web/delivery. Hora de Chile.")}</p>
            <div className="mt-4 divide-y divide-stone-100">
              {cats.filter((c) => c.count > 0).map((c) => (
                <ScheduleEditor key={c.id} categoryId={c.id} name={c.name} count={c.count}
                  mesa={plain(schedules.get(`${c.id}:mesa`))} delivery={plain(schedules.get(`${c.id}:delivery`))} />
              ))}
            </div>
          </section>
        }
        listas={<MenuRoles menus={menus.map((m) => ({ id: m.id, name: m.name }))} roles={roles} />}
        excel={<ExcelPanel />}
      />
    </div>
  );
}
