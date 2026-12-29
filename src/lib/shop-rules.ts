// The ON/OFF button of the whole shop: what the server (src/lib/shop.ts) and the button in the header share.

/** Setting: "1" while the shop is switched off. */
export const SHOP_OFF = "shop_off";

/** One place where customers order, and how the last change went there. */
export type ShopChannel = {
  name: string;
  /** paused: closed by the button. open: taking orders. closed: outside its own hours. manual: somebody has to do it in that app. error: tried and failed. */
  state: "open" | "paused" | "closed" | "manual" | "error";
  /** Paused until (ms): the app renews it before while the shop is off. */
  until?: number | null;
  message?: string | null;
};

export type ShopState = { on: boolean; /** ms */ since: number | null; by: string | null; channels: ShopChannel[]; /** Still telling the delivery apps. */ working: boolean };

/** Longest pause a delivery app allows, from Justo's list ("30 min", "2 h 2 min", "24 h"). */
export function longestPause(options: string[] | undefined): number {
  const minutes = (options ?? []).map((o) => Number(/(\d+)\s*h/.exec(o)?.[1] ?? 0) * 60 + Number(/(\d+)\s*min/.exec(o)?.[1] ?? 0)).filter((m) => m > 0);
  return minutes.length ? Math.max(...minutes) : 60;
}
