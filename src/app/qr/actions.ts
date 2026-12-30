"use server";

import { headers } from "next/headers";
import { addFeedback, realTable } from "@/lib/guest";

// At most 30 messages an hour per address: all guests on the restaurant's Wi-Fi share one
const seen = new Map<string, { n: number; since: number }>();
function tooMany(ip: string) {
  const t = seen.get(ip);
  if (!t || Date.now() - t.since > 3600_000) { if (seen.size > 5000) seen.clear(); seen.set(ip, { n: 1, since: Date.now() }); return false; }
  return ++t.n > 30;
}

export async function sendFeedback(rating: number, comment: string, table: string | null): Promise<{ error?: string }> {
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { error: "Elige de 1 a 5 estrellas." };
  const h = await headers();
  if (tooMany((h.get("x-forwarded-for") ?? h.get("x-real-ip") ?? "local").split(",")[0].trim())) return { error: "No se pudo enviar. Intenta más tarde." };
  try {
    await addFeedback(rating, String(comment ?? "").trim().slice(0, 1000) || null, await realTable(table));
    return {};
  } catch (e) {
    console.error("guest feedback", e);
    return { error: "No se pudo enviar. Intenta más tarde." };
  }
}
