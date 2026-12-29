"use server";

import { refresh } from "next/cache";
import { currentStaff, guardAction } from "@/lib/auth";
import { getShop, setShop } from "@/lib/shop";
import type { ShopState } from "@/lib/shop-rules";
import { callSister, sisterReady } from "@/lib/sister";

export type ShopView = { shop: ShopState; /** null: its app did not answer. */ sisterOn: boolean | null };

const askSister = (on: boolean | null, by: string) => sisterReady()
  ? callSister<{ on: boolean }>({ op: "shop", on, by }, 6000).then((r) => r.on).catch(() => null) : Promise.resolve(null);

/** For the window of the ON/OFF button. */
export async function shopStatus(withSister = true): Promise<ShopView> {
  const s = await guardAction();
  const [shop, sisterOn] = await Promise.all([getShop(), withSister ? askSister(null, s.name) : null]);
  return { shop, sisterOn };
}

/** Switches this restaurant on or off everywhere, or both restaurants. */
export async function switchShop(on: boolean, both: boolean): Promise<{ view: ShopView; error?: string }> {
  if (!(await currentStaff())) return { view: { shop: await getShop(), sisterOn: null }, error: "Tu sesión terminó. Vuelve a entrar con tu PIN." };
  const s = await guardAction("cobrar", "ajustes");
  const [shop, sisterOn] = await Promise.all([setShop(on, s.name), askSister(both ? on : null, s.name)]);
  refresh();
  return { view: { shop, sisterOn }, error: both && sisterOn !== on ? "La otra app no respondió: cámbiala desde ella." : undefined };
}
