"use client";

import { useTransition } from "react";
import type { KitchenTicket } from "@/lib/pos";
import { setKitchenStatus } from "../pos-actions";
import { minutesSince } from "@/lib/time";

const next: Record<string, "preparing" | "ready" | "served"> = { new: "preparing", preparing: "ready", ready: "served" };
const label: Record<string, string> = { new: "Preparar", preparing: "Listo", ready: "Entregar" };
const color: Record<string, string> = { new: "bg-white", preparing: "bg-amber-100", ready: "bg-green-100" };

export function KitchenBoard({ tickets }: { tickets: KitchenTicket[] }) {
  const [pending, start] = useTransition();
  const move = (ids: string[], status: "preparing" | "ready" | "served") => start(() => setKitchenStatus(ids, status));

  if (tickets.length === 0) return <p className="text-stone-500">No hay pedidos pendientes. 🎉</p>;

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {tickets.map((t) => {
        const oldest = Math.max(...t.items.map((i) => minutesSince(i.sent_to_kitchen_at)));
        const allReady = t.items.every((i) => i.kitchen_status === "ready");
        return (
          <div key={t.tab_id} className="flex flex-col rounded-xl bg-white shadow-sm">
            <div className={`flex items-center justify-between rounded-t-xl px-4 py-2 text-white ${oldest >= 20 ? "bg-red-700" : oldest >= 10 ? "bg-amber-600" : "bg-stone-800"}`}>
              <span className="font-bold">{t.label}</span>
              <span className="text-sm">{oldest} min</span>
            </div>
            <ul className="flex-1 divide-y">
              {t.items.map((i) => (
                <li key={i.id} className={`flex items-start gap-2 px-4 py-2 ${color[i.kitchen_status]}`}>
                  <div className="flex-1">
                    <div className="font-semibold">{i.quantity}× {i.name}</div>
                    {i.modifiers.map((m, k) => <div key={k} className="text-sm text-stone-600">+ {m}</div>)}
                    {i.comment && <div className="text-sm font-medium text-red-700">“{i.comment}”</div>}
                  </div>
                  <button disabled={pending} onClick={() => move([i.id], next[i.kitchen_status])}
                    className="rounded border px-2 py-1 text-xs">{label[i.kitchen_status]} →</button>
                </li>
              ))}
            </ul>
            <div className="grid grid-cols-2 gap-2 p-3">
              <button disabled={pending} onClick={() => move(t.items.filter((i) => i.kitchen_status === "new").map((i) => i.id), "preparing")}
                className="rounded bg-amber-500 py-2 text-sm font-semibold text-white">Preparar todo</button>
              {allReady ? (
                <button disabled={pending} onClick={() => move(t.items.map((i) => i.id), "served")}
                  className="rounded bg-stone-800 py-2 text-sm font-semibold text-white">Entregado</button>
              ) : (
                <button disabled={pending} onClick={() => move(t.items.map((i) => i.id), "ready")}
                  className="rounded bg-green-700 py-2 text-sm font-semibold text-white">Todo listo</button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
