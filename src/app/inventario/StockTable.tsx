"use client";

import { Fragment, useEffect, useState, useTransition } from "react";
import { useT } from "@/components/Lang";
import { BRANDS } from "@/lib/brands";
import { UNITS, amount, asInput, parseAmount, signed, type StockMove, type StockRow, type Unit } from "@/lib/inventory-rules";
import { addMoveAction, movesAction, removeIngredientAction, saveIngredientAction, startFromCountAction, undoMoveAction, type Res } from "./actions";
import { Note, byCategory, chip, field, lineBtn, mainBtn, matches, useIngredientName, when } from "./InventoryTabs";

const low = (r: StockRow) => r.projected != null && (r.projected <= 0 || (r.min != null && r.projected <= r.min));
const gap = (r: StockRow) => (r.count?.expected == null || r.based ? null : Math.round((r.count.qty - r.count.expected) * 100) / 100);
const FILTERS = [
  { key: "all", label: "Todos", test: () => true },
  { key: "low", label: "Por comprar", test: low },
  { key: "gap", label: "Con diferencia", test: (r: StockRow) => !!gap(r) },
  { key: "new", label: "Sin contar", test: (r: StockRow) => !r.count },
] as const;

/** Projected stock (what the recipes say is left) next to the last hand count. */
export function StockTable({ rows, canCount, canEdit }: { rows: StockRow[]; canCount: boolean; canEdit: boolean }) {
  const tr = useT(), nameOf = useIngredientName();
  const [text, setText] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["key"]>("all");
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const shown = rows.filter((r) => FILTERS.find((f) => f.key === filter)!.test(r) && matches(r, text));
  const categories = [...new Set(rows.map((r) => r.category))];
  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-stone-600">{tr("Un solo inventario para Casa Aji y Mirchi. El proyectado baja solo con cada plato que sale a cocina, según su receta. El manual es lo que contó la cocina.")}</p>
      {rows.every((r) => !r.count) && <p className="max-w-3xl rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">{tr("Para empezar, haz el primer conteo en Contar. Desde ahí el proyectado se descuenta con las ventas.")}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => <button key={f.key} onClick={() => setFilter(f.key)} aria-pressed={filter === f.key} className={chip(filter === f.key)}>{tr(f.label)} <span className="opacity-60">{rows.filter(f.test).length}</span></button>)}
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={tr("Buscar ingrediente")} aria-label={tr("Buscar ingrediente")} className={`w-full sm:w-64 ${field}`} />
        {canEdit && <button onClick={() => setAdding((v) => !v)} aria-expanded={adding} className={`sm:ml-auto ${lineBtn}`}>{tr("+ Ingrediente")}</button>}
      </div>
      {adding && <div className="rounded-2xl border border-stone-200 bg-card p-4"><IngredientForm categories={categories} /></div>}
      <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-stone-200 bg-stone-50 text-xs uppercase text-stone-500">
            <tr><th className="px-3 py-2">{tr("Ingrediente")}</th><th className="px-3 py-2 text-right">{tr("Proyectado")}</th><th className="px-3 py-2 text-right">{tr("Manual")}</th><th className="hidden px-3 py-2 text-right sm:table-cell">{tr("Diferencia")}</th><th className="hidden px-3 py-2 text-right md:table-cell">{tr("Usado en 7 días")}</th></tr>
          </thead>
          <tbody>
            {byCategory(shown).map(([category, list]) => (
              <Fragment key={category}>
                <tr><th colSpan={5} scope="colgroup" className="border-t border-stone-200 bg-stone-100 px-3 py-2 text-left font-semibold text-stone-900">{tr(category)}</th></tr>
                {list.map((r) => {
                  const d = gap(r), isOpen = open === r.id;
                  return (
                    <Fragment key={r.id}>
                      <tr className="border-t border-stone-100 align-top">
                        <td className="px-3 py-2.5"><button onClick={() => setOpen(isOpen ? null : r.id)} aria-expanded={isOpen} className="text-left font-medium text-stone-900 underline decoration-stone-300 underline-offset-4 hover:decoration-brand">{nameOf(r)}</button>
                          {low(r) && <span className="mt-1 block w-fit rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">{tr(r.projected! <= 0 ? "Agotado" : "Comprar pronto")}</span>}</td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right font-bold tabular-nums text-stone-900">{r.projected == null ? <span className="font-normal text-stone-500">{tr("Sin contar")}</span> : amount(r.projected, r.unit)}</td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-stone-800">{r.count ? <>{amount(r.count.qty, r.unit)}<span className="block text-xs text-stone-500">{when(tr.locale, r.count.at)}</span>
                          {d != null && d !== 0 && <span className="block text-xs text-amber-700 sm:hidden">{signed(d, r.unit)}</span>}</> : "—"}</td>
                        <td className={`hidden whitespace-nowrap px-3 py-2.5 text-right tabular-nums sm:table-cell ${d ? "font-semibold text-amber-700" : "text-stone-500"}`}>{d == null ? "—" : d === 0 ? tr("Igual") : signed(d, r.unit)}</td>
                        <td className="hidden whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-stone-600 md:table-cell">{r.used7 ? amount(r.used7, r.unit) : "—"}</td>
                      </tr>
                      {isOpen && <tr><td colSpan={5} className="bg-stone-50 px-3 py-4"><Detail r={r} categories={categories} canCount={canCount} canEdit={canEdit} /></td></tr>}
                    </Fragment>
                  );
                })}
              </Fragment>
            ))}
            {!shown.length && <tr><td colSpan={5} className="px-3 py-8 text-center text-stone-500">{tr("Ningún ingrediente coincide.")}</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-stone-500">{tr("Diferencia: lo que contó la cocina menos lo que decía el proyectado en ese momento.")}</p>
    </div>
  );
}

const KIND: Record<string, string> = { sale: "Venta", in: "Compra", waste: "Merma" };

function Detail({ r, categories, canCount, canEdit }: { r: StockRow; categories: string[]; canCount: boolean; canEdit: boolean }) {
  const tr = useT();
  const [qty, setQty] = useState("");
  const [note, setNote] = useState("");
  const [res, setRes] = useState<Res | null>(null);
  const [moves, setMoves] = useState<StockMove[] | null>(null);
  const [editing, setEditing] = useState(false);
  const [version, setVersion] = useState(0);
  const [pending, start] = useTransition();
  useEffect(() => {
    let on = true;
    void movesAction(r.id).then((m) => { if (on) { if (m.ok) setMoves(m.moves); else setRes(m); } }).catch(() => { if (on) setRes({ ok: false, error: "El inventario no responde ahora. Intenta de nuevo en unos minutos." }); });
    return () => { on = false; };
  }, [r.id, version]);
  const act = (fn: () => Promise<Res>, done?: () => void) => start(async () => { const x = await fn(); setRes(x); if (x.ok) { done?.(); setVersion((v) => v + 1); } });
  const add = (kind: "in" | "waste") => {
    const n = parseAmount(qty, r.unit);
    if (!n) { setRes({ ok: false, error: "Revisa la cantidad." }); return; }
    act(() => addMoveAction(r.id, kind, n, note), () => { setQty(""); setNote(""); });
  };
  const d = gap(r);
  return (
    <div className="max-w-3xl space-y-4">
      {r.count && <p className="text-sm text-stone-700">{r.count.expected == null || r.based
        ? tr("Último conteo: {0}, por {1}. El proyectado parte de ahí.", amount(r.count.qty, r.unit), r.count.by)
        : tr("Último conteo: {0}, por {1}. En ese momento el proyectado decía {2}.", amount(r.count.qty, r.unit), r.count.by, amount(r.count.expected, r.unit))}</p>}
      {canEdit && !!d && <button disabled={pending} onClick={() => act(() => startFromCountAction(r.id))} className={lineBtn}>{tr("Corregir el proyectado con este conteo")}</button>}
      {canCount && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-sm text-stone-600"><input inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} aria-label={tr("Cantidad")} placeholder="0" className={`w-24 text-right ${field}`} />{UNITS[r.unit].big}</label>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={tr("Nota (opcional)")} aria-label={tr("Nota (opcional)")} className={`w-44 ${field}`} />
          <button disabled={pending} onClick={() => add("in")} className={mainBtn}>{tr("Anotar compra")}</button>
          <button disabled={pending} onClick={() => add("waste")} className={lineBtn}>{tr("Anotar merma")}</button>
        </div>
      )}
      <Note r={res} />
      {canEdit && <button onClick={() => setEditing((v) => !v)} aria-expanded={editing} className={lineBtn}>{tr("Editar ingrediente")}</button>}
      {editing && <IngredientForm row={r} categories={categories} />}
      <div>
        <h3 className="mb-1 text-sm font-semibold text-stone-900">{tr("Últimos movimientos")}</h3>
        {!moves ? <p className="text-sm text-stone-500">{tr("Cargando…")}</p> : !moves.length ? <p className="text-sm text-stone-500">{tr("Todavía no hay movimientos.")}</p> : (
          <ul className="max-h-72 divide-y divide-stone-200 overflow-y-auto text-sm">
            {moves.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-x-3 py-1.5">
                <span className="w-28 text-stone-500">{when(tr.locale, m.at)}</span>
                <span className="min-w-0 flex-1 text-stone-800">{tr(KIND[m.kind] ?? m.kind)}{m.note && <> · {m.note}</>} <span className="text-stone-500">({[BRANDS[m.brand]?.name ?? m.brand, m.by].filter(Boolean).join(", ")})</span></span>
                <span className="font-semibold tabular-nums text-stone-900">{signed(m.qty, r.unit)}</span>
                {canCount && m.kind !== "sale" && <button disabled={pending} onClick={() => act(() => undoMoveAction(m.id))} className="px-2 py-1 text-red-600">{tr("Borrar")}</button>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function IngredientForm({ row, categories }: { row?: StockRow; categories: string[] }) {
  const tr = useT();
  const empty = { name: "", nameEn: "", category: categories[0] ?? "", unit: "g" as Unit, min: "" };
  const [v, setV] = useState(row ? { name: row.name, nameEn: row.nameEn ?? "", category: row.category, unit: row.unit, min: asInput(row.min, row.unit) } : empty);
  const [res, setRes] = useState<Res | null>(null);
  const [pending, start] = useTransition();
  const save = () => {
    const min = v.min.trim() ? parseAmount(v.min, v.unit) : null;
    if (v.min.trim() && min == null) { setRes({ ok: false, error: "Revisa la cantidad." }); return; }
    start(async () => { const r = await saveIngredientAction({ id: row?.id ?? null, name: v.name, nameEn: v.nameEn, category: v.category, unit: v.unit, min }); setRes(r); if (r.ok && !row) setV(empty); });
  };
  const label = "block text-sm font-semibold text-stone-700";
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className={label}>{tr("Nombre en español")}<input required value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} className={`mt-1 w-full ${field}`} /></label>
        <label className={label}>{tr("Nombre en inglés")}<input value={v.nameEn} onChange={(e) => setV({ ...v, nameEn: e.target.value })} className={`mt-1 w-full ${field}`} /></label>
        <label className={label}>{tr("Categoría")}<select value={v.category} onChange={(e) => setV({ ...v, category: e.target.value })} className={`mt-1 w-full ${field}`}>{categories.map((c) => <option key={c} value={c}>{tr(c)}</option>)}</select></label>
        {!row && <label className={label}>{tr("Se mide en")}<select value={v.unit} onChange={(e) => setV({ ...v, unit: e.target.value as Unit })} className={`mt-1 w-full ${field}`}>{(Object.keys(UNITS) as Unit[]).map((u) => <option key={u} value={u}>{tr(UNITS[u].label)}</option>)}</select></label>}
        <label className={label}>{tr("Avisar cuando queden ({0})", UNITS[v.unit].big)}<input inputMode="decimal" value={v.min} onChange={(e) => setV({ ...v, min: e.target.value })} className={`mt-1 w-full ${field}`} /></label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button disabled={pending} className={mainBtn}>{tr("Guardar ingrediente")}</button>
        {row && <button type="button" disabled={pending} onClick={() => { if (confirm(tr("¿Eliminar {0}?", row.name))) start(async () => setRes(await removeIngredientAction(row.id))); }} className="px-3 py-2.5 text-sm font-semibold text-red-600">{tr("Eliminar")}</button>}
        <Note r={res} />
      </div>
    </form>
  );
}
