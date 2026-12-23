"use client";

import { useEffect, useState, useTransition } from "react";
import { useT } from "@/components/Lang";
import { UNITS, amount, parseAmount, type StockRow } from "@/lib/inventory-rules";
import { saveCountAction, type Res } from "./actions";
import { Note, byCategory, field, mainBtn, matches, useIngredientName, when } from "./InventoryTabs";

const DRAFT = "inventario_conteo";

/** The chefs' count. The projected stock is not shown, so nobody copies it. What is written stays on the device until it is saved. */
export function CountSheet({ rows }: { rows: StockRow[] }) {
  const tr = useT(), nameOf = useIngredientName();
  const [values, setValues] = useState<Record<string, string>>({});
  const [text, setText] = useState("");
  const [res, setRes] = useState<Res | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the draft exists only in the browser
    try { setValues(JSON.parse(localStorage.getItem(DRAFT) ?? "{}")); } catch { /* no draft */ }
  }, []);
  const keep = (v: Record<string, string>) => { setValues(v); try { localStorage.setItem(DRAFT, JSON.stringify(v)); } catch { /* private window */ } };
  const written = rows.filter((r) => values[r.id]?.trim());
  const wrong = written.filter((r) => parseAmount(values[r.id], r.unit) == null);
  const save = () => {
    if (wrong.length) { setText(""); setRes({ ok: false, error: `Revisa la cantidad de ${wrong.slice(0, 3).map(nameOf).join(", ")}.` }); return; }
    start(async () => {
      const r = await saveCountAction(written.map((x) => ({ id: x.id, qty: parseAmount(values[x.id], x.unit)! })));
      setRes(r);
      if (r.ok) keep({});
    });
  };
  return (
    <div className="max-w-3xl space-y-4">
      <p className="text-sm text-stone-600">{tr("Escribe lo que hay de verdad en cocina y bodega. Deja en blanco lo que no contaste; si no queda nada, escribe 0.")}</p>
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder={tr("Buscar ingrediente")} aria-label={tr("Buscar ingrediente")} className={`w-full ${field}`} />
      {byCategory(rows.filter((r) => matches(r, text))).map(([category, list]) => (
        <section key={category} className="rounded-2xl border border-stone-200 bg-card">
          <h2 className="border-b border-stone-200 px-4 py-3 font-semibold text-stone-900">{tr(category)}</h2>
          <ul className="divide-y divide-stone-100">
            {list.map((r) => {
              const bad = !!values[r.id]?.trim() && parseAmount(values[r.id], r.unit) == null;
              return (
                <li key={r.id}>
                  <label className="flex items-center gap-3 px-4 py-2.5">
                    <span className="min-w-0 flex-1"><span className="block font-medium text-stone-900">{nameOf(r)}</span>
                      <span className="block text-xs text-stone-500">{r.count ? tr("Último conteo: {0}, {1}", amount(r.count.qty, r.unit), when(tr.locale, r.count.at)) : tr("Sin contar")}</span></span>
                    <input inputMode="decimal" value={values[r.id] ?? ""} onChange={(e) => { setRes(null); keep({ ...values, [r.id]: e.target.value }); }} aria-invalid={bad} autoComplete="off"
                      className={`w-24 text-right text-base ${field} ${bad ? "!border-red-500" : ""}`} />
                    <span className="w-6 text-sm text-stone-600">{UNITS[r.unit].big}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center gap-3 border-t border-stone-200 bg-black px-4 py-3">
        <button disabled={pending || !written.length} onClick={save} className={mainBtn}>{pending ? tr("Guardando…") : tr("Guardar conteo ({0})", written.length)}</button>
        <Note r={res} />
      </div>
    </div>
  );
}
