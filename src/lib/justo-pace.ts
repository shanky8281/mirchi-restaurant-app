import { HOURS_START, openState, type ShopHours } from "./hours-rules";
import { nowInRestaurant } from "./schedule";

/**
 * How often to read Justo.
 *
 * - The app token has no weekly quota, only 120 calls a minute: Justo is read each time a screen asks (every 5 s).
 * - The personal key has 1,000 s a week for both apps together, and each call counts as at least 0.1 s: 10,000 calls.
 *   They go where the orders are: every 30 s at lunch and dinner, 75 s the rest of the opening hours and 2 min while
 *   closed. A week of that is about 8,800 calls, which leaves room for "Listo", closing and the like.
 * - If more was spent than planned, the fast hours stop first; every 2 min is always kept back until the week ends,
 *   because without quota no order would arrive at all.
 */
const MIN = 60_000, WEEK = 7 * 24 * 60 * MIN;
const CLOSED = 2 * MIN, OPEN = 75_000, RUSH = 29_000;
/** 12:00-15:00 and 19:00-22:00: 8 of every 10 delivery orders (two weeks of December 2026). */
const RUSH_HOURS = [[720, 900], [1140, 1320]];
/** Below Justo's 10,000: calls made outside the apps count too. */
const CALLS_PER_WEEK = 9_400;
/** Justo renews the quota on Sundays at 03:00 UTC. */
const RENEWAL = Date.UTC(2026, 11, 27, 3);

export function quotaWeek(now = Date.now()) {
  const n = Math.floor((now - RENEWAL) / WEEK);
  return { n, start: RENEWAL + n * WEEK, end: RENEWAL + (n + 1) * WEEK };
}

/** Calls to assume when nobody counted yet this week: a reading every 2 min until now. */
export const assumedCalls = (now = Date.now()) => Math.round((now - quotaWeek(now).start) / CLOSED);

export function justoInterval({ appToken, used, hours, now = new Date() }: { appToken: boolean; used: number; hours: ShopHours | null; now?: Date }) {
  if (appToken) return 4_500;
  const left = quotaWeek(now.getTime()).end - now.getTime();
  const calls = CALLS_PER_WEEK - used;
  if (calls <= left / CLOSED) return Math.min(15 * MIN, Math.max(CLOSED, left / Math.max(1, calls)));
  if (!openState(hours ?? HOURS_START, now).open) return CLOSED;
  const { minute } = nowInRestaurant(now);
  return RUSH_HOURS.some(([from, to]) => minute >= from && minute < to) ? RUSH : OPEN;
}
