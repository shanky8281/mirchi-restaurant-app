"use client";

import { useTransition } from "react";
import { useT } from "@/components/Lang";
import type { ReadyTab } from "@/lib/pos";
import { setKitchenStatus } from "../pos-actions";

/** Food waiting to be taken to the table: dishes the kitchen marked Listo stay here until someone marks them Servido. */
export function ReadyToServe({ tabs, canServe }: { tabs: ReadyTab[]; canServe: boolean }) {
  const tr = useT();
  const [pending, start] = useTransition();
  if (!tabs.length) return null;
  return (
    <section aria-label={tr("Listo para servir")}>
      <h2 className="mb-3 eyebrow text-emerald-700">{tr("Listo para servir")}</h2>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {tabs.map((t) => (
          <li key={t.tab_id} className="flex flex-col rounded-2xl border border-emerald-600 bg-card p-4 shadow-sm">
            <p className="font-bold text-stone-900">{tr(t.label)}{!t.open && <span className="ml-2 text-xs font-semibold text-stone-500">{tr("Cuenta cerrada")}</span>}</p>
            <ul className="mt-1 flex-1 space-y-0.5 text-sm text-stone-700">
              {t.items.map((i) => <li key={i.id}><b>{i.quantity}×</b> {i.name}</li>)}
            </ul>
            {canServe && <button disabled={pending} onClick={() => start(async () => { await setKitchenStatus(t.items.map((i) => i.id), "served"); })}
              className="mt-3 rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white disabled:opacity-60">{tr("Servido ✓")}</button>}
          </li>
        ))}
      </ul>
    </section>
  );
}
