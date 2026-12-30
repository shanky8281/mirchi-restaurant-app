"use client";

import { useT } from "@/components/Lang";
import { SeenButton } from "@/components/sound";
import { useTransition } from "react";
import type { KitchenTicket } from "@/lib/pos";
import { setKitchenStatus } from "../pos-actions";
import { minutesSince } from "@/lib/time";

/** Only dishes still to be cooked: once marked Listo they leave this screen and wait in Mesas (ReadyToServe) or Delivery. */
export function KitchenBoard({ tickets }: { tickets: KitchenTicket[] }) {
  const tr = useT();
  const [pending, start] = useTransition();
  const ready = (ids: string[]) => start(() => setKitchenStatus(ids, "ready"));

  if (tickets.length === 0) return (
    <div className="rounded-2xl border border-dashed border-stone-300 bg-card py-16 text-center text-stone-500">
      <div className="text-4xl">✅</div><p className="mt-2">{tr("No hay pedidos pendientes")}</p>
    </div>
  );

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {tickets.map((t) => {
        const oldest = Math.max(...t.items.map((i) => minutesSince(i.sent_to_kitchen_at)));
        const head = oldest >= 20 ? "bg-red-500" : oldest >= 10 ? "bg-amber-600" : "bg-neutral-700";
        return (
          <div key={t.tab_id} className="flex flex-col overflow-hidden rounded-2xl border border-stone-200 bg-card shadow-sm">
            <div className={`flex items-center justify-between px-4 py-3 text-white ${head}`}>
              <span className="min-w-0"><span className="block text-lg font-bold">{tr(t.label)}</span>{t.from && <span className="block text-xs font-semibold text-white/80">{tr("Cuenta de {0} #{1}", t.from, t.code)}</span>}</span>
              <span className="shrink-0 rounded-full bg-black/30 px-2.5 py-0.5 text-sm font-semibold">{tr("⏱ {0} min", oldest)}</span>
            </div>
            {t.alert && <SeenButton tabId={t.tab_id} className="animate-pulse bg-brand py-2.5 text-base font-bold text-black" />}
            <ul className="flex-1 divide-y divide-stone-100">
              {t.items.map((i) => (
                <li key={i.id} className="flex items-start gap-3 px-4 py-3">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-stone-900 text-sm font-bold text-page">{i.quantity}</span>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-stone-900">{i.name}</div>
                    {i.modifiers.map((g, k) => (
                      <div key={k} className="mt-1 text-sm leading-snug text-stone-700">
                        {g.label ? <><span className="font-semibold text-stone-900">{tr(g.label)}:</span> {g.items.join(", ")}</> : g.items.map((x, j) => <div key={j}>+ {x}</div>)}
                      </div>
                    ))}
                    {i.comment && <div className="mt-1 rounded-md bg-red-50 px-2 py-0.5 text-sm font-semibold text-red-700">⚠ {i.comment}</div>}
                  </div>
                  <button disabled={pending} onClick={() => ready([i.id])}
                    className="shrink-0 rounded-lg bg-emerald-100 px-2.5 py-1.5 text-xs font-semibold text-emerald-800">{tr("Listo")}</button>
                </li>
              ))}
            </ul>
            <div className="grid border-t border-stone-100 p-3">
              <button disabled={pending} onClick={() => ready(t.items.map((i) => i.id))}
                className="rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white">{tr("Todo listo")}</button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
