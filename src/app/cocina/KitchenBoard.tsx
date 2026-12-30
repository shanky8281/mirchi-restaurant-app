"use client";

import { useT } from "@/components/Lang";
import { SeenButton } from "@/components/sound";
import type { KitchenTicket } from "@/lib/pos";
import { sourceOf } from "./source";
import { useReady } from "./useReady";
import { minutesSince } from "@/lib/time";

/** Only dishes still to be cooked. A tap on a dish marks it Listo (no button per dish, Shanky 2026-12-30): once marked Listo they leave this screen and wait in Mesas (ReadyToServe) or Delivery. */
export function KitchenBoard({ tickets }: { tickets: KitchenTicket[] }) {
  const tr = useT();
  const { marked, mark, failed } = useReady();

  if (tickets.length === 0) return (
    <div className="rounded-2xl border border-dashed border-stone-300 bg-card py-16 text-center text-stone-500">
      <div className="text-4xl">✅</div><p className="mt-2">{tr("No hay pedidos pendientes")}</p>
    </div>
  );

  return (
    <>
    {failed && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-800">{tr("No se pudo marcar Listo. Revisa la conexión y toca otra vez.")}</p>}
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {tickets.map((t) => {
        const oldest = Math.max(...t.items.map((i) => minutesSince(i.sent_to_kitchen_at)));
        const late = oldest >= 20 ? "bg-red-500 text-white" : oldest >= 10 ? "bg-[#ff9500] text-black" : "bg-stone-200 text-stone-900";
        const { title, detail, look } = sourceOf(t);
        const allDone = t.items.every((i) => marked.has(i.id));
        return (
          <div key={t.tab_id} className="mesa-free flex flex-col overflow-hidden rounded-3xl border">
            {/* Every header has the same two lines and the same height: where it comes from and the time; whose it is */}
            <div className={`src-head flex h-[84px] shrink-0 flex-col justify-center gap-1.5 px-4 pt-0.5 ${look}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="src-name min-w-0 truncate text-xl font-extrabold leading-6">{tr(title)}</span>
                <span className={`shrink-0 whitespace-nowrap rounded-full px-2.5 text-sm font-bold leading-6 ${late}`}>{tr("⏱ {0} min", oldest)}</span>
              </div>
              <div className="flex h-8 items-center gap-1.5">
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-stone-700">{detail}{t.from && ` · ${tr("Cuenta de {0}", t.from)}`}</span>
                {t.alert && <SeenButton tabId={t.tab_id} className="shrink-0 animate-pulse rounded-lg bg-brand px-2 text-sm font-bold leading-8 text-black" />}
                <button type="button" disabled={allDone} onClick={() => mark(t.items.map((i) => i.id))}
                  className="shrink-0 whitespace-nowrap rounded-full border border-stone-400 px-3 text-xs font-semibold leading-[30px] text-stone-900 hover:bg-stone-200 disabled:opacity-50">{tr("Todo listo")}</button>
              </div>
            </div>
            <ul className="flex-1 space-y-2 p-3">
              {t.items.map((i) => { const done = marked.has(i.id); return (
                <li key={i.id}><button type="button" disabled={done} onClick={() => mark([i.id])}
                  className={`flex w-full items-start gap-3 rounded-2xl bg-card p-3 text-left transition ${done ? "opacity-50" : "hover:bg-stone-100 active:scale-[.98]"}`}>
                  <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg text-sm font-bold bg-stone-900 text-page`}>{done ? "✓" : i.quantity}</span>
                  <span className="block min-w-0 flex-1">
                    <span className={`block font-semibold text-stone-900 ${done ? "line-through" : ""}`}>{i.name}</span>
                    {i.modifiers.map((g, k) => (
                      <span key={k} className="mt-1 block text-sm leading-snug text-stone-700">
                        {g.label ? <><span className="font-semibold text-stone-900">{tr(g.label)}:</span> {g.items.join(", ")}</> : g.items.map((x, j) => <span key={j} className="block">+ {x}</span>)}
                      </span>
                    ))}
                    {i.comment && <span className="mt-1 block rounded-md bg-red-50 px-2 py-0.5 text-sm font-semibold text-red-700">⚠ {i.comment}</span>}
                  </span>
                </button></li>
              ); })}
            </ul>
          </div>
        );
      })}
    </div>
    </>
  );
}
