"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { useT } from "@/components/Lang";
import type { KitchenTicket } from "@/lib/pos";
import { minutesSince } from "@/lib/time";
import { markSent } from "./delivery/actions";
import { sourceOf } from "./cocina/source";
import { setKitchenStatus } from "./pos-actions";

type Order = KitchenTicket & { channel_state: string | null; status: string };
type Item = Order["items"][number];

/** A dish just tapped stays crossed out this long, so a wrong tap can be taken back before the kitchen loses the dish. */
const LEAVE_MS = 3000;

/** First page of the waiter (Shanky, 2026-12-31): what the kitchen has for each table and delivery order. A tap = delivered, and it leaves Cocina too. */
export function WaiterHome({ orders, canOpen }: { orders: Order[]; canOpen: boolean }) {
  const tr = useT();
  const [pending, start] = useTransition();
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>()); // dishes that can still be taken back
  const back = (ids: string[]) => setGone((g) => new Set([...g].filter((id) => !ids.includes(id))));

  const deliver = (items: Item[]) => {
    const ids = items.filter((i) => !gone.has(i.id)).map((i) => i.id);
    if (!ids.length) return;
    setNote(null);
    setGone((g) => new Set([...g, ...ids]));
    for (const id of ids) timers.current.set(id, setTimeout(() => {
      timers.current.delete(id);
      start(async () => { try { await setKitchenStatus([id], "served"); } catch { back([id]); setNote({ ok: false, text: tr("No se pudo guardar. Revisa la conexión y toca otra vez.") }); } });
    }, LEAVE_MS));
  };
  const tap = (i: Item) => {
    if (!gone.has(i.id)) return deliver([i]);
    const t = timers.current.get(i.id);
    if (!t) return; // already saved
    clearTimeout(t); timers.current.delete(i.id); back([i.id]);
  };
  const handOver = (o: Order) => start(async () => {
    setNote(null);
    try { const r = await markSent(o.tab_id); setNote(r.ok ? r.message ? { ok: true, text: tr(r.message) } : null : { ok: false, text: tr(r.error) }); }
    catch { setNote({ ok: false, text: tr("No se pudo guardar. Revisa la conexión y toca otra vez.") }); }
  });

  // Mesas always on top, delivery at the bottom (Shanky, 2026-12-31). Inside, the oldest first, so nothing moves while the waiter taps
  const isApp = (o: Order) => !!o.channel || !!o.channel_state;
  const isMesa = (o: Order) => !isApp(o) && (o.service === "enMesa" || o.label.startsWith("Mesa "));
  const sections: [string, Order[]][] = [["Mesas", orders.filter(isMesa)], ["Para llevar", orders.filter((o) => !isMesa(o) && !isApp(o))], ["Delivery", orders.filter(isApp)]];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-stone-900">{tr("Por entregar")}</h1>
        <p className="mt-1 text-sm text-stone-600">{tr("Toca cada plato cuando lo entregues. También sale de Cocina.")}</p>
      </div>
      {note && <p role="status" className={`rounded-xl border p-3 text-sm font-semibold ${note.ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800"}`}>{note.text}</p>}
      {!orders.length && (
        <div className="rounded-2xl border border-dashed border-stone-300 bg-card py-16 text-center text-stone-500">
          <div className="text-4xl">✅</div><p className="mt-2">{tr("No hay nada por entregar")}</p>
        </div>
      )}
      {sections.filter(([, list]) => list.length).map(([heading, list]) => (
      <section key={heading} aria-label={tr(heading)}>
      <h2 className="mb-2 eyebrow text-brand">{tr(heading)}</h2>
      <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {list.map((o) => {
          const { title, detail, look } = sourceOf(o), app = isApp(o);
          const ready = o.items.filter((i) => i.kitchen_status === "ready"), left = ready.filter((i) => !gone.has(i.id));
          const name = <span className="src-name min-w-0 truncate text-xl font-extrabold leading-6">{tr(title)}</span>;
          return (
            <article key={o.tab_id} aria-label={tr(title)} className="mesa-free overflow-hidden rounded-3xl border">
              <div className={`src-head px-4 pb-2 pt-2.5 ${look}`}>
                <div className="flex items-center justify-between gap-2">
                  {canOpen && o.status === "open" ? <Link prefetch={false} href={`/cuenta/${o.tab_id}`} className="flex min-w-0">{name}</Link> : name}
                  <span className={`shrink-0 whitespace-nowrap rounded-full px-2.5 text-sm font-bold leading-6 ${ready.length ? "bg-emerald-600 text-white" : "bg-stone-200 text-stone-900"}`}>{tr("{0} de {1} listos", ready.length, o.items.length)}</span>
                </div>
                <div className="mt-1 flex h-8 items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-stone-700">{detail}</span>
                  {!app && left.length > 1 && <button type="button" onClick={() => deliver(left)} className="shrink-0 whitespace-nowrap rounded-full border border-stone-400 px-3 text-xs font-semibold leading-[30px] text-stone-900 hover:bg-stone-200">{tr("Todo entregado")}</button>}
                </div>
              </div>
              <ul className="space-y-1.5 p-2.5 pt-1">
                {o.items.map((i) => {
                  const done = gone.has(i.id), isReady = i.kitchen_status === "ready";
                  const row = <>
                    <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg text-sm font-bold ${isReady ? "bg-emerald-600 text-white" : "bg-stone-900 text-page"}`}>{done ? "✓" : i.quantity}</span>
                    <span className="min-w-0 flex-1">
                      <span className={`block py-1 font-semibold leading-6 text-stone-900 ${done ? "line-through" : ""}`}>{i.name}</span>
                      {i.modifiers.length > 0 && <span className="block text-sm leading-snug text-stone-700">{i.modifiers.flatMap((g) => g.items).join(", ")}</span>}
                      {i.comment && <span className="block text-sm font-semibold text-red-700">⚠ {i.comment}</span>}
                    </span>
                    <span className={`shrink-0 text-xs font-bold leading-8 ${done ? "text-stone-900 underline" : isReady ? "text-emerald-700" : "text-stone-600"}`}>{done ? tr("Deshacer") : isReady ? tr("Listo") : tr("En cocina {0} min", minutesSince(i.sent_to_kitchen_at))}</span>
                  </>;
                  const look = `flex w-full items-start gap-2.5 rounded-xl p-1.5 pr-3 text-left ${isReady ? "kitchen-done" : "bg-card"}`;
                  return <li key={i.id}>{app ? <div className={look}>{row}</div> : <button type="button" onClick={() => tap(i)} className={`${look} transition active:scale-[.98] ${done ? "opacity-60" : ""}`}>{row}</button>}</li>;
                })}
              </ul>
              {/* Delivery orders leave whole: this also tells the delivery app's list and closes the cuenta, as in Delivery */}
              {app && o.channel_state === "ready" && (
                <div className="px-3 pb-3"><button type="button" disabled={pending} onClick={() => handOver(o)} className="w-full rounded-2xl bg-brand py-3 text-sm font-bold text-black disabled:opacity-60">{o.service === "paraLlevar" ? tr("Entregado al cliente") : tr("Entregado al repartidor")}</button></div>
              )}
            </article>
          );
        })}
      </div>
      </section>
      ))}
    </div>
  );
}
