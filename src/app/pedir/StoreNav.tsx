"use client";

import { useT } from "@/components/Lang";
import { Icon } from "@/components/Icon";
import { StoreActions } from "./StoreHeader";
import { useEffect, useRef, useState } from "react";

export type NavSection = { id: string; name: string };

/** Height of the sticky bar, so a section jumped to is not hidden under it. */
const OFFSET = 120;

/**
 * Uber Eats-style menu bar: a list button that opens every section of the menu, and a row of tabs with a red line
 * under the section in view. Works the same on phones and computers.
 */
export function StoreNav({ sections, search, setSearch, open, message, onCart }: {
  sections: NavSection[]; search: string; setSearch: (s: string) => void; open: boolean; message?: string; onCart: () => void;
}) {
  const tr = useT();
  const [active, setActive] = useState(sections[0]?.id ?? "");
  const [list, setList] = useState(false);
  const tabs = useRef<HTMLDivElement>(null);
  const jumping = useRef(false);

  // Follow the scroll: the active tab is the last section whose top went under the bar
  useEffect(() => {
    const onScroll = () => {
      if (jumping.current) return;
      let cur = sections[0]?.id ?? "";
      for (const s of sections) {
        const el = document.getElementById(`s-${s.id}`);
        if (el && el.getBoundingClientRect().top <= OFFSET + 8) cur = s.id;
      }
      setActive(cur);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [sections]);

  // Keep the active tab visible in the row
  useEffect(() => {
    const row = tabs.current;
    const el = row?.querySelector<HTMLElement>(`[data-tab="${CSS.escape(active)}"]`);
    if (!el || !row) return;
    // Measure against the row itself (offsetLeft counts from the page edge on wide screens and scrolled the tab out of view)
    const x = el.getBoundingClientRect().left - row.getBoundingClientRect().left + row.scrollLeft;
    row.scrollTo({ left: Math.max(0, x - 48), behavior: "smooth" });
  }, [active]);

  useEffect(() => {
    document.body.style.overflow = list ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [list]);

  const go = (id: string) => {
    setActive(id);
    setList(false);
    jumping.current = true; // don't let the scroll listener fight the smooth scroll
    setTimeout(() => { jumping.current = false; }, 800);
    const el = document.getElementById(`s-${id}`);
    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - OFFSET, behavior: "smooth" });
  };

  return (
    <>
      {message && <p className="mx-auto max-w-6xl bg-page px-4 pb-2 text-sm text-stone-600">{tr(message)}</p>}
      <nav className="sticky top-0 z-20 border-b border-stone-200 bg-page">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 pt-2">
          <div className="relative min-w-0 flex-1">
            <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-stone-500" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={tr("Buscar en el menú…")} aria-label={tr("Buscar")}
            className="w-full rounded-xl border border-stone-200 bg-stone-50 py-2.5 pl-11 pr-4 text-base focus:border-brand focus:bg-card focus:outline-none" />
          </div>
          <StoreActions onCart={onCart} />
        </div>
        <div className="mx-auto flex max-w-6xl items-stretch">
          <button onClick={() => setList(true)} aria-label={tr("Ver todas las secciones del menú")}
            className="grid w-14 shrink-0 place-items-center text-stone-900 hover:text-brand">
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="currentColor" aria-hidden>
              <circle cx="4" cy="6" r="1.6" /><circle cx="4" cy="12" r="1.6" /><circle cx="4" cy="18" r="1.6" />
              <rect x="8" y="5" width="13" height="2" rx="1" /><rect x="8" y="11" width="13" height="2" rx="1" /><rect x="8" y="17" width="13" height="2" rx="1" />
            </svg>
          </button>
          <div ref={tabs} className="flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {sections.map((s) => (
              <button key={s.id} data-tab={s.id} onClick={() => go(s.id)}
                className={`relative shrink-0 whitespace-nowrap px-3 py-3.5 text-[15px] font-medium transition-colors ${active === s.id ? "text-stone-900" : "text-stone-500 hover:text-stone-800"}`}>
                {s.name}
                <span aria-hidden className={`absolute inset-x-3 bottom-0 h-0.5 bg-brand transition-opacity ${active === s.id ? "opacity-100" : "opacity-0"}`} />
              </button>
            ))}
          </div>
        </div>
      </nav>

      {list && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center sm:p-4"
          onMouseDown={(e) => { if (e.target === e.currentTarget) setList(false); }}>
          <div role="dialog" aria-modal="true" aria-label={tr("Menú")}
            className="flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-card shadow-2xl sm:rounded-3xl">
            <div className="border-b border-stone-100 px-5 py-4 text-center">
              <p className="display text-3xl leading-tight text-stone-900">{tr("Menú")}</p>
              <p className={`text-sm ${open ? "text-emerald-700" : "text-red-700"}`}>{open ? tr("Recibiendo pedidos") : tr("Cerrado por ahora")}</p>
            </div>
            <ul className="flex-1 overflow-y-auto py-2">
              {sections.map((s) => (
                <li key={s.id}>
                  <button onClick={() => go(s.id)}
                    className={`w-full px-6 py-3.5 text-left text-lg ${active === s.id ? "font-bold text-stone-900" : "text-stone-600 hover:bg-stone-50"}`}>
                    {s.name}
                  </button>
                </li>
              ))}
            </ul>
            <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <button onClick={() => setList(false)} className="btn w-full bg-stone-200 text-stone-900">{tr("Cerrar")}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
