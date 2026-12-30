"use client";
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { audioContext, clipPlaying, playSound, stopClip } from "@/lib/sounds";
import { useT } from "@/components/Lang";
import { markSeen } from "@/app/pos-actions";

/**
 * Sounds on this device. On/off and volume are saved in this browser; which sound each event plays
 * is shared by all devices (Ajustes → Sonidos). On unless somebody switched it off on this device.
 * Browsers keep a page silent until the first tap or key on it (not when it is installed as an app, or when the browser
 * is set to allow sound): any tap anywhere is enough, so nothing asks for it (Shanky, 2026-12-29).
 */
const listeners = new Set<() => void>();
const read = () => typeof window === "undefined" ? "1|0.8|1"
  : `${localStorage.getItem("sound_on") === "0" ? 0 : 1}|${localStorage.getItem("sound_volume") ?? "0.8"}|${localStorage.getItem("sound_repeat") === "0" ? 0 : 1}`;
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
  const [on, vol, rep] = useSyncExternalStore(subscribe, read, () => "1|0.8|1").split("|");
  return { on: on === "1", volume: Number(vol) || 0.8, repeat: rep !== "0" };
}

type Snap = { id: string; s: string; c: string | null; ch: string | null; sent: number; ready: number; /** Arrived already accepted and nobody pressed Visto. */ a?: boolean; /** App of an order whose cuenta is in the other restaurant: only for Cocina. */ kc?: string | null };
// Most important first: only one sound per check, so several changes don't play at once
const PRIORITY = ["nuevo_ubereats", "nuevo_rappi", "nuevo_pedidosya", "nuevo", "reserva", "chat", "cancelado", "listo", "cocina", "aceptado", "entregado", "cerrada"];
const APPS = ["ubereats", "rappi", "pedidosya"];
/** The "new order" sound of the app the order came from (falls back to the general one). */
const newEvent = (ch: string | null, map: Record<string, string>) => {
  const k = ch && APPS.includes(ch) ? `nuevo_${ch}` : "nuevo";
  return map[k] && map[k] !== "none" ? k : "nuevo";
};

/** In Cocina a new order rings this many times and stops by itself: nobody presses anything (Shanky, 2026-12-30). */
const KITCHEN_RINGS = 3;

/** Watches all cuentas and plays the sound chosen for what changed. Mounted on every staff page. */
export function SoundWatcher() {
  const { on, volume, repeat } = useSoundPrefs();
  const router = useRouter();
  const tr = useT();
  const inKitchen = usePathname().startsWith("/cocina");
  // Cocina: new orders still ringing, with the times left
  const rings = useRef(new Map<string, { ev: string; left: number }>());
  // An order is waiting and this page cannot ring yet
  const [mute, setMute] = useState(false);
  useEffect(() => {
    // Which of them counts as a gesture depends on the browser and on mouse or finger
    const gestures = ["pointerdown", "pointerup", "click", "keydown"];
    const unlock = () => { audioContext(); };
    for (const g of gestures) window.addEventListener(g, unlock, { capture: true, passive: true });
    return () => { for (const g of gestures) window.removeEventListener(g, unlock, { capture: true }); };
  }, []);
  useEffect(() => {
    const ringing = rings.current;
    ringing.clear();
    if (!on) return;
    let prev: Map<string, Snap> | null = null;
    let prevChats = 0, prevReservas = 0, waiting = false, mine = 0;
    let stop = false;
    const tick = async () => {
      try {
        const res = await fetch("/api/events", { cache: "no-store" });
        if (!res.ok || stop) return;
        const { tabs, map, chats = 0, reservas = 0, visto = true } = (await res.json()) as { tabs: Snap[]; map: Record<string, string>; chats?: number; reservas?: number; visto?: boolean };
        // Also on the other pages of somebody without Delivery (a cook in Inventario): they have no Visto button to stop it
        const kitchen = inKitchen || !visto;
        // After the page loads by itself the browser stays silent until someone touches it
        const silent = audioContext()?.state !== "running";
        const now = new Map(tabs.map((t) => [t.id, t]));
        // Nobody has to be called any more (accepted, Visto...): a long sound stops here too
        const wasWaiting = waiting;
        if (kitchen) {
          for (const t of tabs) {
            const p = prev?.get(t.id), ch = t.ch ?? t.kc ?? null;
            // An order from an app, the web or the phone waits to be accepted, or its dishes reach the kitchen
            if (prev && ch && ((t.c === "pending" && !p) || (t.sent > 0 && !p?.sent))) ringing.set(t.id, { ev: newEvent(ch, map), left: KITCHEN_RINGS });
          }
          // Already cooked, rejected or gone: no need to ring
          for (const id of ringing.keys()) {
            const t = now.get(id);
            if (!t || t.s === "voided" || (t.sent ? t.ready >= t.sent : t.c !== "pending")) ringing.delete(id);
          }
          waiting = ringing.size > 0;
        } else {
          waiting = tabs.some((t) => t.c === "pending" || t.a);
          if (wasWaiting && !waiting) stopClip();
        }
        setMute(silent && waiting);
        if (prev) {
          // A new cuenta shows on the screen at the same moment it rings
          if (tabs.some((t) => !prev!.has(t.id))) router.refresh();
          const hits = new Set<string>();
          for (const t of tabs) {
            const p = prev.get(t.id);
            if (ringing.has(t.id)) { hits.add(ringing.get(t.id)!.ev); continue; }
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
          // Orders waiting to be accepted keep ringing (every check) until someone accepts them, and those that
          // arrive already accepted until someone presses Visto
          if (repeat && !kitchen) for (const t of tabs) if (t.c === "pending" || t.a) hits.add(newEvent(t.ch, map));
          // Two screens of the same device (tabs) should not both ring: tiny lock
          const ev = PRIORITY.find((e) => hits.has(e) && map[e] && map[e] !== "none");
          const last = Number(localStorage.getItem("sound_last") ?? 0);
          if (ev && !silent && (last === mine || Date.now() - last > 4000)) {
            mine = Date.now();
            // A long sound still playing is not started again, so it does not count as another time
            if (!clipPlaying()) for (const [id, r] of ringing) if (r.ev === ev && --r.left <= 0) ringing.delete(id);
            playSound(map[ev], volume);
          }
          // Other tabs of this device stay quiet until a long sound ends
          if (clipPlaying()) mine = Date.now() + 2000;
          if (mine > last) localStorage.setItem("sound_last", String(mine));
        }
        prev = now;
        prevChats = chats;
        prevReservas = reservas;
      } catch { /* offline */ }
    };
    void tick();
    const timer = setInterval(tick, 5000);
    return () => { stop = true; clearInterval(timer); stopClip(); };
  }, [on, volume, repeat, router, inKitchen]);
  if (!on || !mute) return null;
  return (
    <button type="button" onClick={() => { audioContext(); setMute(false); }} className="fixed inset-x-4 bottom-4 z-[60] mx-auto w-fit rounded-2xl bg-brand px-6 py-4 text-lg font-bold text-black shadow-lg">
      🔔 {tr("Hay un pedido nuevo")}
    </button>
  );
}

/** Turns the sound of this device on or off, on the screens where new orders must ring. */
export function SoundButton() {
  const tr = useT();
  const { on } = useSoundPrefs();
  return (
    <button type="button" onClick={() => { setSoundPref("on", !on); if (!on) playSound("campana"); }}
      className={`rounded-lg border px-3 py-1 text-sm font-medium ${on ? "border-stone-300 text-stone-900" : "border-red-500 bg-red-500 text-white"}`}>
      {on ? tr("🔔 Sonido activado") : tr("🔕 Activar sonido")}
    </button>
  );
}

/** On an order that arrived already accepted: stops the ringing on every screen. */
export function SeenButton({ tabId, className }: { tabId: string; className: string }) {
  const tr = useT();
  const [pending, start] = useTransition();
  return <button type="button" disabled={pending} onClick={() => { stopClip(); start(() => markSeen(tabId)); }} className={className}>🔔 {tr("Visto")}</button>;
}
