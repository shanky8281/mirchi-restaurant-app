"use client";

import { useState, useTransition } from "react";
import type { KitchenTicket } from "@/lib/pos";
import { setKitchenStatus } from "../pos-actions";

/** Which dishes are Listo, and how to mark more. A Listo dish stays on the screen until it is delivered; there is no undo (Shanky, 2026-12-30 and 31). */
export function useReady() {
  const [, start] = useTransition();
  const [marked, setMarked] = useState<ReadonlySet<string>>(new Set()); // tapped here; the fresh list confirms them a moment later
  const [failed, setFailed] = useState(false);
  const isReady = (i: KitchenTicket["items"][number]) => i.kitchen_status === "ready" || marked.has(i.id);
  const mark = (items: KitchenTicket["items"]) => {
    const ids = items.filter((i) => !isReady(i)).map((i) => i.id);
    if (!ids.length) return;
    setFailed(false);
    setMarked((m) => new Set([...m, ...ids]));
    // If it fails they go back to normal at once, to be tapped again
    start(async () => { try { await setKitchenStatus(ids, "ready"); } catch { setMarked((m) => new Set([...m].filter((id) => !ids.includes(id)))); setFailed(true); } });
  };
  return { isReady, mark, failed };
}
