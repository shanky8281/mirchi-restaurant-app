"use server";

import { headers } from "next/headers";
import { currentCustomer } from "@/lib/customers";
import { ReservaError, availability, blocksOf, bookOnline, cancelByCustomer, reservaByToken, reservaConfig, type ReservaInput } from "@/lib/reservas";
import { getShopHours } from "@/lib/hours";
import { openSlots, type Slot } from "@/lib/reserva-rules";
import { addDays, chileYmd } from "@/lib/time";

type Done<T = object> = ({ ok: true } & T) | { ok: false; error: string };

// At most 10 reservations or cancellations per 10 minutes from one address
const recent = new Map<string, number[]>();
async function slowDown() {
  const h = await headers(), now = Date.now();
  const ip = (h.get("x-forwarded-for") ?? h.get("x-real-ip") ?? "local").split(",")[0].trim();
  const list = (recent.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  if (list.length >= 10) throw new ReservaError("Demasiados intentos. Espera unos minutos.");
  if (recent.size > 5000) recent.clear();
  recent.set(ip, [...list, now]);
}
const say = (e: unknown) => {
  if (e instanceof ReservaError) return e.message;
  console.error("reservas", (e as Error).message);
  return "No pudimos guardar tu reserva. Intenta de nuevo en unos minutos.";
};

export type ReservaDays = { on: boolean; maxParty: number; before: string; confirmFrom: number; days: { day: string; open: boolean }[]; prefill: { name: string; phone: string; email: string } | null };

/** The days a customer can choose from, and who is signed in. */
export async function reservaDays(): Promise<ReservaDays> {
  const c = await reservaConfig(), today = chileYmd(), last = addDays(today, c.daysAhead);
  const [shop, blocks, me] = await Promise.all([getShopHours(), blocksOf(today, last), currentCustomer()]);
  const days = Array.from({ length: c.daysAhead + 1 }, (_, i) => addDays(today, i))
    .map((day) => ({ day, open: openSlots(c, shop, day).length > 0 && !blocks.some((b) => b.day === day && b.from == null) }));
  // Too late for a table today: today is not offered
  if (days[0]?.open && !(await availability(today, 1)).slots.length) days[0].open = false;
  return { on: c.on, maxParty: c.maxParty, before: c.before, confirmFrom: c.confirmFrom, days, prefill: me ? { name: me.name, phone: me.phone, email: me.email ?? "" } : null };
}

export async function reservaTimes(day: string, party: number): Promise<Slot[]> {
  return (await availability(String(day), Math.max(1, Math.round(Number(party)) || 1))).slots;
}

export async function makeReserva(input: ReservaInput): Promise<Done<{ token: string }>> {
  try { await slowDown(); return { ok: true, token: (await bookOnline(input)).token }; }
  catch (e) { return { ok: false, error: say(e) }; }
}

export async function cancelReserva(token: string): Promise<Done> {
  try { await slowDown(); await cancelByCustomer(String(token)); return { ok: true }; }
  catch (e) { return { ok: false, error: say(e) }; }
}

/** Upcoming reservations made on this browser. */
export async function myReservas(tokens: string[]) {
  const list = await Promise.all((Array.isArray(tokens) ? tokens : []).slice(0, 8).map((t) => reservaByToken(String(t)).catch(() => null)));
  const today = chileYmd();
  return list.filter((r) => r && r.day >= today && (r.status === "pending" || r.status === "confirmed")).map((r) => ({ token: r!.token, day: r!.day, minute: r!.minute, party: r!.party }));
}
