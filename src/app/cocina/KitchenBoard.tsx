"use client";

import { useT } from "@/components/Lang";
import type { KitchenTicket } from "@/lib/pos";
import { sourceOf } from "./source";
import { useReady } from "./useReady";
import { minutesSince } from "@/lib/time";

/** A tap on a dish marks it Listo (no button per dish, Shanky 2026-12-30): crossed out, it stays. With everything Listo the green button becomes "Entregar" and the order leaves (Shanky, 2027-01-02). */
export function KitchenBoard({ tickets }: { tickets: KitchenTicket[] }) {
  const tr = useT();
  const { shown, isReady, mark, deliver, isLocked, failed, note } = useReady(tickets);

  if (shown.length === 0) return (
    <div className="rounded-2xl border border-dashed border-stone-300 bg-card py-16 text-center text-stone-500">
      <div className="text-4xl">✅</div><p className="mt-2">{tr("No hay pedidos pendientes")}</p>
    </div>
  );

  return (
    <>
    {failed && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-800">{tr("No se pudo guardar. Revisa la conexión y toca otra vez.")}</p>}
    {note && <p role="status" className="rounded-xl border border-brand bg-card p-3 text-sm font-semibold text-stone-900">{tr(note)}</p>}
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {shown.map((t) => {
        const cooking = t.items.filter((i) => !isReady(i)), allDone = !cooking.length;
        const oldest = Math.max(0, ...cooking.map((i) => minutesSince(i.sent_to_kitchen_at)));
        const late = allDone ? "bg-stone-200 text-stone-900" : oldest >= 20 ? "bg-red-500 text-white" : oldest >= 10 ? "bg-[#ff9500] text-black" : "bg-stone-200 text-stone-900";
        const { title, number, who, look } = sourceOf(t), about = [who, t.from].filter(Boolean).join(" · ");
        return (
          <div key={t.tab_id} className="mesa-free flex flex-col overflow-hidden rounded-3xl border">
            {/* Every header has the same two lines and the same height: where it comes from and its number, in the app's colour; the time and the next step */}
            <div className={`src-head flex h-12 shrink-0 items-center justify-between gap-3 px-4 text-xl font-extrabold ${look}`}>
              <span className="min-w-0 truncate">{tr(title)}</span><span className="max-w-[55%] shrink-0 truncate">{number}</span>
            </div>
            <div className="flex h-[52px] shrink-0 items-center gap-2 px-3 pt-1">
              <span className={`shrink-0 whitespace-nowrap rounded-full px-2.5 text-sm font-bold leading-7 ${late}`}>{allDone ? `✓ ${tr("Listo")}` : tr("⏱ {0} min", oldest)}</span>
              <span className="min-w-0 flex-1 truncate text-sm font-semibold text-stone-700">{about}</span>
              {allDone
                ? <button type="button" disabled={isLocked(t.items)} onClick={() => deliver(t.items)} className="shrink-0 whitespace-nowrap rounded-full bg-brand px-4 text-sm font-bold leading-9 text-black disabled:opacity-50">{tr("Entregar")} →</button>
                : <button type="button" onClick={() => mark(t.items)} className="shrink-0 whitespace-nowrap rounded-full bg-emerald-600 px-4 text-sm font-bold leading-9 text-white">✓ {tr("Todo listo")}</button>}
            </div>
            <ul className="flex-1 space-y-2 p-3">
              {t.items.map((i) => { const done = isReady(i); return (
                <li key={i.id}><button type="button" disabled={done} onClick={() => mark([i])}
                  className={`flex w-full items-start gap-3 rounded-2xl p-3 text-left transition ${done ? "kitchen-done" : "bg-card hover:bg-stone-100 active:scale-[.98]"}`}>
                  <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg text-sm font-bold ${done ? "bg-emerald-600 text-white" : "bg-stone-900 text-page"}`}>{done ? "✓" : i.quantity}</span>
                  <span className={`block min-w-0 flex-1 ${done ? "opacity-70" : ""}`}>
                    <span className={`block font-semibold text-stone-900 ${done ? "line-through decoration-2" : ""}`}>{done && i.quantity > 1 ? `${i.quantity}× ` : ""}{i.name}</span>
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
