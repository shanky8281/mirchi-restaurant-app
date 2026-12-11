export function minutesSince(d: Date | string | null): number {
  if (!d) return 0;
  return Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / 60000));
}
export function ago(d: Date | string | null): string {
  const m = minutesSince(d);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

export const TZ = "America/Santiago";
/** Milliseconds Chile is ahead of UTC at that instant (negative). */
function tzOffsetMs(d: Date) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(d).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(d.getTime() / 1000) * 1000;
}
/** "YYYY-MM-DD" of an instant in Chile. */
export function chileYmd(d: Date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
/** The instant a Chile calendar day starts. */
export function chileDayStart(ymd: string) {
  const guess = new Date(`${ymd}T00:00:00Z`);
  let t = new Date(guess.getTime() - tzOffsetMs(guess));
  const again = tzOffsetMs(t);
  if (again !== tzOffsetMs(guess)) t = new Date(guess.getTime() - again);
  return t;
}
/** Adds days to a "YYYY-MM-DD". */
export function addDays(ymd: string, n: number) {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/** Hour 0-23 of an instant in Chile. */
export function chileHour(d: Date) {
  return Number(new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", hour: "2-digit" }).format(d));
}
