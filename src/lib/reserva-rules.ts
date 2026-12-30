// Table reservations: rules and texts shared by the website, the staff app and the server.

import { rangesOn, specialOf, type ShopHours } from "./hours-rules";

/** When tables can be booked: weekdays (1 = Monday) and the first and last arrival, in minutes of the day. */
export type ReservaHours = { days: number[]; from: number; to: number };
export type ReservaConfig = {
  on: boolean; hours: ReservaHours[];
  /** Minutes between the times offered. */ step: number;
  /** Minutes a table is kept. */ duration: number;
  /** Minimum minutes before arrival. */ notice: number;
  daysAhead: number; maxParty: number;
  /** People with a reservation at the same time; null = all the seats of the restaurant. */ seats: number | null;
  /** Groups of this size or more wait for the restaurant's answer; 0 = everybody is confirmed at once. */ confirmFrom: number;
  /** Hours before arrival for the reminder email; 0 = none. */ remind: number;
  before: string; after: string;
  /** Receives an email for each web reservation. */ notify: string;
};

/** The rules the owner already used in Justo (Mirchi, read on 2026-12-22): 12:00 to 22:00 for 60 minutes, so the last arrival is at 21:00. */
export const RESERVA_DEFAULT: ReservaConfig = {
  on: true, hours: [{ days: [2, 3, 4, 5, 6, 7], from: 720, to: 1260 }], step: 30, duration: 60, notice: 15, daysAhead: 30, maxParty: 20,
  seats: null, confirmFrom: 0, remind: 1, before: "", after: "", notify: "",
};

export type ReservaStatus = "pending" | "confirmed" | "seated" | "noshow" | "cancelled";
export const STATUS_LABEL: Record<ReservaStatus, string> = { pending: "Por confirmar", confirmed: "Confirmada", seated: "En la mesa", noshow: "No llegó", cancelled: "Cancelada" };
/** Reservations that take seats. */
export const HOLDS: ReservaStatus[] = ["pending", "confirmed", "seated"];
export const OCCASIONS = ["Cumpleaños", "Aniversario", "Cita", "Reunión de trabajo", "Otra celebración"];

export type Reserva = {
  id: string; token: string; code: string; day: string; minute: number; duration: number; party: number; name: string; phone: string; email: string | null;
  note: string | null; occasion: string | null; status: ReservaStatus; tables: string[]; source: "web" | "local"; tabId: string | null; cancelledBy: "cliente" | "local" | null; isNew: boolean;
};
export type ReservaBlock = { id: string; day: string; from: number | null; to: number | null; reason: string | null };
export type Slot = { minute: number; free: boolean };

const text = (loc: string, ymd: string, o: Intl.DateTimeFormatOptions) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString(loc, { timeZone: "UTC", ...o });
/** "viernes 25 de diciembre" */
export const longDay = (ymd: string, loc = "es-CL") => text(loc, ymd, { weekday: "long", day: "numeric", month: "long" }).replace(",", "");
export const shortDay = (ymd: string, loc = "es-CL") => ({ weekday: text(loc, ymd, { weekday: "short" }).replace(".", ""), day: text(loc, ymd, { day: "numeric" }), month: text(loc, ymd, { month: "short" }).replace(".", "") });
/** 1 = Monday */
export const weekday = (ymd: string) => new Date(`${ymd}T12:00:00Z`).getUTCDay() || 7;
export const people = (n: number) => `${n} ${n === 1 ? "persona" : "personas"}`;

/** Times offered on a weekday, in order. */
export function slotsOf(c: Pick<ReservaConfig, "hours" | "step">, ymd: string): number[] {
  const d = weekday(ymd), out = new Set<number>();
  for (const h of c.hours) if (h.days.includes(d)) for (let m = h.from; m <= h.to; m += Math.max(5, c.step)) out.add(m);
  return [...out].sort((a, b) => a - b);
}
/** The same, inside the restaurant's opening hours. A special day offers its own hours, also on a weekday without reservations. */
export function openSlots(c: Pick<ReservaConfig, "hours" | "step" | "duration">, shop: ShopHours | null, ymd: string): number[] {
  if (!shop) return slotsOf(c, ymd);
  const special = specialOf(shop, ymd);
  if (!special) return slotsOf(c, ymd).filter((m) => rangesOn(shop, ymd).some((x) => m >= x.from && m < x.to));
  const out: number[] = [];
  for (const x of special.ranges) for (let m = x.from; m + c.duration <= x.to; m += Math.max(5, c.step)) out.push(m);
  return out;
}
/** Most people at the same time between two minutes. */
export function peak(list: { minute: number; duration: number; party: number }[], from: number, to: number) {
  const near = list.filter((r) => r.minute < to && r.minute + r.duration > from);
  return Math.max(0, ...[from, ...near.map((r) => r.minute).filter((m) => m > from)].map((t) => near.filter((r) => r.minute <= t && r.minute + r.duration > t).reduce((n, r) => n + r.party, 0)));
}
