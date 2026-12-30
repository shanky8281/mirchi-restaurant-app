"use client";

import { useRef, useState, useTransition } from "react";
import { setKitchenStatus } from "../pos-actions";

/** A dish marked Listo stays crossed out this long and then leaves the kitchen. There is no undo (Shanky, 2026-12-30). */
const LEAVE_MS = 2000;

/** Dishes just marked Listo on this screen, and how to mark more. */
export function useReady() {
  const [, start] = useTransition();
  const [marked, setMarked] = useState<ReadonlySet<string>>(new Set());
  const [failed, setFailed] = useState(false);
  const sent = useRef(new Set<string>()); // a second tap on the same dish does nothing
  const mark = (all: string[]) => {
    const ids = all.filter((id) => !sent.current.has(id));
    if (!ids.length) return;
    for (const id of ids) sent.current.add(id);
    setFailed(false);
    setMarked((m) => new Set([...m, ...ids]));
    setTimeout(() => start(async () => {
      const clear = () => {
        for (const id of ids) sent.current.delete(id);
        setMarked((m) => new Set([...m].filter((id) => !ids.includes(id))));
      };
      // They stay crossed out until the fresh list arrives without them. If it fails they go back to normal at once, to be tapped again
      try { await setKitchenStatus(ids, "ready"); setTimeout(clear, 10_000); } catch { clear(); setFailed(true); }
    }), LEAVE_MS);
  };
  return { marked, mark, failed };
}
