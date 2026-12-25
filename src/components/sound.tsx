"use client";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { isOnline, liveData, useLive } from "@/components/live";
import { audioContext, playSound } from "@/lib/sounds";

/**
 * Sounds on this device. On/off and volume are saved in this browser; which sound each event plays
 * is shared by all devices (Ajustes → Sonidos). Browsers only allow sound after a first tap on the page.
 */
const listeners = new Set<() => void>();
const read = () => typeof window === "undefined" ? "0|0.8|1"
  : `${localStorage.getItem("sound_on") === "1" ? 1 : 0}|${localStorage.getItem("sound_volume") ?? "0.8"}|${localStorage.getItem("sound_repeat") === "0" ? 0 : 1}`;
function subscribe(fn: () => void) {
  listeners.add(fn); window.addEventListener("storage", fn);
  return () => { listeners.delete(fn); window.removeEventListener("storage", fn); };
}
export function setSoundPref(k: "on" | "volume" | "repeat", v: boolean | number) {
  localStorage.setItem(`sound_${k}`, typeof v === "boolean" ? (v ? "1" : "0") : String(v));
  if (k === "on" && v) audioContext(); // the tap unlocks audio
  listeners.forEach((f) => f());
}
export function useSoundPrefs() {
  const [on, vol, rep] = useSyncExternalStore(subscribe, read, () => "0|0.8|1").split("|");
  return { on: on === "1", volume: Number(vol) || 0.8, repeat: rep !== "0" };
}

type Snap = { id: string; s: string; c: string | null; ch: string | null; sent: number; ready: number };
// Most important first: only one sound per check, so several changes don't play at once
const PRIORITY = ["nuevo_ubereats", "nuevo_rappi", "nuevo_pedidosya", "nuevo", "reserva", "chat", "cancelado", "listo", "cocina", "aceptado", "entregado", "cerrada"];
const APPS = ["ubereats", "rappi", "pedidosya"];
/** The "new order" sound of the app the order came from (falls back to the general one). */
const newEvent = (ch: string | null, map: Record<string, string>) => {
  const k = ch && APPS.includes(ch) ? `nuevo_${ch}` : "nuevo";
  return map[k] && map[k] !== "none" ? k : "nuevo";
};

/** Watches all cuentas and plays the sound chosen for what changed. Mounted on every staff page. */
export function SoundWatcher() {
  const { on, volume, repeat } = useSoundPrefs();
  const check = useRef<() => void>(() => {});
  useLive(() => check.current(), { on, background: true });
  useEffect(() => {
    const unlock = () => audioContext();
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => window.removeEventListener("pointerdown", unlock);
  }, []);
  useEffect(() => {
    if (!on) return;
    let prev: Map<string, Snap> | null = null;
    let prevChats = 0, prevReservas = 0;
    const ring = (hits: Set<string>, map: Record<string, string>) => {
      const ev = PRIORITY.find((e) => hits.has(e) && map[e] && map[e] !== "none");
      // Two screens of the same device (tabs) should not both ring: tiny lock
      const last = Number(localStorage.getItem("sound_last") ?? 0);
      if (ev && Date.now() - last > 4000) { localStorage.setItem("sound_last", String(Date.now())); playSound(map[ev], volume); }
    };
    const pending = (tabs: Snap[], map: Record<string, string>) => tabs.filter((t) => t.c === "pending").map((t) => newEvent(t.ch, map));
    check.current = () => {
      const data = liveData();
      if (!data) return;
      const { tabs, map, chats, reservas } = data;
      const now = new Map(tabs.map((t) => [t.id, t]));
      if (prev) {
        const hits = new Set<string>();
        for (const t of tabs) {
          const p = prev.get(t.id);
          if (!p) { if (t.c === "pending" || (t.sent > 0 && ["ubereats", "rappi", "pedidosya"].includes(t.ch ?? ""))) hits.add(newEvent(t.ch, map)); else if (t.sent > 0) hits.add("cocina"); continue; }
          if (t.c !== p.c) {
            if (t.c === "accepted") hits.add("aceptado");
            else if (t.c === "ready") hits.add("listo");
            else if (t.c === "picked_up") hits.add("entregado");
            else if (t.c === "cancelled" || t.c === "rejected") hits.add("cancelado");
          }
          if (t.s !== p.s) { if (t.s === "voided") hits.add("cancelado"); else if (t.s === "closed") hits.add("cerrada"); }
          if (t.sent > p.sent && t.c !== "accepted") hits.add("cocina");
          if (t.ready > p.ready && !t.c) hits.add("listo"); // mesa dishes ready
        }
        if (chats > prevChats) hits.add("chat");
        if (reservas > prevReservas) hits.add("reserva");
        if (repeat) pending(tabs, map).forEach((e) => hits.add(e));
        ring(hits, map);
      }
      prev = now;
      prevChats = chats;
      prevReservas = reservas;
    };
    check.current();
    // Orders waiting to be accepted keep ringing until someone accepts them
    const timer = setInterval(() => { const d = liveData(); if (repeat && d && isOnline()) ring(new Set(pending(d.tabs, d.map)), d.map); }, 5000);
    return () => { check.current = () => {}; clearInterval(timer); };
  }, [on, volume, repeat]);
  return null;
}
