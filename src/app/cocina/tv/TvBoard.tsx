"use client";

import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { useT } from "@/components/Lang";
import { SeenButton } from "@/components/sound";
import type { KitchenTicket } from "@/lib/pos";
import { TZ, minutesSince } from "@/lib/time";
import { setKitchenStatus } from "../../pos-actions";
import { placeOrders, type Placed } from "./layout-orders";

type Item = KitchenTicket["items"][number];

/** Colour of the outer box: where the order comes from. Never orange or red, those are for late orders. */
const COLOR: Record<string, string> = {
  mesa: "#1d5fd6", ubereats: "#04803f", rappi: "#c2257a", pedidosya: "#7a3fd1", web: "#0b7285", counter: "#5b6472",
};
const colorOf = (t: KitchenTicket) => COLOR[t.channel ?? (t.label.startsWith("Mesa ") ? "mesa" : "counter")] ?? COLOR.counter;

/** Time bar of each small box: orange after 20 minutes, red after 30. */
const barOf = (min: number) => (min >= 30 ? "bg-red-500 text-white" : min >= 20 ? "bg-[#ff9500] text-black" : "bg-stone-200 text-stone-900");

/** Dishes sent to the kitchen together. What the customer orders later is another round, with its own time. */
function roundsOf(t: KitchenTicket): Item[][] {
  const rounds: Item[][] = [];
  let last = NaN;
  for (const i of [...t.items].sort((a, b) => +new Date(a.sent_to_kitchen_at) - +new Date(b.sent_to_kitchen_at))) {
    const sent = +new Date(i.sent_to_kitchen_at);
    if (sent - last < 60_000) rounds[rounds.length - 1].push(i); else rounds.push([i]);
    last = sent;
  }
  return rounds;
}

// Letters get smaller, step by step, only when the orders don't fit the screen
const BASE_FONT = "clamp(14px,1.15vw,44px)";
const SCALES = [1, 0.92, 0.84, 0.76, 0.68];
const COLUMN_REM = 18;
/** A clicked dish stays green this long, and a second click undoes it, before it leaves the screen. */
const UNDO_MS = 4000;

export function TvBoard({ tickets }: { tickets: KitchenTicket[] }) {
  const tr = useT();
  const [, start] = useTransition();
  const [marked, setMarked] = useState<ReadonlySet<string>>(new Set());
  const clicks = useRef(new Map<string, symbol>()); // which click marked each dish: an undone one is not sent
  const unmark = (ids: string[]) => {
    for (const id of ids) clicks.current.delete(id);
    setMarked((m) => new Set([...m].filter((id) => !ids.includes(id))));
  };
  const mark = (ids: string[]) => {
    const click = Symbol();
    for (const id of ids) clicks.current.set(id, click);
    setMarked((m) => new Set([...m, ...ids]));
    setTimeout(() => {
      const send = ids.filter((id) => clicks.current.get(id) === click);
      if (send.length) start(async () => {
        // If it fails the dish goes back to normal, to be clicked again
        try { await setKitchenStatus(send, "ready"); } catch { /* no connection */ }
        unmark(send);
      });
    }, UNDO_MS);
  };
  /** Click on a dish or on Todo listo: marks what is left, or undoes it when everything was marked. */
  const toggle = (items: Item[]) => {
    const left = items.filter((i) => !marked.has(i.id));
    if (left.length) mark(left.map((i) => i.id)); else unmark(items.map((i) => i.id));
  };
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
  const header = (t: KitchenTicket) => (
    <div className="px-3 py-2 text-white" style={{ background: colorOf(t) }}>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1 truncate text-xl font-bold leading-tight">{tr(t.label)}</div>
        {t.alert && <SeenButton tabId={t.tab_id} className="shrink-0 animate-pulse rounded-lg bg-white px-3 text-base font-bold leading-6 text-black" />}
      </div>
      {t.from && <div className="truncate text-xs font-semibold leading-tight text-white/85">{tr("Cuenta de {0} #{1}", t.from, t.code)}</div>}
    </div>
  );
  // Its button marks the dishes of this small box only
  const bar = (items: Item[], name: string, part: string) => {
    const min = minutesSince(items[0].sent_to_kitchen_at);
    return (
      <div data-bar className={`flex items-center gap-2 whitespace-nowrap py-1 pl-2.5 pr-1 text-sm font-bold ${barOf(min)}`}>
        <span className="min-w-0 flex-1 truncate">{name}</span>
        {part && <span>{part}</span>}
        <span>{tr("⏱ {0} min", min)}</span>
        <button onClick={() => toggle(items)} className="rounded-lg border border-white/70 bg-emerald-600 px-2.5 py-1 text-white">{items.every((i) => marked.has(i.id)) ? tr("Deshacer") : tr("Todo listo")}</button>
      </div>
    );
  };
  const dish = (i: Item) => {
    const done = marked.has(i.id);
    return (
      <li key={i.id} className="border-b border-stone-200 last:border-b-0">
        <button type="button" aria-pressed={done} onClick={() => toggle([i])}
          className={`relative flex w-full items-start gap-2.5 px-2.5 py-1.5 text-left ${done ? "bg-emerald-200" : "hover:bg-stone-100 active:bg-emerald-200"}`}>
          <span className={`grid h-7 min-w-7 shrink-0 place-items-center rounded-lg px-1 text-base font-bold ${done ? "bg-emerald-600 text-white" : "bg-stone-900 text-page"}`}>{done ? "✓" : i.quantity}</span>
          <span className="min-w-0 flex-1 break-words">
            <span className={`block text-base font-semibold leading-7 text-stone-900 ${done ? "line-through" : ""}`}>{i.name}</span>
            {i.modifiers.map((g, k) => (
              <span key={k} className="block text-sm leading-snug text-stone-700">
                {g.label ? <><span className="font-semibold text-stone-900">{tr(g.label)}:</span> {g.items.join(", ")}</> : g.items.map((x, j) => <span key={j} className="block">+ {x}</span>)}
              </span>
            ))}
            {i.comment && <span className="my-0.5 block rounded-md bg-red-50 px-2 text-sm font-semibold text-red-700">⚠ {i.comment}</span>}
          </span>
          {done && <span className="absolute right-2 top-1.5 rounded-lg bg-stone-900 px-2.5 text-sm font-semibold leading-7 text-page">{tr("Deshacer")}</span>}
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
          <section key={t.tab_id} className="absolute flex flex-col overflow-hidden rounded-2xl border-2 bg-card"
            style={{ borderColor: colorOf(t), left: p.x * (current.column + current.gap), top: p.y, width: p.span * current.column + (p.span - 1) * current.gap, height: p.height }}>
            {header(t)}
            <div className="flex flex-1 items-start gap-2 p-2">
              {p.columns.map((pieces, c) => (
                <div key={c} className="min-w-0 flex-1 basis-0 space-y-2">
                  {pieces.map((x) => {
                    const items = rounds[x.round], of = parts[x.round];
                    return (
                      <div key={`${x.round}-${x.from}`} className="overflow-hidden rounded-xl border border-stone-300">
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
        <div data-frame className="border-2">{header({ ...orders[0].t, from: orders.find((o) => o.t.from)?.t.from })}<div className="h-4" /></div>
        {bar(orders[0].rounds[0], "0", "")}
        {orders.map(({ t, rounds }) => (
          <div key={t.tab_id} data-order className="border-2 px-2">{rounds.map((items, r) => <div key={r} className="border"><ul data-round>{items.map(dish)}</ul></div>)}</div>
        ))}
      </div>
    </div>
  );
}
