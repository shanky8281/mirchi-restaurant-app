"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useT } from "@/components/Lang";
import { LogoWide } from "@/components/Logo";
import { SoundButton } from "@/components/sound";
import { ThemeSwitch } from "@/components/Theme";
import { keepTvSignedIn } from "./actions";

const REFRESH_SECONDS = 5;
const RENEW_HOURS = 12;

const FULL = "(display-mode: fullscreen)"; // also true with F11 and when the browser was opened in kiosk mode
const isFull = () => !!document.fullscreenElement || matchMedia(FULL).matches;
function subscribeFull(l: () => void) {
  const m = matchMedia(FULL);
  document.addEventListener("fullscreenchange", l);
  m.addEventListener("change", l);
  return () => { document.removeEventListener("fullscreenchange", l); m.removeEventListener("change", l); };
}
/** Browsers only allow it after a tap or a key; without one it is refused and nothing happens. */
function goFull() {
  if (document.fullscreenEnabled && !isFull()) document.documentElement.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
}

export function TvScreen({ title, count, children }: { title: string; count: string; children: React.ReactNode }) {
  const tr = useT();
  const router = useRouter();
  const full = useSyncExternalStore(subscribeFull, isFull, () => true);
  const [offline, setOffline] = useState(false);

  // The first tap or key anywhere fills the screen
  useEffect(() => {
    goFull();
    const onKey = (e: KeyboardEvent) => { if (e.key !== "Escape" && e.key !== "F11") goFull(); };
    window.addEventListener("click", goFull);
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("click", goFull); window.removeEventListener("keydown", onKey); };
  }, []);

  // Nobody is there to reload the TV: ask first if the site answers, because refreshing while it is down
  // would leave the browser's error page on the screen
  useEffect(() => {
    let busy = false, stop = false;
    const t = setInterval(async () => {
      if (busy) return;
      busy = true;
      let ok = false;
      try { ok = (await fetch("/api/events", { cache: "no-store", signal: AbortSignal.timeout(15_000) })).ok; } catch { /* no network */ }
      busy = false;
      if (stop) return;
      setOffline(!ok);
      if (ok) router.refresh();
    }, REFRESH_SECONDS * 1000);
    return () => { stop = true; clearInterval(t); };
  }, [router]);

  useEffect(() => {
    const renew = () => { keepTvSignedIn().catch(() => {}); };
    renew();
    const t = setInterval(renew, RENEW_HOURS * 3600_000);
    return () => clearInterval(t);
  }, []);

  // The computer doesn't turn the screen off while this page is showing
  useEffect(() => {
    let lock: WakeLockSentinel | null = null, stop = false;
    const hold = async () => {
      if (document.visibilityState !== "visible" || !("wakeLock" in navigator)) return;
      try { const l = await navigator.wakeLock.request("screen"); if (stop) void l.release(); else lock = l; } catch { /* not allowed */ }
    };
    void hold();
    document.addEventListener("visibilitychange", hold);
    return () => { stop = true; document.removeEventListener("visibilitychange", hold); void lock?.release(); };
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-page p-3">
      {/* Everything is measured in rem, so letters and buttons grow with the TV */}
      <style>{"html{font-size:clamp(14px,1.15vw,44px)}"}</style>
      {/* Equal sides keep the logo in the middle of the screen */}
      <div className="mb-3 grid grid-cols-[1fr_auto_1fr] items-center gap-4">
        <h1 className="text-2xl font-bold text-stone-900">{title}</h1>
        <LogoWide className="h-10 w-auto object-contain" />
        <div className="flex flex-wrap items-center justify-end gap-3">
          {offline && <span className="rounded-full bg-red-500 px-3 py-1 text-sm font-semibold text-white">{tr("Sin conexión. Reintentando…")}</span>}
          {!full && <button type="button" className="rounded-lg bg-brand px-4 py-1.5 text-sm font-bold text-black">⛶ {tr("Pantalla completa")}</button>}
          <span className="rounded-full bg-stone-900 px-3 py-1 text-sm font-medium text-page">{count}</span>
          <SoundButton />
          <ThemeSwitch />
        </div>
      </div>
      {children}
    </div>
  );
}

/** In Cocina: opens the TV screen. The tap is what lets the browser fill the screen. */
export function TvLink() {
  const tr = useT();
  return <Link href="/cocina/tv" prefetch={false} onClick={goFull} className="rounded-lg border border-stone-300 px-3 py-1 text-sm font-medium text-stone-900 hover:border-brand hover:text-brand">⛶ {tr("Pantalla TV")}</Link>;
}
