"use client";

import { useState, useTransition } from "react";
import { useT } from "@/components/Lang";
import { BRANDS } from "@/lib/brands";
import type { RecipeRow, StockRow } from "@/lib/inventory-rules";
import { saveRecipeAction, type Res } from "./actions";
import { Note, chip, field, lineBtn, mainBtn, plain, useIngredientName } from "./InventoryTabs";

const FILTERS = [
  { key: "dish", label: "Platos", test: (r: RecipeRow) => r.kind === "dish" },
  { key: "option", label: "Opciones", test: (r: RecipeRow) => r.kind === "option" },
  { key: "none", label: "Sin receta", test: (r: RecipeRow) => !r.lines },
  { key: "approx", label: "Por revisar", test: (r: RecipeRow) => r.approx },
] as const;
const id = (r: RecipeRow) => `${r.kind}:${r.key}`;

/** What each dish uses, for one unit sold. Both restaurants share the recipe of a dish with the same name. */
export function Recipes({ recipes, ingredients }: { recipes: RecipeRow[]; ingredients: StockRow[] }) {
  const tr = useT(), nameOf = useIngredientName();
  const [text, setText] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["key"]>("dish");
  const [open, setOpen] = useState<string | null>(null);
  const known = new Map(ingredients.map((i) => [i.id, i]));
  const words = plain(text).split(/\s+/).filter(Boolean);
  const shown = recipes.filter((r) => FILTERS.find((f) => f.key === filter)!.test(r) && words.every((w) => plain(`${r.name} ${r.category ?? ""}`).includes(w)));
  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-stone-600">{tr("Cantidades en crudo, por cada unidad vendida. Las primeras son aproximadas: revísalas con la cocina, empezando por lo que más se vende. Un cambio vale para las ventas desde ahora.")}</p>
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => <button key={f.key} onClick={() => setFilter(f.key)} aria-pressed={filter === f.key} className={chip(filter === f.key)}>{tr(f.label)} <span className="opacity-60">{recipes.filter(f.test).length}</span></button>)}
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={tr("Buscar plato")} aria-label={tr("Buscar plato")} className={`w-full sm:w-64 ${field}`} />
      </div>
      <ul className="max-w-4xl divide-y divide-stone-100 rounded-2xl border border-stone-200 bg-card">
        {shown.map((r) => (
          <li key={id(r)} className="px-4 py-3">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium text-stone-900">{r.name} {r.approx && <span className="ml-1 rounded-full bg-stone-200 px-2 py-0.5 text-xs font-semibold text-stone-700">{tr("Aproximada")}</span>}</p>
                <p className="text-xs text-stone-500">{[r.category, r.brands.map((b) => BRANDS[b]?.name ?? b).join(", ") || tr("No está en el menú"), r.by && tr("revisada por {0}", r.by)].filter(Boolean).join(" · ")}</p>
                <p className="mt-1 text-sm text-stone-600">{!r.lines ? <span className="text-amber-700">{r.missed ? tr("Sin receta: {0} vendidos sin descontar. Se descuentan al guardar la receta.", r.missed) : tr("Sin receta: no descuenta nada.")}</span>
                  : r.lines.length ? r.lines.map((l) => { const i = known.get(l.id); return i ? `${nameOf(i)} ${String(l.qty).replace(".", ",")} ${i.unit}` : null; }).filter(Boolean).join(", ") : tr("No usa ingredientes del inventario.")}</p>
              </div>
              <button onClick={() => setOpen(open === id(r) ? null : id(r))} aria-expanded={open === id(r)} className="rounded-lg border border-stone-300 px-3 py-1.5 text-sm font-semibold text-stone-700">{tr("Editar")}</button>
            </div>
            {open === id(r) && <RecipeForm r={r} recipes={recipes} ingredients={ingredients} />}
          </li>
        ))}
        {!shown.length && <li className="px-4 py-8 text-center text-sm text-stone-500">{tr(filter === "none" && !text ? "Todos los platos tienen receta." : "Ningún plato coincide.")}</li>}
      </ul>
    </div>
  );
}

function RecipeForm({ r, recipes, ingredients }: { r: RecipeRow; recipes: RecipeRow[]; ingredients: StockRow[] }) {
  const tr = useT(), nameOf = useIngredientName();
  const toRows = (lines: RecipeRow["lines"]) => (lines ?? []).map((l) => ({ id: l.id, qty: String(l.qty).replace(".", ",") }));
  const [lines, setLines] = useState(toRows(r.lines));
  const [res, setRes] = useState<Res | null>(null);
  const [pending, start] = useTransition();
  const known = new Map(ingredients.map((i) => [i.id, i]));
  const free = ingredients.filter((i) => !lines.some((l) => l.id === i.id));
  const save = () => {
    const out = lines.map((l) => ({ id: l.id, qty: Number(l.qty.trim().replace(",", ".")) }));
    const bad = out.find((l) => !(l.qty > 0));
    if (bad) { setRes({ ok: false, error: "Revisa la cantidad." }); return; }
    start(async () => setRes(await saveRecipeAction(r.kind, r.key, r.name, out)));
  };
  return (
    <form className="mt-3 space-y-3 border-t border-stone-200 pt-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
      {!lines.length && <p className="text-sm text-stone-500">{tr("Sin ingredientes: si la guardas así, este plato no descuenta nada.")}</p>}
      <ul className="grid gap-2 sm:grid-cols-2">
        {lines.map((l) => {
          const i = known.get(l.id), name = i ? nameOf(i) : l.id;
          return (
            <li key={l.id} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 text-sm text-stone-800">{name}</span>
              <input inputMode="decimal" value={l.qty} aria-label={tr("Cantidad de {0}", name)} onChange={(e) => setLines(lines.map((x) => (x.id === l.id ? { ...x, qty: e.target.value } : x)))} className={`w-20 text-right ${field}`} />
              <span className="w-6 text-sm text-stone-600">{i?.unit}</span>
              <button type="button" onClick={() => setLines(lines.filter((x) => x.id !== l.id))} aria-label={tr("Quitar {0}", name)} className="px-2 py-2 text-red-600">×</button>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap gap-2">
        <select value="" aria-label={tr("Agregar ingrediente")} onChange={(e) => setLines([...lines, { id: e.target.value, qty: "" }])} className={`w-full sm:w-64 ${field}`}>
          <option value="">{tr("+ Agregar ingrediente")}</option>
          {free.map((i) => <option key={i.id} value={i.id}>{nameOf(i)}</option>)}
        </select>
        <select value="" aria-label={tr("Copiar de otra receta")} onChange={(e) => setLines(toRows(recipes.find((x) => id(x) === e.target.value)?.lines ?? null))} className={`w-full sm:w-64 ${field}`}>
          <option value="">{tr("Copiar de otra receta")}</option>
          {recipes.filter((x) => x !== r && x.lines?.length).map((x) => <option key={id(x)} value={id(x)}>{x.name}</option>)}
        </select>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button disabled={pending} className={mainBtn}>{tr("Guardar receta")}</button>
        <button type="button" onClick={() => setLines(toRows(r.lines))} className={lineBtn}>{tr("Deshacer")}</button>
        <Note r={res} />
      </div>
    </form>
  );
}
