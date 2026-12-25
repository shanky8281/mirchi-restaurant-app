"use client";

import { useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { useT } from "@/components/Lang";
import { THEME_BAR, THEME_KEY } from "@/lib/theme";

// The mode is the data-theme of <html>: put there before the page is drawn (THEME_SCRIPT), changed here
const now = () => (document.documentElement.dataset.theme === "light" ? "light" : "dark");
const listeners = new Set<() => void>();
const changed = () => {
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_BAR[now()]);
  listeners.forEach((l) => l());
};
function show(theme: string | null) {
  document.documentElement.dataset.theme = theme === "light" ? "light" : "dark";
  changed();
}
// Another tab of the same browser changed it
const other = (e: StorageEvent) => { if (e.key === THEME_KEY) show(e.newValue); };
function subscribe(l: () => void) {
  if (!listeners.size) window.addEventListener("storage", other);
  listeners.add(l);
  return () => { listeners.delete(l); if (!listeners.size) window.removeEventListener("storage", other); };
}

/** Sun / moon button: one tap changes between dark and white mode. The choice is kept in this browser. */
export function ThemeSwitch({ className = "" }: { className?: string }) {
  const tr = useT();
  const theme = useSyncExternalStore(subscribe, now, () => "dark");
  const path = usePathname();
  // Going to another page can bring back the page's own bar colour
  useEffect(() => { document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_BAR[now()]); }, [path]);
  const label = theme === "light" ? tr("Cambiar a modo oscuro") : tr("Cambiar a modo blanco");
  const toggle = () => {
    const next = now() === "light" ? "dark" : "light";
    try { localStorage.setItem(THEME_KEY, next); } catch { /* private browsing: only until the page is closed */ }
    show(next);
  };
  return (
    <button type="button" onClick={toggle} aria-label={label} title={label}
      className={`grid h-[30px] w-[30px] shrink-0 place-items-center rounded-lg border border-stone-300 text-stone-900 transition-colors hover:border-brand hover:text-brand ${className}`}>
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <g className="light:hidden"><circle cx="12" cy="12" r="4.2" /><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.5 1.5M17.2 17.2l1.5 1.5M18.7 5.3l-1.5 1.5M6.8 17.2l-1.5 1.5" /></g>
        <path className="not-light:hidden" d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" />
      </svg>
    </button>
  );
}
