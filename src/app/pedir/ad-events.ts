"use client";

import { cleanSource, sourceOfVisit, type AdSource } from "@/lib/ad-source";

/** What this browser remembers about ads: where the customer came from, their choice about tracking, and purchases already reported. */
const SOURCE = "store-source-v1", CHOICE = "store-ads-choice-v1", REPORTED = "store-ads-reported-v1";
const DAYS = 30;

const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const put = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private window */ } };

/** The last ad or tagged link wins for 30 days; a normal visit only counts when there is none. */
export function rememberSource() {
  const v = sourceOfVisit(new URL(window.location.href), document.referrer);
  if (v && (v.tagged || !savedSource())) put(SOURCE, JSON.stringify({ ...v.from, at: Date.now() }));
}
export function savedSource(): AdSource | null {
  try {
    const o = JSON.parse(get(SOURCE) ?? "null");
    return o && Date.now() - Number(o.at) < DAYS * 86_400_000 ? cleanSource(o) : null;
  } catch { return null; }
}

export type AdChoice = "yes" | "no" | null;
const CHANGED = "store-ads-choice";
export const adChoice = (): AdChoice => { const v = get(CHOICE); return v === "yes" || v === "no" ? v : null; };
export function setAdChoice(v: "yes" | "no") {
  put(CHOICE, v);
  if (v === "no") {
    // Remove the cookies that Google and Meta left on our address
    const host = window.location.hostname.replace(/^www\./, "");
    for (const c of document.cookie.split(";")) {
      const name = c.split("=")[0].trim();
      if (!/^(_ga|_gid|_gcl|_fbp|_fbc)/.test(name)) continue;
      for (const d of ["", `; domain=${host}`, `; domain=.${host}`]) document.cookie = `${name}=; path=/; max-age=0${d}`;
    }
  }
  window.dispatchEvent(new Event(CHANGED));
}
export function onAdChoice(f: () => void) { window.addEventListener(CHANGED, f); return () => window.removeEventListener(CHANGED, f); }

export type AdEvent =
  | { name: "page"; path: string; referrer: string }
  | { name: "add" | "checkout"; value: number }
  | { name: "purchase"; value: number; id: string };

// Events wait here until the customer accepts and the tags are ready. Without that they never leave the page.
let waiting: AdEvent[] = [];
let send: ((e: AdEvent) => void) | null = null;

export function adEvent(e: AdEvent) {
  if (send) deliver(e); else waiting = [...waiting, e].slice(-30);
}
export function connectTags(f: ((e: AdEvent) => void) | null) {
  send = f;
  if (!f) return;
  const list = waiting;
  waiting = [];
  list.forEach(deliver);
}
/** Each purchase is reported once, however many times the customer opens the order's page. */
function deliver(e: AdEvent) {
  if (e.name === "purchase") {
    let done: string[] = [];
    try { done = JSON.parse(get(REPORTED) ?? "[]"); } catch { /* start again */ }
    if (done.includes(e.id)) return;
    put(REPORTED, JSON.stringify([e.id, ...done].slice(0, 40)));
  }
  send?.(e);
}
