"use client";
import { useT } from "@/components/Lang";
import { useRef, useState, useTransition } from "react";
import { importMenuExcel } from "./actions";
import type { ImportSummary } from "@/lib/menu-excel";

const btn = "inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition disabled:opacity-50";

/** Menú → Excel: download the menu or a template, edit it in Excel, upload it to update many dishes at once. */
export function ExcelPanel() {
  const tr = useT();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [pending, start] = useTransition();

  const send = (apply: boolean) => {
    if (!file) return;
    const form = new FormData();
    form.set("file", file);
    start(async () => setSummary(await importMenuExcel(form, apply)));
  };
  const reset = () => { setFile(null); setSummary(null); if (input.current) input.current.value = ""; };
  const changes = summary ? summary.created.length + summary.updated.length + summary.deleted.length : 0;

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-stone-200 bg-card p-5 shadow-sm">
        <h2 className="font-semibold text-stone-900">{tr("1. Descargar")}</h2>
        <p className="mt-1 text-sm text-stone-500">{tr("El menú completo en Excel: platos, precios Mesa y Delivery, disponibilidad y opciones. Ábrelo en Excel, Google Sheets o Numbers.")}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <a href="/api/menu/excel" download className={`${btn} bg-emerald-600 text-white hover:bg-emerald-500`}>{tr("⬇ Descargar menú en Excel")}</a>
          <a href="/api/menu/excel?plantilla=1" download className={`${btn} border border-stone-300 bg-card text-stone-700 hover:bg-stone-50`}>{tr("⬇ Plantilla vacía (con ejemplos)")}</a>
          <a href="/api/menu/export" download className={`${btn} border border-stone-300 bg-card text-stone-700 hover:bg-stone-50`}>{tr("⬇ Copia completa (JSON)")}</a>
        </div>
        <p className="mt-3 text-xs text-stone-500">{tr("La copia JSON sirve para pasar el menú completo (con fotos) a otra app. Para cambios masivos usa el Excel.")}</p>
      </section>

      <section className="rounded-2xl border border-stone-200 bg-card p-5 shadow-sm">
        <h2 className="font-semibold text-stone-900">{tr("2. Subir cambios")}</h2>
        <p className="mt-1 text-sm text-stone-500">
          {tr("Sube el Excel editado. Primero verás qué va a cambiar, y nada se guarda hasta que confirmes. Los platos que no estén en el archivo no se tocan. Las instrucciones están en la hoja \"Instrucciones\" del Excel.")}
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <input ref={input} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={(e) => { setFile(e.target.files?.[0] ?? null); setSummary(null); }}
            className="block w-full max-w-sm text-sm text-stone-700 file:mr-3 file:rounded-lg file:border-0 file:bg-stone-100 file:px-3 file:py-2 file:font-semibold file:text-stone-700 hover:file:bg-stone-200" />
          <button disabled={!file || pending} onClick={() => send(false)} className={`${btn} bg-stone-900 text-black hover:bg-stone-800`}>
            {pending && !summary ? tr("Revisando…") : tr("Revisar cambios")}
          </button>
        </div>

        {summary && (
          <div className="mt-5 space-y-3">
            {summary.errors.length > 0 ? (
              <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                <p className="font-semibold">{tr("No se guardó nada. Corrige esto en el Excel y vuelve a subirlo:")}</p>
                <ul className="mt-2 list-disc space-y-1 pl-5">{summary.errors.slice(0, 50).map((e, i) => <li key={i}>{e}</li>)}</ul>
                {summary.errors.length > 50 && <p className="mt-2">{tr("…y {0} más.", summary.errors.length - 50)}</p>}
              </div>
            ) : summary.applied ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
                <p className="font-semibold">{tr("✓ Menú actualizado: {0} nuevos, {1} cambiados, {2} eliminados.", summary.created.length, summary.updated.length, summary.deleted.length)}</p>
                <button onClick={reset} className="mt-2 underline">{tr("Subir otro archivo")}</button>
              </div>
            ) : changes === 0 && !summary.newCategories.length && !summary.newGroups.length ? (
              <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 text-sm text-stone-700">{tr("No hay cambios: el Excel es igual al menú actual ({0} filas revisadas).", summary.unchanged)}</div>
            ) : (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                <p className="font-semibold">{tr("Esto va a cambiar (todavía no se guarda):")}</p>
                <List title={tr("Nuevos")} items={summary.created} />
                <List title={tr("Cambiados")} items={summary.updated} />
                <List title={tr("Eliminados")} items={summary.deleted} />
                <List title={tr("Categorías nuevas")} items={summary.newCategories} />
                <List title={tr("Grupos de opciones nuevos")} items={summary.newGroups} />
                {summary.unchanged > 0 && <p className="mt-2 text-amber-800">{tr("{0} filas sin cambios.", summary.unchanged)}</p>}
                <div className="mt-4 flex flex-wrap gap-2">
                  <button disabled={pending} onClick={() => send(true)} className={`${btn} bg-emerald-600 text-white hover:bg-emerald-500`}>
                    {pending ? tr("Guardando…") : tr("✓ Aplicar cambios")}
                  </button>
                  <button disabled={pending} onClick={reset} className={`${btn} border border-stone-300 bg-card text-stone-700 hover:bg-stone-50`}>{tr("Cancelar")}</button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

function List({ title, items }: { title: string; items: string[] }) {
  const tr = useT();
  if (!items.length) return null;
  return (
    <details className="mt-2" open={items.length <= 15}>
      <summary className="cursor-pointer font-medium">{tr(title)}: {items.length}</summary>
      <ul className="mt-1 list-disc pl-5">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>
    </details>
  );
}
