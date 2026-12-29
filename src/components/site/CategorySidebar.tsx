"use client";
import { useT } from "@/components/Lang";
import { useEffect, useState } from "react";

/**
 * Desktop category list on the left (like the staff Menú page). Links jump to #c-<id> sections,
 * and the category in view is highlighted while scrolling. Hidden on small screens (chips are used there).
 */
export function CategorySidebar({ cats, className = "" }: { cats: { id: string; name: string; count?: number }[]; className?: string }) {
  const tr = useT();
  const [active, setActive] = useState(cats[0]?.id ?? "");
  useEffect(() => {
    const els = cats.map((c) => document.getElementById(`c-${c.id}`)).filter(Boolean) as HTMLElement[];
    if (!els.length) return;
    const onScroll = () => {
      // last section whose top passed 40% of the screen
      const line = window.innerHeight * 0.4;
      let cur = els[0].id;
      for (const el of els) if (el.getBoundingClientRect().top <= line) cur = el.id;
      setActive(cur.slice(2));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [cats]);
  return (
    <aside className={`hidden lg:block ${className}`}>
      <div className="rounded-2xl border border-stone-200 bg-card p-2 shadow-sm">
        <p className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wider text-stone-500">{tr("Categorías")}</p>
        <nav className="max-h-[calc(100vh-10rem)] space-y-0.5 overflow-y-auto">
          {cats.map((c) => (
            <a key={c.id} href={`#c-${c.id}`} onClick={() => setActive(c.id)}
              className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm ${active === c.id ? "bg-brand font-semibold text-black" : "text-stone-700 hover:bg-stone-100"}`}>
              <span className="truncate">{c.name}</span>
              {c.count != null && <span className={`shrink-0 text-xs ${active === c.id ? "text-black/60" : "text-stone-400"}`}>{c.count}</span>}
            </a>
          ))}
        </nav>
      </div>
    </aside>
  );
}
