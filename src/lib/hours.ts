import "server-only";
import { cleanHours, specialDates, type Range, type ShopHours } from "./hours-rules";
import { getSetting } from "./pos";
import { toHHMM } from "./schedule";
import { getUberConfig, setSetting, uberFetch } from "./uber";

/**
 * Opening hours of this restaurant (Horario in the staff app). One place for all: the web store, the chatbot, the
 * table reservations and the delivery apps follow it. null until somebody saves it the first time: then everything
 * works as before (the web store only has its on/off switch).
 */
export async function getShopHours(): Promise<ShopHours | null> {
  const v = await getSetting("shop_hours");
  if (!v) return null;
  try { return cleanHours(JSON.parse(v)); } catch (e) { console.error("horario", (e as Error).message); return null; }
}

/** What happened the last time the hours were sent to Uber Eats. */
export type UberHoursSync = { at: string; ok: boolean; message: string };

// Uber has no 24:00; 23:59 is the end of the day
const end = (m: number) => (m >= 1440 ? "23:59" : toHHMM(m));
export const uberPeriods = (list: Range[]) => list.map((x) => ({ start_time: toHHMM(x.from), end_time: end(x.to) }));

/** Is a store of Uber Eats linked to this app? "sandbox" = Uber's test store, not the real one. */
export async function uberLink(): Promise<"none" | "sandbox" | "production"> {
  const c = await getUberConfig();
  return c.clientId && c.clientSecret && c.storeId ? c.env : "none";
}

/**
 * Sends the hours to Uber Eats. The special days have their own call, and each one replaces all the dates sent before.
 * The weekly hours travel inside the menu (Uber has no other place for them), so the menu is sent again with the same
 * choices as the last time, but only if this app already sent the menu of this store: it never replaces a menu made in Uber.
 */
export async function sendHoursToUber(hours: ShopHours, origin: string): Promise<UberHoursSync> {
  const at = new Date().toISOString();
  const done = async (ok: boolean, message: string) => {
    const r = { at, ok, message };
    await setSetting("uber_hours_last", JSON.stringify(r));
    return r;
  };
  try {
    const { storeId } = await getUberConfig();
    const holiday_hours = Object.fromEntries(specialDates(hours).map((d) => [d.day,
      // Closed all day is written 00:00 to 00:00
      { open_time_periods: d.ranges.length ? uberPeriods(d.ranges) : [{ start_time: "00:00", end_time: "00:00" }] }]));
    await uberFetch(`/v1/eats/stores/${encodeURIComponent(storeId)}/holiday-hours`, { method: "POST", body: JSON.stringify({ holiday_hours }) });
    const last = JSON.parse((await getSetting("uber_menu_opts")) ?? "null") as { storeId: string; photos: boolean; onlyWeb: boolean } | null;
    if (last?.storeId !== storeId) return done(false, "Días especiales enviados. Falta el horario de la semana: va junto con el menú, así que envía el menú una vez en Delivery → Uber Eats.");
    const { uploadUberMenu } = await import("./uber-menu");
    await uploadUberMenu({ origin, photos: last.photos, onlyWeb: last.onlyWeb });
    return done(true, "Horario de la semana y días especiales enviados.");
  } catch (e) {
    return done(false, (e as Error).message);
  }
}
