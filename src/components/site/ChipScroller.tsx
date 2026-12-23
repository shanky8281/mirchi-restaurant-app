"use client";
import { useT } from "@/components/Lang";
import { useEffect, useRef, useState, type ReactNode } from "react";

/** Horizontal row of category chips: scrolls with the mouse wheel, by dragging, or with the ‹ › arrows on computers. */
export function ChipScroller({ children, className = "" }: { children: ReactNode; className?: string }) {
  const tr = useT();
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setEdges({ left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
    // A vertical mouse wheel moves the row sideways (desktop mice have no horizontal wheel)
    const wheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const before = el.scrollLeft;
      el.scrollLeft += e.deltaY;
      if (el.scrollLeft !== before) e.preventDefault();
    };
    // Drag with the mouse
    let down = false, startX = 0, startLeft = 0, moved = false;
    const md = (e: MouseEvent) => { down = true; moved = false; startX = e.clientX; startLeft = el.scrollLeft; };
    const mm = (e: MouseEvent) => { if (!down) return; const d = e.clientX - startX; if (Math.abs(d) > 5) moved = true; el.scrollLeft = startLeft - d; };
    const mu = () => { down = false; };
    const click = (e: MouseEvent) => { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } };
    update();
    el.addEventListener("scroll", update, { passive: true });
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("mousedown", md);
    window.addEventListener("mousemove", mm);
    window.addEventListener("mouseup", mu);
    el.addEventListener("click", click, true);
    window.addEventListener("resize", update);
    return () => {
      el.removeEventListener("scroll", update); el.removeEventListener("wheel", wheel); el.removeEventListener("mousedown", md);
      window.removeEventListener("mousemove", mm); window.removeEventListener("mouseup", mu); el.removeEventListener("click", click, true);
      window.removeEventListener("resize", update);
    };
  }, []);

  const by = (dx: number) => ref.current?.scrollBy({ left: dx, behavior: "smooth" });
  const arrow = "absolute top-1/2 z-10 hidden h-9 w-9 -translate-y-1/2 place-items-center rounded-full border border-stone-200 bg-card text-xl font-bold text-stone-700 shadow-md hover:bg-stone-50 sm:grid";
  return (
    <div className={`relative mx-auto max-w-3xl ${className}`}>
      {edges.left && <button type="button" aria-label={tr("Ver categorías anteriores")} onClick={() => by(-300)} className={`${arrow} left-1`}>‹</button>}
      <div ref={ref} className="no-scrollbar flex cursor-grab select-none gap-2 overflow-x-auto px-4 py-3 active:cursor-grabbing">{children}</div>
      {edges.right && <button type="button" aria-label={tr("Ver más categorías")} onClick={() => by(300)} className={`${arrow} right-1`}>›</button>}
      {edges.right && <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 w-12 bg-gradient-to-l from-black" />}
    </div>
  );
}
