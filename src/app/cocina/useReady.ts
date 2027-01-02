"use client";

import { useState, useTransition } from "react";
import type { KitchenTicket } from "@/lib/pos";
import { setKitchenStatus } from "../pos-actions";

type Items = KitchenTicket["items"];
const plus = (s: ReadonlySet<string>, ids: string[]) => new Set([...s, ...ids]);
const without = (s: ReadonlySet<string>, ids: string[]) => new Set([...s].filter((id) => !ids.includes(id)));

/** A second tap on the same button, right after Listo, must not deliver the order. */
const LOCK_MS = 1500;

/** The two steps of a dish in the kitchen: Listo (crossed out, it stays) and delivered (it leaves). There is no undo (Shanky, 2026-12-30). */
export function useReady(tickets: KitchenTicket[]) {
  const [, start] = useTransition();
  // Tapped here; the fresh list confirms them a moment later
  const [marked, setMarked] = useState<ReadonlySet<string>>(new Set());
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const [locked, setLocked] = useState<ReadonlySet<string>>(new Set());
  const [failed, setFailed] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const isReady = (i: Items[number]) => i.kitchen_status === "ready" || marked.has(i.id);

  const mark = (items: Items) => {
    const ids = items.filter((i) => !isReady(i)).map((i) => i.id);
    if (!ids.length) return;
    setFailed(false);
    setMarked((m) => plus(m, ids)); setLocked((l) => plus(l, ids));
    setTimeout(() => setLocked((l) => without(l, ids)), LOCK_MS);
    // If it fails they go back to normal at once, to be tapped again
    start(async () => { try { await setKitchenStatus(ids, "ready"); } catch { setMarked((m) => without(m, ids)); setFailed(true); } });
  };
  const deliver = (items: Items) => {
    const ids = items.map((i) => i.id);
    if (ids.some((id) => locked.has(id))) return;
    setFailed(false); setNote(null);
    setGone((g) => plus(g, ids));
    start(async () => { try { setNote(await setKitchenStatus(ids, "served")); } catch { setGone((g) => without(g, ids)); setFailed(true); } });
  };
  /** What is still in the kitchen: the delivered dishes leave at once. */
  const shown = tickets.map((t) => ({ ...t, items: t.items.filter((i) => !gone.has(i.id)) })).filter((t) => t.items.length);
  return { shown, isReady, mark, deliver, isLocked: (items: Items) => items.some((i) => locked.has(i.id)), failed, note };
}
