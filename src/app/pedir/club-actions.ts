"use server";

import { headers } from "next/headers";
import { BRAND } from "@/lib/brand";
import { ClubError, club, clearMemberCookie, currentMemberId, setMemberCookie, type JoinInput, type MemberDetail } from "@/lib/club";
import type { ClubConfig, ClubMember } from "@/lib/club-rules";
import { getLang } from "@/lib/lang";
import { currentCustomer } from "@/lib/customers";
import { myOrders, type MyOrder } from "@/lib/my-orders";

type Done = { ok: true } | { ok: false; error: string };

// At most 12 tries per 10 minutes from one address (each phone has its own limit too)
const recent = new Map<string, number[]>();
async function slowDown() {
  const h = await headers(), now = Date.now();
  const ip = (h.get("x-forwarded-for") ?? h.get("x-real-ip") ?? "local").split(",")[0].trim();
  const list = (recent.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  if (list.length >= 12) throw new ClubError("Demasiados intentos. Espera unos minutos.");
  if (recent.size > 5000) recent.clear();
  recent.set(ip, [...list, now]);
}

const say = (e: unknown) => {
  if (e instanceof ClubError) return e.message;
  console.error("club", (e as Error).message);
  return "El club no responde en este momento. Intenta de nuevo en unos minutos.";
};

export async function joinClub(input: JoinInput): Promise<Done> {
  try {
    await slowDown();
    if (!/^\d{4}$/.test(String(input.pin ?? ""))) return { ok: false, error: "Elige un PIN de 4 números." };
    if (!input.birth) return { ok: false, error: "Escribe tu cumpleaños (día y mes)." };
    const { member } = await club<{ member: ClubMember }>({ do: "join", brand: BRAND.key, input });
    await setMemberCookie(member.id);
    return { ok: true };
  } catch (e) { return { ok: false, error: say(e) }; }
}

export async function loginClub(phone: string, pin: string): Promise<Done> {
  try {
    await slowDown();
    const m = await club<ClubMember>({ do: "login", phone: String(phone), pin: String(pin) });
    await setMemberCookie(m.id);
    return { ok: true };
  } catch (e) { return { ok: false, error: say(e) }; }
}

export async function leaveClubSession() { await clearMemberCookie(); }

export type ClubView = { config: ClubConfig; mine: Omit<MemberDetail, "config"> | null; prefill: { name: string; phone: string; email: string } | null };

export async function clubView(): Promise<ClubView | { error: string }> {
  try {
    const id = await currentMemberId();
    const d = id ? await club<MemberDetail | null>({ do: "get", id }) : null;
    if (d) { const { config, ...mine } = d; return { config, mine, prefill: null }; }
    const [config, c] = await Promise.all([club<ClubConfig>({ do: "config" }), currentCustomer()]);
    return { config, mine: null, prefill: c ? { name: c.name, phone: c.phone, email: c.email ?? "" } : null };
  } catch (e) { return { error: say(e) }; }
}

/** Orders of this browser and of the signed-in customer. */
export async function listMyOrders(tokens: string[]): Promise<MyOrder[]> {
  try { return await myOrders(Array.isArray(tokens) ? tokens : [], await getLang()); }
  catch (e) { console.error("listMyOrders", e); return []; }
}
