"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useT } from "@/components/Lang";
import type { KitchenTicket } from "@/lib/pos";
import { TZ, minutesSince } from "@/lib/time";
import { sourceOf } from "../source";
import { useReady } from "../useReady";
import { placeOrders, type Placed } from "./layout-orders";

type Item = KitchenTicket["items"][number];

/** Time bar of each small box: orange after 20 minutes, red after 30. */
const barOf = (min: number) => (min >= 30 ? "bg-red-500 text-white" : min >= 20 ? "bg-[#ff9500] text-black" : "bg-stone-200 text-stone-900");

/** Dishes sent to the kitchen together. What the customer orders later is another round, with its own time. */
function roundsOf(t: KitchenTicket): Item[][] {
  const rounds: Item[][] = [];
  let last = NaN;
  const place = new Map(t.items.map((i, n) => [i.id, n])); // they come sorted: combos first, drinks last
  for (const i of [...t.items].sort((a, b) => +new Date(a.sent_to_kitchen_at) - +new Date(b.sent_to_kitchen_at))) {
    const sent = +new Date(i.sent_to_kitchen_at);
    if (sent - last < 60_000) rounds[rounds.length - 1].push(i); else rounds.push([i]);
    last = sent;
  }
  return rounds.map((r) => r.sort((a, b) => place.get(a.id)! - place.get(b.id)!));
}

// Letters get smaller, step by step, only when the orders don't fit the screen
const BASE_FONT = "clamp(14px,1.15vw,44px)";
const SCALES = [1, 0.92, 0.84, 0.76, 0.68];
const COLUMN_REM = 18;
export function TvBoard({ tickets: all }: { tickets: KitchenTicket[] }) {
  const tr = useT();
  const { shown: tickets, isReady, mark, deliver, isLocked } = useReady(all);
  const board = useRef<HTMLDivElement>(null), ruler = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<{ key: string; column: number; gap: number; placed: Placed[]; below: number } | null>(null);
  const [screen, setScreen] = useState(0);

  const orders = tickets.map((t) => ({ t, rounds: roundsOf(t) }));
  // Measured again only when the dishes or the screen change, not on every refresh
  const key = JSON.stringify([screen, tr.lang, tickets.map((t) => [t.tab_id, t.label, t.items.map((i) => [i.id, i.name, i.comment])])]);

  useEffect(() => {
    const again = () => setScreen((n) => n + 1);
    window.addEventListener("resize", again);
    void document.fonts.ready.then(again);
    return () => { window.removeEventListener("resize", again); document.documentElement.style.fontSize = ""; };
  }, []);

  useLayoutEffect(() => {
    const el = board.current, r = ruler.current, root = document.documentElement;
    if (!el || !r) return;
    const high = (x: Element) => x.getBoundingClientRect().height;
    for (const scale of SCALES) {
      root.style.fontSize = `calc(${BASE_FONT} * ${scale})`;
      const rem = parseFloat(getComputedStyle(root).fontSize);
      const gap = 0.75 * rem, width = el.clientWidth, height = el.clientHeight;
      const columns = Math.max(1, Math.floor((width + gap) / (COLUMN_REM * rem + gap)));
      const column = (width - gap * (columns - 1)) / columns;
      r.style.width = `${column}px`;
      const sizes = [...r.querySelectorAll("[data-order]")].map((o) => ({ rounds: [...o.querySelectorAll("[data-round]")].map((x) => [...x.children].map(high)) }));
      const frame = high(r.querySelector("[data-frame]")!), bar = high(r.querySelector("[data-bar]")!) + 2; // 2: border of the small box
      const { placed, fits } = placeOrders(sizes, columns, height, { frame, bar, inner: 0.5 * rem, gap });
      if (fits || scale === SCALES[SCALES.length - 1]) {
        setLayout({ key, column, gap, placed, below: placed.filter((p) => p.y + p.height > height + 1).length });
        return;
      }
    }
  }, [key]);

  if (tickets.length === 0) return (
    <div className="rounded-2xl border border-dashed border-stone-300 bg-card py-16 text-center text-stone-500">
      <div className="text-4xl">✅</div><p className="mt-2">{tr("No hay pedidos pendientes")}</p>
    </div>
  );

  const at = (i: Item) => new Date(i.sent_to_kitchen_at).toLocaleTimeString("es-CL", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const header = (t: KitchenTicket) => {
    const { title, number, who, look } = sourceOf(t);
    return (
      <div className={`src-head px-3 py-1.5 ${look}`}>
        <div className="flex items-center justify-between gap-2 text-xl font-extrabold leading-tight"><span className="min-w-0 truncate">{tr(title)}</span><span className="max-w-[55%] shrink-0 truncate">{number}</span></div>
        {/* Always two lines, so every header is as high as the one that is measured */}
        <div className="truncate text-sm font-semibold leading-tight">{[who, t.from && tr("Cuenta de {0}", t.from)].filter(Boolean).join(" · ") || "\u00a0"}</div>
      </div>
    );
  };
  // Its button marks the dishes of this small box only
  const bar = (items: Item[], name: string, part: string) => {
    const cooking = items.filter((i) => !isReady(i)), min = Math.max(0, ...cooking.map((i) => minutesSince(i.sent_to_kitchen_at)));
    return (
      <div data-bar className={`flex items-center gap-2 whitespace-nowrap py-1 pl-2.5 pr-1 text-sm font-bold ${cooking.length ? barOf(min) : "bg-stone-200 text-stone-900"}`}>
        <span className="min-w-0 flex-1 truncate">{name}</span>
        {part && <span>{part}</span>}
        {cooking.length > 0 && <span>{tr("⏱ {0} min", min)}</span>}
        {cooking.length ? <button onClick={() => mark(items)} className="rounded-full border border-white/60 bg-emerald-600 px-2.5 py-0.5 text-xs font-bold text-white">✓ {tr("Todo listo")}</button>
          : <button disabled={isLocked(items)} onClick={() => deliver(items)} className="rounded-full border border-black/40 bg-brand px-2.5 py-0.5 text-xs font-bold text-black disabled:opacity-50">{tr("Entregar")} →</button>}
      </div>
    );
  };
  const dish = (i: Item) => {
    const done = isReady(i);
    return (
      <li key={i.id} className="border-b border-stone-200 last:border-b-0">
        <button type="button" disabled={done} onClick={() => mark([i])}
          className={`relative flex w-full items-start gap-2.5 px-2.5 py-1.5 text-left ${done ? "kitchen-done" : "hover:bg-stone-100 active:bg-stone-200"}`}>
          <span className={`grid h-7 min-w-7 shrink-0 place-items-center rounded-lg px-1 text-base font-bold ${done ? "bg-emerald-600 text-white" : "bg-stone-900 text-page"}`}>{done ? "✓" : i.quantity}</span>
          <span className={`min-w-0 flex-1 break-words ${done ? "opacity-70" : ""}`}>
            <span className={`block text-base font-semibold leading-7 text-stone-900 ${done ? "line-through decoration-2" : ""}`}>{done && i.quantity > 1 ? `${i.quantity}× ` : ""}{i.name}</span>
            {i.modifiers.map((g, k) => (
              <span key={k} className="block text-sm leading-snug text-stone-700">
                {g.label ? <><span className="font-semibold text-stone-900">{tr(g.label)}:</span> {g.items.join(", ")}</> : g.items.map((x, j) => <span key={j} className="block">+ {x}</span>)}
              </span>
            ))}
            {i.comment && <span className="my-0.5 block rounded-md bg-red-50 px-2 text-sm font-semibold text-red-700">⚠ {i.comment}</span>}
          </span>
        </button>
      </li>
    );
  };

  const current = layout?.key === key ? layout : null;
  return (
    <div ref={board} className="relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden no-scrollbar">
      {current && orders.map(({ t, rounds }, n) => {
        const p = current.placed[n];
        const parts = rounds.map((_, r) => p.columns.flat().filter((x) => x.round === r));
        return (
          <section key={t.tab_id} className="mesa-free absolute flex flex-col overflow-hidden rounded-2xl border-2"
            style={{ left: p.x * (current.column + current.gap), top: p.y, width: p.span * current.column + (p.span - 1) * current.gap, height: p.height }}>
            {header(t)}
            <div className="flex flex-1 items-start gap-2 p-2">
              {p.columns.map((pieces, c) => (
                <div key={c} className="min-w-0 flex-1 basis-0 space-y-2">
                  {pieces.map((x) => {
                    const items = rounds[x.round], of = parts[x.round];
                    return (
                      <div key={`${x.round}-${x.from}`} className="overflow-hidden rounded-xl border border-stone-300 bg-card">
                        {bar(items.slice(x.from, x.to), x.round ? tr("+ Agregado {0}", at(items[0])) : tr("Pedido {0}", at(items[0])), of.length > 1 ? `${of.indexOf(x) + 1}/${of.length}` : "")}
                        <ul>{items.slice(x.from, x.to).map(dish)}</ul>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </section>
        );
      })}
      {current && current.below > 0 && <div className="sticky top-[calc(100%-2.5rem)] z-10 mx-auto w-fit rounded-full bg-brand px-4 py-1 text-base font-bold text-black">{tr("↓ {0} más abajo", current.below)}</div>}

      {/* Every dish once, unseen and one column wide, to know how high it is */}
      <div ref={ruler} aria-hidden inert className="pointer-events-none invisible absolute left-0 top-0 h-0 overflow-hidden">
        <div data-frame className="border-2">{header(orders[0].t)}<div className="h-4" /></div>
        {bar(orders[0].rounds[0], "0", "")}
        {orders.map(({ t, rounds }) => (
          <div key={t.tab_id} data-order className="border-2 px-2">{rounds.map((items, r) => <div key={r} className="border"><ul data-round>{items.map(dish)}</ul></div>)}</div>
        ))}
      </div>
    </div>
  );
}
