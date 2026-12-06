export type Channel = "mesa" | "delivery";
export type CategorySchedule = { category_id: string; channel: Channel; mode: "always" | "never" | "schedule"; days: string; from_minute: number; to_minute: number };

export const TIMEZONE = "America/Santiago";
export const DAY_NAMES = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

/** Current ISO weekday (1 = Monday) and minute of day in the restaurant's time zone. */
export function nowInRestaurant(date = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: TIMEZONE, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(date).map((p) => [p.type, p.value]));
  const day = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(parts.weekday) + 1;
  return { day, minute: Number(parts.hour) * 60 + Number(parts.minute) };
}

/** Is a category visible right now under this schedule? No schedule = always visible. */
export function isOpen(s: CategorySchedule | undefined, date = new Date()) {
  if (!s || s.mode === "always") return true;
  if (s.mode === "never") return false;
  const { day, minute } = nowInRestaurant(date);
  const days = s.days.split(",").map(Number);
  if (s.from_minute <= s.to_minute) return days.includes(day) && minute >= s.from_minute && minute < s.to_minute;
  // Overnight window, e.g. 20:00–02:00: after midnight counts for the previous day
  const prev = day === 1 ? 7 : day - 1;
  return (days.includes(day) && minute >= s.from_minute) || (days.includes(prev) && minute < s.to_minute);
}

export const toHHMM = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
export const fromHHMM = (s: string) => { const [h, m] = s.split(":").map(Number); return (h || 0) * 60 + (m || 0); };

export function describe(s: CategorySchedule | undefined) {
  if (!s || s.mode === "always") return "Siempre";
  if (s.mode === "never") return "Nunca";
  const days = s.days.split(",").map(Number).sort();
  const dayText = days.length === 7 ? "Todos los días" : days.join(",") === "1,2,3,4,5" ? "Lun a Vie" : days.map((d) => DAY_NAMES[d - 1]).join(", ");
  return `${dayText} ${toHHMM(s.from_minute)}–${toHHMM(s.to_minute === 1440 ? 0 : s.to_minute)}`;
}
