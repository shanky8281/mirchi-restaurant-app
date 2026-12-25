"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

/*
 * The browser's side of the push (src/lib/live.ts): one request per tab stays open until the server has something new.
 * If the connection drops it tries again by itself, waiting a little longer each time.
 */
type Tab = { id: string; s: string; c: string | null; ch: string | null; sent: number; ready: number };
export type LiveData = { tabs: Tab[]; map: Record<string, string>; chats: number; reservas: number };
type Listener = { onChange: () => void; background: boolean };

const ANSWER_MS = 60_000; // the server holds it 40 s
const RETRY_MS = [2_000, 5_000, 10_000, 20_000, 30_000];
const LATER_MS = 10_000;

const listeners = new Set<Listener>();
let version = "";
let data: LiveData | null = null;
let online = true;
let running = false;
const onlineListeners = new Set<() => void>();
let wake: (() => void) | null = null;

const setOnline = (v: boolean) => { if (v !== online) { online = v; onlineListeners.forEach((l) => l()); } };
const pause = (ms: number) => new Promise<void>((resolve) => {
  const t = setTimeout(done, ms);
  function done() { clearTimeout(t); wake = null; resolve(); }
  wake = done;
});
/** A tab nobody is looking at only listens when it has to ring or print. */
const needed = () => [...listeners].some((l) => l.background || !document.hidden);

async function run() {
  if (running) return;
  running = true;
  let failed = 0;
  while (listeners.size) {
    if (!needed()) { await pause(3600_000); continue; }
    try {
      const res = await fetch(`/api/live?v=${encodeURIComponent(version)}`, { cache: "no-store", signal: AbortSignal.timeout(ANSWER_MS) });
      const signedOut = res.status === 401 || res.redirected;
      if (!res.ok && !signedOut) throw new Error(String(res.status));
      failed = 0;
      setOnline(true);
      if (signedOut) { listeners.forEach((l) => l.onChange()); await pause(RETRY_MS[2]); continue; } // refreshing goes to the PIN page
      const answer = (await res.json()) as { v: string; data?: LiveData; later?: boolean };
      if (answer.data) { version = answer.v; data = answer.data; listeners.forEach((l) => l.onChange()); }
      if (answer.later) await pause(LATER_MS);
    } catch {
      // One failure can be the app restarting after an update; the second one is shown
      if (++failed > 1) setOnline(false);
      await pause(RETRY_MS[Math.min(failed, RETRY_MS.length) - 1]);
    }
  }
  running = false;
}

function listen(l: Listener) {
  listeners.add(l);
  const seen = () => { if (!document.hidden) wake?.(); };
  document.addEventListener("visibilitychange", seen);
  window.addEventListener("online", seen);
  wake?.();
  void run();
  return () => { listeners.delete(l); document.removeEventListener("visibilitychange", seen); window.removeEventListener("online", seen); };
}

/** What the server last sent, or null before its first answer. */
export const liveData = () => data;

/** Calls `onChange` each time something changed in the restaurant. `background`: also while the tab is hidden. */
export function useLive(onChange: () => void, { on = true, background = false } = {}) {
  const latest = useRef(onChange);
  useEffect(() => { latest.current = onChange; });
  useEffect(() => (on ? listen({ onChange: () => latest.current(), background }) : undefined), [on, background]);
}

export const isOnline = () => online;
export function useOnline() {
  return useSyncExternalStore((l) => { onlineListeners.add(l); return () => { onlineListeners.delete(l); }; }, isOnline, () => true);
}

/** Draws again every few seconds, for "12 min" clocks. No request. */
export function useClock(seconds = 10) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), seconds * 1000);
    return () => clearInterval(t);
  }, [seconds]);
}
