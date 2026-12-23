"use client";

import { useT } from "@/components/Lang";
import { useTransition } from "react";
import type { KitchenTicket } from "@/lib/pos";
import { setKitchenStatus } from "../pos-actions";
import { minutesSince } from "@/lib/time";

const next: Record<string, "preparing" | "ready" | "served"> = { new: "preparing", preparing: "ready", ready: "served" };
const label: Record<string, string> = { new: "Preparar", preparing: "Listo", ready: "Entregar" };

/**
 * Who sees which button:
 * - Table orders: cooks (cocina) Preparar and Listo; waiters (entregar) only Entregar, once cocina marked it Listo.
 * - Delivery orders: cooks Preparar, Listo and Entregado; waiters only look.
 */
export function KitchenBoard({ tickets, cook, serve }: { tickets: KitchenTicket[]; cook: boolean; serve: boolean }) {
  const tr = useT();
  const [pending, start] = useTransition();
  const move = (ids: string[], status: "preparing" | "ready" | "served") => start(() => setKitchenStatus(ids, status));

  if (tickets.length === 0) return (
    <div className="rounded-2xl border border-dashed border-stone-300 bg-card py-16 text-center text-stone-500">
      <div className="text-4xl">✅</div><p className="mt-2">{tr("No hay pedidos pendientes")}</p>
    </div>
  );

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {tickets.map((t) => {
        const oldest = Math.max(...t.items.map((i) => minutesSince(i.sent_to_kitchen_at)));
        const allReady = t.items.every((i) => i.kitchen_status === "ready");
        const delivery = !!t.channel;
        const canCook = cook;
        const canServe = delivery ? cook : serve;
        const itemButton = (status: string) => status === "ready" ? canServe : canCook;
        const head = allReady ? "bg-emerald-600" : oldest >= 20 ? "bg-red-500" : oldest >= 10 ? "bg-amber-600" : "bg-neutral-700";
        return (
          <div key={t.tab_id} className="flex flex-col overflow-hidden rounded-2xl border border-stone-200 bg-card shadow-sm">
            <div className={`flex items-center justify-between px-4 py-3 text-white ${head}`}>
              <span className="min-w-0"><span className="block text-lg font-bold">{tr(t.label)}</span>{t.from && <span className="block text-xs font-semibold text-white/80">{tr("Cuenta de {0} #{1}", t.from, t.code)}</span>}</span>
              <span className="shrink-0 rounded-full bg-black/30 px-2.5 py-0.5 text-sm font-semibold">{tr("⏱ {0} min", oldest)}</span>
            </div>
            <ul className="flex-1 divide-y divide-stone-100">
              {t.items.map((i) => (
                <li key={i.id} className={`flex items-start gap-3 px-4 py-3 ${i.kitchen_status === "ready" ? "bg-emerald-50" : i.kitchen_status === "preparing" ? "bg-amber-50" : ""}`}>
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-stone-900 text-sm font-bold text-black">{i.quantity}</span>
                  <div className="min-w-0 flex-1">
                    <div className={`font-semibold text-stone-900 ${i.kitchen_status === "ready" ? "line-through decoration-emerald-600" : ""}`}>{i.name}</div>
                    {i.modifiers.map((g, k) => (
                      <div key={k} className="mt-1 text-sm leading-snug text-stone-700">
                        {g.label ? <><span className="font-semibold text-stone-900">{tr(g.label)}:</span> {g.items.join(", ")}</> : g.items.map((x, j) => <div key={j}>+ {x}</div>)}
                      </div>
                    ))}
                    {i.comment && <div className="mt-1 rounded-md bg-red-50 px-2 py-0.5 text-sm font-semibold text-red-700">⚠ {i.comment}</div>}
                  </div>
                  {itemButton(i.kitchen_status) && <button disabled={pending} onClick={() => move([i.id], next[i.kitchen_status])}
                    className={`shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                      i.kitchen_status === "new" ? "bg-amber-100 text-amber-800" : i.kitchen_status === "preparing" ? "bg-emerald-100 text-emerald-800" : "bg-stone-100 text-stone-700"}`}>
                    {tr(label[i.kitchen_status])}
                  </button>}
                </li>
              ))}
            </ul>
            {(canCook || (canServe && allReady)) && <div className={`grid gap-2 border-t border-stone-100 p-3 ${canCook && !(allReady && !canServe) ? "grid-cols-2" : "grid-cols-1"}`}>
              {canCook && <button disabled={pending || !t.items.some((i) => i.kitchen_status === "new")} onClick={() => move(t.items.filter((i) => i.kitchen_status === "new").map((i) => i.id), "preparing")}
                className="rounded-xl bg-amber-500 py-2.5 text-sm font-bold text-black disabled:bg-stone-100 disabled:text-stone-400">{tr("Preparar todo")}</button>}
              {allReady ? canServe && (
                <button disabled={pending} onClick={() => move(t.items.map((i) => i.id), "served")}
                  className="rounded-xl bg-stone-900 py-2.5 text-sm font-bold text-black">{tr("Entregado ✓")}</button>
              ) : canCook && (
                <button disabled={pending} onClick={() => move(t.items.map((i) => i.id), "ready")}
                  className="rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white">{tr("Todo listo")}</button>
              )}
            </div>}
            {!canCook && !canServe && <div className="border-t border-stone-100 px-4 py-2.5 text-center text-xs text-stone-500">{tr("Delivery: lo entrega cocina")}</div>}
            {!canCook && canServe && !allReady && <div className="border-t border-stone-100 px-4 py-2.5 text-center text-xs text-stone-500">{tr("Esperando que cocina marque Listo")}</div>}
          </div>
        );
      })}
    </div>
  );
}
