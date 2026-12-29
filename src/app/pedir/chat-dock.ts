"use client";

import { useEffect, useSyncExternalStore } from "react";

/** What the page needs from the chat bubble: `raised` = the cart bar is at the bottom, `covered` = a window is open over the page. */
export type Dock = { raised: boolean; covered: boolean };
const REST: Dock = { raised: false, covered: false };
let dock = REST;
const listeners = new Set<() => void>();
const set = (d: Dock) => { dock = d; listeners.forEach((f) => f()); };

/** Used by a page to move or hide the bubble (back to normal when the customer leaves the page). */
export function usePlaceChat({ raised, covered }: Dock) {
  useEffect(() => { set({ raised, covered }); return () => set(REST); }, [raised, covered]);
}
export const useChatDock = () => useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f); }; }, () => dock, () => REST);

const KEY = "casaaji-chat-v1";
/** This browser's conversation. */
export const savedChat = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
export const saveChat = (id: string) => { try { localStorage.setItem(KEY, id); } catch { /* private window: the chat lasts until the page closes */ } };
