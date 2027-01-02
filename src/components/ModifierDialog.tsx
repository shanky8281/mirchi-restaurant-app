"use client";

import { useT } from "@/components/Lang";
import { useShowPrices } from "@/components/Prices";
import { useRef, useState } from "react";
import { cleanGroupName, cleanOptionName } from "@/lib/modifiers";
import type { PosMenu, PosProduct } from "@/lib/pos";
import { PICANTE, PICANTE_SCALE, picanteLevel } from "@/lib/picante";
import { clp } from "@/lib/money";

export type NewItem = { productId: string; quantity: number; comment?: string; modifiers: { optionId: string; quantity: number }[] };

/** Choose a dish's options (spice, Gohan ingredients…). Used by staff on a bill and by customers on the web store. */
export function ModifierDialog({ product, menu, onClose, onAdd, noteLabel, notePlaceholder, addLabel }: {
  product: PosProduct; menu: PosMenu; onClose: () => void; onAdd: (item: NewItem) => void;
  noteLabel?: string; notePlaceholder?: string; addLabel?: string;
}) {
  const tr = useT();
  const showPrices = useShowPrices();
  // Hide groups with no choices available in this price list, and never require more than can be picked
  const groups = product.groups.map((g) => menu.groups[g]).filter((g) => g && g.options.length > 0)
    .map((g) => ({ ...g, min_select: Math.min(g.min_select, g.options.reduce((s, o) => s + (o.max_qty || 1), 0)) }));
  const [sel, setSel] = useState<Record<string, number>>({});
  const [qty, setQty] = useState(1);
  const [comment, setComment] = useState("");
  const countIn = (gid: string) => menu.groups[gid].options.reduce((s, o) => s + (sel[o.id] ?? 0), 0);

  const sections = useRef<Record<string, HTMLElement | null>>({});
  const noteRef = useRef<HTMLDivElement>(null);
  const scrollTo = (el: HTMLElement | null) => setTimeout(() => el?.scrollIntoView({ behavior: "smooth", block: "start" }), 150);

  const nextSelection = (s: Record<string, number>, gid: string) => {
    const s0 = s;
    const i = groups.findIndex((g) => g.id === gid);
    const count = (g: (typeof groups)[number]) => g.options.reduce((t, o) => t + (s0[o.id] ?? 0), 0);
    // First a later group that still needs choices, then any later group, then the note/add button.
    const later = groups.slice(i + 1);
    const target = later.find((g) => count(g) < g.min_select) ?? groups.find((g) => count(g) < g.min_select) ?? later[0];
    scrollTo(target ? sections.current[target.id] ?? null : noteRef.current);
  };

  const toggle = (gid: string, oid: string, delta: number) => {
    const g = menu.groups[gid];
    const opt = g.options.find((o) => o.id === oid)!;
    const s = sel;
    const cur = s[oid] ?? 0;
    let nextSel: Record<string, number>;
    if (delta === 0) nextSel = { ...s, [oid]: 0 }; // unselect
    else if (g.max_select === 1 && delta > 0) { // radio behaviour
      const cleared = { ...s };
      g.options.forEach((o) => delete cleared[o.id]);
      nextSel = { ...cleared, [oid]: 1 };
    } else {
      let next = Math.max(0, Math.min(opt.max_qty || 99, cur + delta));
      if (delta > 0 && g.max_select && countIn(gid) >= g.max_select) next = cur;
      nextSel = { ...s, [oid]: next };
    }
    setSel(nextSel);
    // When this group is complete, jump to the next one to choose.
    const after = g.options.reduce((t, o) => t + (nextSel[o.id] ?? 0), 0);
    if (delta > 0 && g.max_select && after >= g.max_select && after > countIn(gid)) nextSelection(nextSel, gid);
  };

  const invalid = groups.find((g) => countIn(g.id) < g.min_select);
  const extra = groups.reduce((s, g) => s + g.options.reduce((t, o) => t + (sel[o.id] ?? 0) * o.price, 0), 0);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-card shadow-2xl sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 border-b border-stone-100 px-5 py-4">
          <div>
            <h2 className="display text-2xl leading-tight text-stone-900">{product.name}</h2>
            {showPrices && <p className="text-sm font-semibold text-brand">{clp(product.price)}</p>}
          </div>
          <button onClick={onClose} className="grid h-9 w-9 place-items-center rounded-full bg-stone-100 text-stone-600">✕</button>
        </div>
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {groups.map((g) => {
            const done = countIn(g.id) >= g.min_select;
            const radio = g.max_select === 1;
            const scale = g.options.some((o) => picanteLevel(o.name) >= 0);
            return (
              <fieldset key={g.id} ref={(el) => { sections.current[g.id] = el; }} className="scroll-mt-2">
                <legend className="mb-2 flex w-full items-center justify-between">
                  <span className="font-semibold text-stone-900">{tr(cleanGroupName(g.name))}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${g.min_select > 0 ? (done ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700") : "bg-stone-100 text-stone-500"}`}>
                    {g.min_select > 0 ? (done ? tr("✓ Listo") : tr("Obligatorio · elige {0}{1}", g.min_select, g.max_select && g.max_select !== g.min_select ? `–${g.max_select}` : "")) : g.max_select ? tr("Opcional · hasta {0}", g.max_select) : tr("Opcional")}
                  </span>
                </legend>
                {scale && <p className="-mt-1 mb-3 text-sm text-stone-600">{tr(PICANTE_SCALE)}</p>}
                <div className="grid gap-2">
                  {g.options.map((o) => {
                    const n = sel[o.id] ?? 0, level = picanteLevel(o.name);
                    return (
                      <div key={o.id} className={`flex items-center gap-3 rounded-xl border-2 px-3 py-3 text-sm transition ${n ? "border-brand bg-brand/10 text-brand" : "border-stone-200 bg-card"}`}>
                        <button className="flex flex-1 items-center gap-3 text-left" onClick={() => toggle(g.id, o.id, n ? 0 : 1)}>
                          <span className={`grid h-5 w-5 shrink-0 place-items-center border-2 ${radio ? "rounded-full" : "rounded-md"} ${n ? "border-brand bg-brand text-black" : "border-stone-300"}`}>
                            {n > 0 && <span className="text-[10px] leading-none">{radio ? "●" : "✓"}</span>}
                          </span>
                          {level < 0 ? <span className="font-medium text-stone-900">{tr(cleanOptionName(o.name))}</span> : (
                            <>
                              <span className="figures w-5 text-center text-2xl leading-none text-brand">{level}</span>
                              <span className="min-w-0 flex-1"><span className="block text-base font-bold leading-tight text-stone-900">{PICANTE[level].name}</span><span className="text-stone-600">{tr(PICANTE[level].hint)}</span></span>
                              <span aria-hidden className="shrink-0 text-lg">{"🌶️".repeat(level)}</span>
                            </>
                          )}
                          {showPrices && o.price > 0 && <span className="ml-auto text-stone-500">+{clp(o.price)}</span>}
                        </button>
                        {n > 0 && !radio && (o.max_qty || 1) > 1 && (
                          <span className="flex items-center gap-2 text-stone-900">
                            <button className="h-7 w-7 rounded-lg bg-card font-bold shadow-sm" onClick={() => toggle(g.id, o.id, -1)}>−</button>{n}
                            <button className="h-7 w-7 rounded-lg bg-card font-bold shadow-sm" onClick={() => toggle(g.id, o.id, 1)}>+</button>
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </fieldset>
            );
          })}
          <div ref={noteRef} className="scroll-mt-2">
            <p className="mb-2 font-semibold text-stone-900">{noteLabel ?? tr("Nota para cocina")}</p>
            <input value={comment} onChange={(e) => setComment(e.target.value)} placeholder={notePlaceholder ?? tr("Ej: sin cebolla")}
              className="w-full rounded-xl border border-stone-300 px-3 py-3 text-sm" />
          </div>
        </div>
        <div className="flex items-center gap-3 border-t border-stone-100 bg-card px-5 py-4">
          <div className="flex items-center gap-2 rounded-xl bg-stone-100 p-1 text-stone-900">
            <button className="h-10 w-10 rounded-lg bg-card text-lg font-bold shadow-sm" onClick={() => setQty(Math.max(1, qty - 1))}>−</button>
            <span className="w-6 text-center font-bold">{qty}</span>
            <button className="h-10 w-10 rounded-lg bg-card text-lg font-bold shadow-sm" onClick={() => setQty(qty + 1)}>+</button>
          </div>
          <button aria-disabled={!!invalid} onClick={() => invalid ? scrollTo(sections.current[invalid.id] ?? null) : onAdd({
              productId: product.id, quantity: qty, comment,
              modifiers: Object.entries(sel).filter(([, n]) => n > 0).map(([optionId, quantity]) => ({ optionId, quantity })),
            })}
            className="flex-1 rounded-xl bg-brand py-3.5 font-bold text-black shadow transition hover:bg-brand-dark aria-disabled:bg-stone-200 aria-disabled:text-stone-500 aria-disabled:shadow-none">
            {invalid ? tr("Elige {0}", cleanGroupName(invalid.name)) : showPrices ? `${addLabel ?? tr("Agregar")} · ${clp((product.price + extra) * qty)}` : addLabel ?? tr("Agregar")}
          </button>
        </div>
      </div>
    </div>
  );
}
