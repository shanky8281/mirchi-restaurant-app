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

const head = "src-head flex h-12 items-center justify-between gap-3 px-4 text-xl font-extrabold";
const isApp = (o: Order) => !!o.channel || !!o.channel_state;
const isMesa = (o: Order) => !isApp(o) && (o.service === "enMesa" || o.label.startsWith("Mesa "));

/** First page of the waiter (Shanky, 2026-12-31): what the kitchen has for each table and delivery order. A tap = delivered, and it leaves Cocina too. */
export function WaiterHome({ orders, tables, canOpen }: { orders: Order[]; /** Tables with an open cuenta */ tables: { name: string; tab: string; items: number; unsent: number }[]; canOpen: boolean }) {
  const tr = useT();
  const [pending, start] = useTransition();
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const [marked, setMarked] = useState<ReadonlySet<string>>(new Set()); // Listo tapped here
  const [locked, setLocked] = useState<ReadonlySet<string>>(new Set());
  const [picked, setPicked] = useState<string | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>()); // dishes that can still be taken back
  const back = (ids: string[]) => setGone((g) => new Set([...g].filter((id) => !ids.includes(id))));

  const deliver = (o: Order, items: Item[]) => {
    if (isMesa(o)) setPicked(o.tab_id); // it stays open while it is being served
    const ids = items.filter((i) => !gone.has(i.id)).map((i) => i.id);
    if (!ids.length) return;
    setNote(null);
    setGone((g) => new Set([...g, ...ids]));
    for (const id of ids) timers.current.set(id, setTimeout(() => {
      timers.current.delete(id);
      start(async () => { try { await setKitchenStatus([id], "served"); } catch { back([id]); setNote({ ok: false, text: tr("No se pudo guardar. Revisa la conexión y toca otra vez.") }); } });
    }, LEAVE_MS));
  };
  const tap = (o: Order, i: Item) => {
    if (!gone.has(i.id)) return deliver(o, [i]);
    const t = timers.current.get(i.id);
    if (!t) return; // already saved
    clearTimeout(t); timers.current.delete(i.id); back([i.id]);
  };
  const isReady = (i: Item) => i.kitchen_status === "ready" || marked.has(i.id);
  const markReady = (items: Item[]) => {
    const ids = items.map((i) => i.id), drop = (x: ReadonlySet<string>) => new Set([...x].filter((id) => !ids.includes(id)));
    setNote(null); setMarked((m) => new Set([...m, ...ids])); setLocked((l) => new Set([...l, ...ids]));
    setTimeout(() => setLocked(drop), 1500); // a double tap must not deliver
    start(async () => { try { await setKitchenStatus(ids, "ready"); } catch { setMarked(drop); setNote({ ok: false, text: tr("No se pudo guardar. Revisa la conexión y toca otra vez.") }); } });
  };
  const handOver = (o: Order) => start(async () => {
    setNote(null);
    try { const r = await markSent(o.tab_id); setNote(r.ok ? r.message ? { ok: true, text: tr(r.message) } : null : { ok: false, text: tr(r.error) }); }
    catch { setNote({ ok: false, text: tr("No se pudo guardar. Revisa la conexión y toca otra vez.") }); }
  });

  // Running mesas on top and only the tapped one open; delivery at the bottom (Shanky, 2026-12-31). The oldest first, so nothing moves while the waiter taps
  const running = new Map<string, { names: string[]; order?: Order; items: number; unsent: number }>();
  for (const t of tables) running.set(t.tab, { names: [...(running.get(t.tab)?.names ?? []), t.name], order: orders.find((o) => o.tab_id === t.tab), items: t.items, unsent: t.unsent });
  for (const o of orders.filter(isMesa)) if (!running.has(o.tab_id)) running.set(o.tab_id, { names: [o.label.replace(/^Mesa /, "")], order: o, items: o.items.length, unsent: 0 }); // paid before the food came out
  // Until a mesa is tapped: the first with something Listo, or the one waiting longest
  const first = orders.filter(isMesa);
  const chosen = picked ?? (first.find((o) => o.items.some((i) => i.kitchen_status === "ready")) ?? first[0])?.tab_id ?? [...running.keys()][0];
  const chosenOrder = running.get(chosen ?? "")?.order;
  const sections: [string, Order[]][] = [["", chosenOrder ? [chosenOrder] : []], ["Para llevar", orders.filter((o) => !isMesa(o) && !isApp(o))], ["Delivery", orders.filter(isApp)]];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-stone-900">{tr("Por entregar")}</h1>
        <p className="mt-1 text-sm text-stone-600">{tr("Toca cada plato cuando lo entregues. También sale de Cocina.")}</p>
      </div>
      {note && <p role="status" className={`rounded-xl border p-3 text-sm font-semibold ${note.ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800"}`}>{note.text}</p>}
      {running.size > 0 && (
        <section aria-label={tr("Mesas en curso")}>
          <h2 className="mb-2 eyebrow text-brand">{tr("Mesas en curso")} · {running.size}</h2>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10">
            {[...running.entries()].map(([tab, m]) => {
              const left = (m.order?.items ?? []).filter((i) => !gone.has(i.id)), ready = left.filter(isReady).length, on = tab === chosen;
              return (
                <button key={tab} type="button" aria-pressed={on} aria-label={tr("Mesa {0}", m.names.join(", "))} onClick={() => setPicked(tab)}
                  className={`flex min-h-[68px] flex-col items-center justify-center gap-1 rounded-xl border px-1 py-2 ${on ? "border-brand bg-brand text-black" : "mesa-free text-stone-900"}`}>
                  <span className="max-w-full truncate text-2xl font-extrabold leading-none">{m.names.join(", ")}</span>
                  <span className={`whitespace-nowrap rounded-full px-2 text-[11px] font-bold leading-[18px] ${ready ? "bg-emerald-600 text-white" : on ? "text-black" : "text-stone-600"}`}>
                    {ready ? ready === 1 ? tr("1 listo") : tr("{0} listos", ready) : left.length ? tr("{0} en cocina", left.length) : m.unsent ? tr("{0} sin enviar", m.unsent) : m.items ? tr("Entregado") : tr("Sin pedido")}</span>
                </button>
              );
            })}
          </div>
          {!chosenOrder && <p className="mt-4 rounded-2xl border border-dashed border-stone-300 bg-card py-6 text-center text-sm text-stone-600">{running.has(chosen ?? "") ? tr("Mesa {0}: no hay nada por entregar.", running.get(chosen!)!.names.join(", ")) : tr("Mesa entregada. Toca otra mesa.")}</p>}
        </section>
      )}
      {!orders.length && !running.size && (
        <div className="rounded-2xl border border-dashed border-stone-300 bg-card py-16 text-center text-stone-500">
          <div className="text-4xl">✅</div><p className="mt-2">{tr("No hay nada por entregar")}</p>
        </div>
      )}
      {sections.filter(([, list]) => list.length).map(([heading, list]) => (
      <section key={heading} aria-label={tr(heading || "Mesas")}>
      {heading && <h2 className="mb-2 eyebrow text-brand">{tr(heading)}</h2>}
      <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {list.map((o) => {
          const { title, number, who, look } = sourceOf(o), app = isApp(o);
          const ready = o.items.filter(isReady), cooking = o.items.filter((i) => !isReady(i)), left = ready.filter((i) => !gone.has(i.id));
          const name = <><span className="min-w-0 truncate">{tr(title)}</span><span className="max-w-[55%] shrink-0 truncate">{number}</span></>;
          return (
            <article key={o.tab_id} aria-label={tr(title)} className="mesa-free overflow-hidden rounded-3xl border">
              {canOpen && o.status === "open" ? <Link prefetch={false} href={`/cuenta/${o.tab_id}`} className={`${head} ${look}`}>{name}</Link> : <div className={`${head} ${look}`}>{name}</div>}
              <div className="flex h-[52px] items-center gap-2 px-3 pt-1">
                <span className={`shrink-0 whitespace-nowrap rounded-full px-2.5 text-sm font-bold leading-7 ${ready.length ? "bg-emerald-600 text-white" : "bg-stone-200 text-stone-900"}`}>{tr("{0} de {1} listos", ready.length, o.items.length)}</span>
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-stone-700">{who}</span>
                {/* The same next step as in Cocina */}
                {cooking.some((i) => !gone.has(i.id)) ? <button type="button" onClick={() => markReady(cooking)} className="shrink-0 whitespace-nowrap rounded-full bg-emerald-600 px-4 text-sm font-bold leading-9 text-white">✓ {tr("Todo listo")}</button>
                  : !app && left.length > 0 && <button type="button" disabled={left.some((i) => locked.has(i.id))} onClick={() => deliver(o, left)} className="shrink-0 whitespace-nowrap rounded-full bg-brand px-4 text-sm font-bold leading-9 text-black disabled:opacity-50">{tr("Entregar")} →</button>}
              </div>
              <ul className="space-y-1.5 p-2.5 pt-1">
                {o.items.map((i) => {
                  const done = gone.has(i.id), readyNow = isReady(i);
                  const row = <>
                    <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg text-sm font-bold ${readyNow ? "bg-emerald-600 text-white" : "bg-stone-900 text-page"}`}>{done ? "✓" : i.quantity}</span>
                    <span className="min-w-0 flex-1">
                      <span className={`block py-1 font-semibold leading-6 text-stone-900 ${done ? "line-through" : ""}`}>{i.name}</span>
                      {i.modifiers.length > 0 && <span className="block text-sm leading-snug text-stone-700">{i.modifiers.flatMap((g) => g.items).join(", ")}</span>}
                      {i.comment && <span className="block text-sm font-semibold text-red-700">⚠ {i.comment}</span>}
                    </span>
                    <span className={`shrink-0 text-xs font-bold leading-8 ${done ? "text-stone-900 underline" : readyNow ? "text-emerald-700" : "text-stone-600"}`}>{done ? tr("Deshacer") : readyNow ? tr("Listo") : tr("En cocina {0} min", minutesSince(i.sent_to_kitchen_at))}</span>
                  </>;
                  const look = `flex w-full items-start gap-2.5 rounded-xl p-1.5 pr-3 text-left ${readyNow ? "kitchen-done" : "bg-card"}`;
                  return <li key={i.id}>{app ? <div className={look}>{row}</div> : <button type="button" onClick={() => tap(o, i)} className={`${look} transition active:scale-[.98] ${done ? "opacity-60" : ""}`}>{row}</button>}</li>;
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
