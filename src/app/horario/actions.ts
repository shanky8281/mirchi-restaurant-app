"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { guardAction } from "@/lib/auth";
import { getShopHours, sendHoursToUber, uberLink } from "@/lib/hours";
import { cleanHours, rangesOn, specialDates, type ShopHours } from "@/lib/hours-rules";
import { q } from "@/lib/pos";
import { longDay } from "@/lib/reserva-rules";
import { setSetting } from "@/lib/uber";

export type Res = { ok: true; message: string; /** Something the person should look at. */ warn?: string } | { ok: false; error: string };

async function toUber(hours: ShopHours): Promise<string | undefined> {
  if ((await uberLink()) === "none") return;
  const h = await headers(), host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const r = await sendHoursToUber(hours, `${/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? "http" : "https"}://${host}`);
  return r.ok ? undefined : r.message.startsWith("Uber Eats") ? r.message : `Uber Eats: ${r.message}`;
}

/** Reservations already taken on special days, at a time when the restaurant is now closed. */
async function strandedReservas(hours: ShopHours): Promise<string | undefined> {
  const days = specialDates(hours).map((d) => d.day);
  if (!days.length) return;
  const rows = await q<{ day: string; minute: number }>("SELECT DATE_FORMAT(day,'%Y-%m-%d') AS day, minute FROM reservations WHERE day IN (?) AND status IN ('pending','confirmed') ORDER BY day", [days]);
  const hit = rows.filter((r) => !rangesOn(hours, r.day).some((x) => r.minute >= x.from && r.minute < x.to));
  if (hit.length) return `Hay reservas de mesa en horas que ahora están cerradas (${[...new Set(hit.map((r) => longDay(r.day)))].slice(0, 5).join(", ")}). Avísales desde Reservas.`;
}

export async function saveHours(input: ShopHours): Promise<Res> {
  try {
    await guardAction("menu", "ajustes");
    const hours = cleanHours(input);
    await setSetting("shop_hours", JSON.stringify(hours));
    const warn = [await toUber(hours), await strandedReservas(hours)].filter(Boolean).join("\n");
    refresh();
    return { ok: true, message: "Horario guardado", warn: warn || undefined };
  } catch (e) {
    return { ok: false, error: (e as Error).message || "No se pudo guardar." };
  }
}

/** Sends the saved hours to Uber Eats again (after an error). */
export async function resendHours(): Promise<Res> {
  try {
    await guardAction("menu", "ajustes");
    const hours = await getShopHours();
    if (!hours) return { ok: false, error: "Guarda primero el horario." };
    const warn = await toUber(hours);
    refresh();
    return warn ? { ok: false, error: warn } : { ok: true, message: "Horario enviado a Uber Eats" };
  } catch (e) {
    return { ok: false, error: (e as Error).message || "No se pudo enviar." };
  }
}
