// Opening hours of the restaurant: rules and texts shared by the websites, the staff app and the server.
import { nowInRestaurant, toHHMM } from "./schedule";
import { addDays, chileYmd } from "./time";

/** Minutes of one day; `to` goes up to 1440 (midnight). */
export type Range = { from: number; to: number };
/** Dates with other hours than usual (both included). No ranges = closed. */
export type SpecialDay = { from: string; to: string; name: string; ranges: Range[] };
/** week[0] = Monday. A day without ranges is closed. */
export type ShopHours = { week: Range[][]; special: SpecialDay[] };

const r = (from: number, to: number): Range[] => [{ from, to }];
/** What the owner has in Justo (read on 2026-12-25): the form starts with it, but nothing uses it until it is saved. */
export const HOURS_START: ShopHours = { week: [[], r(690, 1320), r(690, 1320), r(690, 1320), r(690, 1350), r(690, 1350), r(690, 1320)], special: [] };

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const validDay = (d: string) => YMD.test(d) && !Number.isNaN(Date.parse(`${d}T12:00:00Z`)) && new Date(`${d}T12:00:00Z`).toISOString().startsWith(d);
const weekdayIndex = (ymd: string) => (new Date(`${ymd}T12:00:00Z`).getUTCDay() + 6) % 7;
const FULL_ES = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
const FULL_EN = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const dayName = (i: number, lang: "es" | "en" = "es") => (lang === "en" ? FULL_EN : FULL_ES)[i];

function cleanRanges(raw: unknown, where: string): Range[] {
  const list = (Array.isArray(raw) ? raw : []).slice(0, 4).map((x) => ({ from: Math.round(Number(x?.from)), to: Math.round(Number(x?.to)) || 1440 }))
    .sort((a, b) => a.from - b.from);
  for (const [i, x] of list.entries()) {
    if (!(x.from >= 0 && x.from < 1440 && x.to <= 1440)) throw new Error(`Revisa las horas de ${where}.`);
    if (x.from >= x.to) throw new Error(`En ${where}, la hora de cierre debe ser después de la de apertura. Si cierran después de medianoche, termina ese día a las 00:00 y agrega el resto al día siguiente.`);
    if (i && x.from < list[i - 1].to) throw new Error(`En ${where} hay dos horarios que se cruzan.`);
  }
  return list;
}

/** Checks what was typed. Throws a message for the person; past special days are dropped. */
export function cleanHours(raw: Partial<ShopHours>, today = chileYmd()): ShopHours {
  const week = FULL_ES.map((d, i) => cleanRanges(raw.week?.[i], d));
  if (!week.some((d) => d.length)) throw new Error("Deja al menos un día abierto. Para cerrar unas fechas, usa un día especial.");
  const special = (Array.isArray(raw.special) ? raw.special : []).slice(0, 80).map((s) => {
    const from = String(s.from ?? ""), to = String(s.to || from), name = String(s.name ?? "").trim().slice(0, 60);
    if (!validDay(from) || !validDay(to)) throw new Error(`Elige la fecha del día especial${name ? ` “${name}”` : ""}.`);
    if (to < from) throw new Error(`El día especial del ${dateText(from)} termina antes de empezar.`);
    if (to > addDays(from, 92)) throw new Error(`El día especial del ${dateText(from)} dura más de tres meses. Revisa las fechas.`);
    return { from, to, name, ranges: cleanRanges(s.ranges, name || dateText(from)) };
  }).filter((s) => s.to >= today).sort((a, b) => (a.from < b.from ? -1 : 1));
  special.forEach((s, i) => { if (i && s.from <= special[i - 1].to) throw new Error(`El ${dateText(s.from)} está en dos días especiales. Deja solo uno.`); });
  return { week, special };
}

export const specialOf = (h: ShopHours, ymd: string) => h.special.find((s) => ymd >= s.from && ymd <= s.to);
/** Opening hours on a date: the special day if there is one, otherwise the weekday. */
export const rangesOn = (h: ShopHours, ymd: string) => specialOf(h, ymd)?.ranges ?? h.week[weekdayIndex(ymd)];
/** Each date with special hours from today on. */
export function specialDates(h: ShopHours, today = chileYmd()): { day: string; ranges: Range[] }[] {
  const out: { day: string; ranges: Range[] }[] = [];
  for (const s of h.special) for (let d = s.from; d <= s.to; d = addDays(d, 1)) if (d >= today) out.push({ day: d, ranges: s.ranges });
  return out;
}

export type NextOpening = { day: string; minute: number; /** 0 = today, 1 = tomorrow. */ inDays: number };
/** Open now? If not, when it opens next (null = not in the next 100 days). */
export function openState(h: ShopHours, now = new Date()): { open: boolean; next: NextOpening | null } {
  const today = chileYmd(now), { minute } = nowInRestaurant(now);
  if (rangesOn(h, today).some((x) => minute >= x.from && minute < x.to)) return { open: true, next: null };
  for (let i = 0; i <= 100; i++) {
    const day = addDays(today, i), x = rangesOn(h, day).find((x) => i > 0 || x.from > minute);
    if (x) return { open: false, next: { day, minute: x.from, inDays: i } };
  }
  return { open: false, next: null };
}

const dateText = (ymd: string, lang: "es" | "en" = "es") => new Date(`${ymd}T12:00:00Z`).toLocaleDateString(lang === "en" ? "en-GB" : "es-CL", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).replace(",", "");
export const rangesText = (list: Range[], lang: "es" | "en" = "es") => list.length ? list.map((x) => `${toHHMM(x.from)}–${toHHMM(x.to)}`).join(", ") : lang === "en" ? "closed" : "cerrado";

/** The hours for customers, one line per group of equal days, then the special days of the next 30 days. */
export function hoursText(h: ShopHours, lang: "es" | "en" = "es", today = chileYmd()): string {
  const lines: string[] = [];
  for (let i = 0; i < 7;) {
    let j = i;
    while (j < 6 && rangesText(h.week[j + 1]) === rangesText(h.week[i])) j++;
    lines.push(`${dayName(i, lang)}${j === i ? "" : `${lang === "en" ? " to " : " a "}${lang === "en" ? dayName(j, lang) : dayName(j).toLowerCase()}`}: ${rangesText(h.week[i], lang)}`);
    i = j + 1;
  }
  const soon = addDays(today, 30);
  for (const s of h.special) if (s.to >= today && s.from <= soon)
    lines.push(`${dateText(s.from, lang).replace(/^./, (c) => c.toUpperCase())}${s.to > s.from ? `${lang === "en" ? " to " : " al "}${dateText(s.to, lang)}` : ""}${s.name ? ` (${lang === "en" ? HOLIDAY_EN[s.name] ?? s.name : s.name})` : ""}: ${rangesText(s.ranges, lang)}`);
  return lines.join("\n");
}

/** English names of the holidays that the Horario page suggests; a name written by hand is shown as it is. */
const HOLIDAY_EN: Record<string, string> = {
  "Año Nuevo": "New Year", "Viernes Santo": "Good Friday", "Sábado Santo": "Holy Saturday", "Día del Trabajo": "Labour Day", "Glorias Navales": "Navy Day",
  "Pueblos Indígenas": "Indigenous Peoples' Day", "San Pedro y San Pablo": "Saint Peter and Saint Paul", "Virgen del Carmen": "Our Lady of Mount Carmel",
  "Asunción de la Virgen": "Assumption of Mary", "Fiestas Patrias": "Independence Day holidays", "Glorias del Ejército": "Army Day", "Encuentro de Dos Mundos": "Columbus Day",
  "Iglesias Evangélicas": "Reformation Day", "Todos los Santos": "All Saints' Day", "Inmaculada Concepción": "Immaculate Conception", "Navidad": "Christmas",
};

/** Public holidays in Chile from a day on (elections are not included: the date changes each time). */
export function chileHolidays(from: string, count = 6): { day: string; name: string }[] {
  const out: { day: string; name: string }[] = [];
  for (let y = Number(from.slice(0, 4)); out.length < count + 20; y++) {
    const at = (m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const wd = (ymd: string) => weekdayIndex(ymd); // 0 = Monday
    // Easter Sunday (Gregorian calendar)
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, k = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
    const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - k - (c % 4)) % 7, m = Math.floor((a + 11 * k + 22 * l) / 451), n = k + l - 7 * m + 114;
    const easter = at(Math.floor(n / 31), (n % 31) + 1);
    // Law 19.668: from Tuesday to Thursday it moves to that week's Monday, a Friday to the next Monday
    const toMonday = (d: string) => { const w = wd(d); return w >= 1 && w <= 3 ? addDays(d, -w) : w === 4 ? addDays(d, 3) : d; };
    const reform = at(10, 31), w31 = wd(reform);
    const list: [string, string][] = [
      [at(1, 1), "Año Nuevo"], [addDays(easter, -2), "Viernes Santo"], [addDays(easter, -1), "Sábado Santo"], [at(5, 1), "Día del Trabajo"], [at(5, 21), "Glorias Navales"],
      [at(6, y % 4 < 2 ? 20 : 21), "Pueblos Indígenas"], [toMonday(at(6, 29)), "San Pedro y San Pablo"], [at(7, 16), "Virgen del Carmen"], [at(8, 15), "Asunción de la Virgen"],
      [at(9, 18), "Fiestas Patrias"], [at(9, 19), "Glorias del Ejército"], [toMonday(at(10, 12)), "Encuentro de Dos Mundos"],
      [w31 === 1 ? addDays(reform, -4) : w31 === 2 ? addDays(reform, 2) : reform, "Iglesias Evangélicas"], [at(11, 1), "Todos los Santos"], [at(12, 8), "Inmaculada Concepción"], [at(12, 25), "Navidad"],
    ];
    if (wd(at(1, 2)) === 0) list.push([at(1, 2), "Año Nuevo"]);
    if ([0, 4].includes(wd(at(9, 17)))) list.push([at(9, 17), "Fiestas Patrias"]);
    if (wd(at(9, 20)) === 4) list.push([at(9, 20), "Fiestas Patrias"]);
    out.push(...list.map(([day, name]) => ({ day, name })));
  }
  return out.filter((h) => h.day >= from).sort((x, y) => (x.day < y.day ? -1 : 1)).slice(0, count);
}
