"use server";

import { headers } from "next/headers";
import { getDb } from "@/lib/db";
import { ensureColumnsOnce } from "@/lib/migrate";
import { currentCustomer, linkOrderToCustomer } from "@/lib/customers";
import { MAX_TEXT, answer, confirmDraft, getChatbotConfig } from "@/lib/chatbot";
import { saveOrderSource } from "@/lib/ads";
import { addMessage, chatView, createWebSession, getSession, type ChatView } from "@/lib/chat-store";

type Res = { ok: true; chat: ChatView } | { ok: false; error: string };
const fail = (e: unknown): Res => { console.error("[chat]", e); return { ok: false, error: "No pudimos enviar tu mensaje. Intenta de nuevo." }; };

// Simple protection against spam: at most 30 messages per 10 minutes from one address (the daily limit is in chatbot.ts).
const recent = new Map<string, number[]>();
async function tooMany() {
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? h.get("x-real-ip") ?? "127.0.0.1").split(",")[0].trim();
  const now = Date.now();
  if (recent.size > 5000) recent.clear();
  const list = (recent.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  recent.set(ip, [...list, now].slice(-31));
  return list.length >= 30;
}

/** Web conversations only: a WhatsApp conversation can never be opened from a browser. */
const webSession = async (id: string | null) => { const s = id ? await getSession(id) : null; return s?.channel === "web" ? s : null; };

/** The saved conversation of this browser (also asked every few seconds while a person of the team is answering). */
export async function loadChat(id: string): Promise<ChatView | null> {
  try { return (await webSession(String(id))) ? await chatView(String(id)) : null; } catch { return null; }
}

export async function sendChat(id: string | null, text: string): Promise<Res> {
  try {
    const clean = String(text ?? "").trim().slice(0, MAX_TEXT);
    if (!clean) return { ok: false, error: "Escribe un mensaje." };
    if (!getDb()) return fail("no database");
    await ensureColumnsOnce(getDb()!);
    if (!(await getChatbotConfig()).web) return { ok: false, error: "El chat no está disponible ahora." };
    if (await tooMany()) return { ok: false, error: "Demasiados mensajes seguidos. Espera unos minutos." };
    const s = (await webSession(id)) ?? await createWebSession();
    const messageId = await addMessage(s.id, "customer", clean);
    const c = await currentCustomer();
    await answer(s.id, messageId!, c ? { nombre: c.name || undefined, telefono: c.phone || undefined, direccion: c.address?.street || undefined, comuna: c.address?.locality || undefined, indicaciones: c.address?.extra || undefined } : null);
    return { ok: true, chat: (await chatView(s.id))! };
  } catch (e) { return fail(e); }
}

export async function confirmChatOrder(id: string, draftId: string, from?: unknown): Promise<Res> {
  try {
    if (!(await webSession(String(id)))) return { ok: false, error: "No encontramos esta conversación." };
    if (await tooMany()) return { ok: false, error: "Demasiados mensajes seguidos. Espera unos minutos." };
    const r = await confirmDraft(id, String(draftId));
    if (r?.order && r.input) await linkOrderToCustomer(r.order, r.input);
    if (r?.order) await saveOrderSource(r.order.id, from);
    return { ok: true, chat: (await chatView(id))! };
  } catch (e) { return fail(e); }
}
