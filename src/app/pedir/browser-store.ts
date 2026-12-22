"use client";

import { useSyncExternalStore } from "react";
import type { NewItem } from "@/components/ModifierDialog";

/** What this browser remembers of the store: the cart and the links of the orders placed here. */
export type CartLine = NewItem & { key: string };
const CART = "casaaji-cart-v1", ORDERS = "casaaji-orders-v1", CHANGED = "store-cart";

function read<T>(key: string): T[] {
  try { const v = JSON.parse(localStorage.getItem(key) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}
function write(key: string, v: unknown[]) { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* private window */ } }

export const savedCart = () => read<CartLine>(CART);
export function saveCart(lines: CartLine[]) { write(CART, lines); window.dispatchEvent(new Event(CHANGED)); }

export const myOrderTokens = () => read<string>(ORDERS);
export function rememberOrderToken(token: string) { write(ORDERS, [token, ...myOrderTokens().filter((t) => t !== token)].slice(0, 40)); }

const count = () => savedCart().reduce((n, l) => n + (Number(l.quantity) || 0), 0);
/** Dishes in the cart, on any page of the store. */
export const useCartCount = () => useSyncExternalStore((f) => {
  window.addEventListener(CHANGED, f); window.addEventListener("storage", f);
  return () => { window.removeEventListener(CHANGED, f); window.removeEventListener("storage", f); };
}, count, () => 0);

const RESERVAS = "casaaji-reservas-v1";
export const myReservaTokens = () => read<string>(RESERVAS);
export function rememberReserva(token: string) { write(RESERVAS, [token, ...myReservaTokens().filter((t) => t !== token)].slice(0, 8)); }
