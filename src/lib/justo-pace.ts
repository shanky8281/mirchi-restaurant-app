import { HOURS_START, openState, type ShopHours } from "./hours-rules";
import { nowInRestaurant } from "./schedule";

/**
 * How often to read Justo.
 *
 * - The app token has no weekly quota, only 120 calls a minute: Justo is read each time a screen asks (every 5 s).
 * - The personal key has 1,000 s a week for both apps together. A call costs what it lasts in Justo, at least 0.1 s, so it
 *   is counted in tenths of a second (10,000 a week) and corrected with the real figure, which Justo gives for free.
 *   They go where the orders are: every 30 s at lunch and dinner, 75 s the rest of the opening hours and 2 min while closed.
 * - If the rest of the week at that pace does not fit in what is left, the closed hours slow down first (up to 10 min) and
 *   only then the open ones, all week alike: without quota no order arrives at all (it ran out on 2027-01-01).
 */
const MIN = 60_000, WEEK = 7 * 24 * 60 * MIN;
const CLOSED = 2 * MIN, OPEN = 75_000, RUSH = 29_000, SLOWEST_CLOSED = 10 * MIN, SLOWEST = 15 * MIN;
/** 12:00-15:00 and 19:00-22:00: 8 of every 10 delivery orders (two weeks of December 2026). */
const RUSH_HOURS = [[720, 900], [1140, 1320]];
/** Part of the quota for readings. The rest is for Listo, closing, pausing the apps and uses outside the apps. */
const FOR_READING = 0.92;
/** Justo renews the quota on Sundays at 03:00 UTC. */
const RENEWAL = Date.UTC(2026, 11, 27, 3);

export function quotaWeek(now = Date.now()) {
  const n = Math.floor((now - RENEWAL) / WEEK);
  return { n, start: RENEWAL + n * WEEK, end: RENEWAL + (n + 1) * WEEK };
}

/** Tenths of a second to assume when nobody counted yet this week: a reading every 2 min until now. */
export const assumedUse = (now = Date.now()) => Math.round((now - quotaWeek(now).start) / CLOSED);

/** What a call costs, in tenths of a second. */
export const costOf = (ms: number) => Math.max(1, Math.round(ms) / 100);

/** The normal wait at this moment. */
function normal(hours: ShopHours, at: Date) {
  if (!openState(hours, at).open) return CLOSED;
  const { minute } = nowInRestaurant(at);
  return RUSH_HOURS.some(([from, to]) => minute >= from && minute < to) ? RUSH : OPEN;
}

/** Readings from now to the end of the week at the normal pace. Worked out every 15 minutes: it looks at the hours of the whole week. */
let last: { key: string; plan: { open: number; closed: number } } | null = null;
function planned(hours: ShopHours, now: number) {
  const step = 15 * MIN, end = quotaWeek(now).end, key = `${Math.floor(now / step)} ${JSON.stringify(hours)}`;
  if (last?.key === key) return last.plan;
  let open = 0, closed = 0;
  for (let t = now; t < end; t += step) {
    const wait = normal(hours, new Date(t)), n = Math.min(step, end - t) / wait;
    if (wait === CLOSED) closed += n; else open += n;
  }
  last = { key, plan: { open, closed } };
  return last.plan;
}

/** `used`: tenths of a second spent this week. `cost`: what one reading costs, in the same unit. */
export function justoInterval({ appToken, used, limit = 10_000, cost = 1, hours, now = new Date() }: { appToken: boolean; used: number; limit?: number; cost?: number; hours: ShopHours | null; now?: Date }) {
  if (appToken) return 4_500;
  const h = hours ?? HOURS_START, wait = normal(h, now), readings = (limit * FOR_READING - used) / cost;
  if (readings < 1) return SLOWEST;
  const { open, closed } = planned(h, now.getTime());
  if (open + closed <= readings) return wait;
  const least = closed * CLOSED / SLOWEST_CLOSED; // the closed hours at their slowest
  if (wait === CLOSED) return open + least <= readings ? Math.min(SLOWEST_CLOSED, CLOSED * closed / (readings - open)) : SLOWEST_CLOSED;
  return open + least <= readings ? wait : Math.min(SLOWEST, wait * (open + least) / readings);
}
