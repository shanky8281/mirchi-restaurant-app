"use server";

import { refresh } from "next/cache";
import { guardAction } from "@/lib/auth";
import { setSetting } from "@/lib/rappi";
import { getChatbotConfig, testKey } from "@/lib/chatbot";
import { getWhatsappChatConfig, staffReply, subscribeWhatsapp } from "@/lib/chat-whatsapp";
import { chatView, inbox, setHuman, setNeedsStaff, type ChatView, type InboxRow } from "@/lib/chat-store";

type Result = { ok: true; message: string } | { ok: false; error: string };
const fail = (e: unknown): Result => ({ ok: false, error: e instanceof Error ? e.message : String(e) });
const text = (fd: FormData, k: string, max = 500) => String(fd.get(k) ?? "").trim().slice(0, max);

export async function pollChats(openId: string | null): Promise<{ chats: InboxRow[]; chat: ChatView | null }> {
  await guardAction("delivery");
  const [chats, chat] = await Promise.all([inbox(), openId ? chatView(openId) : null]);
  return { chats, chat };
}

export async function replyAction(id: string, message: string): Promise<Result> {
  try {
    await guardAction("delivery");
    const t = message.trim().slice(0, 2000);
    if (!t) return { ok: false, error: "Escribe un mensaje." };
    await staffReply(id, t);
    await setHuman(id, true, false); // the bot stays quiet while the team answers
    return { ok: true, message: "Enviado" };
  } catch (e) { return fail(e); }
}

export async function setBotAction(id: string, on: boolean): Promise<Result> {
  try { await guardAction("delivery"); await setHuman(id, !on, false); return { ok: true, message: on ? "El bot sigue la conversación" : "Tú sigues la conversación" }; } catch (e) { return fail(e); }
}

export async function markSeenAction(id: string): Promise<Result> {
  try { await guardAction("delivery"); await setNeedsStaff(id, false); return { ok: true, message: "Listo" }; } catch (e) { return fail(e); }
}

export async function saveKeyAction(fd: FormData): Promise<Result> {
  try {
    await guardAction("ajustes");
    const key = text(fd, "key") || (await getChatbotConfig()).key;
    if (!key) return { ok: false, error: "Pega la API key de Anthropic." };
    await testKey(key);
    await setSetting("anthropic_api_key", key);
    await setSetting("chatbot_last_error", null);
    refresh();
    return { ok: true, message: "La API key funciona" };
  } catch (e) { return fail(e); }
}

export async function toggleChannelAction(channel: "web" | "whatsapp", on: boolean): Promise<Result> {
  try {
    await guardAction("ajustes");
    if (on && !(await getChatbotConfig()).key) return { ok: false, error: "Primero guarda la API key de Anthropic." };
    if (on && channel === "whatsapp") {
      const w = await getWhatsappChatConfig();
      if (!w.token || !w.phoneId || !w.appSecret) return { ok: false, error: "Primero conecta WhatsApp más abajo." };
    }
    await setSetting(channel === "web" ? "chatbot_web" : "chatbot_whatsapp", on ? "1" : "0");
    refresh();
    return { ok: true, message: on ? "Bot encendido" : "Bot apagado" };
  } catch (e) { return fail(e); }
}

export async function saveInfoAction(fd: FormData): Promise<Result> {
  try {
    await guardAction("ajustes");
    const max = Math.floor(Number(text(fd, "dailyMax")));
    if (!Number.isFinite(max) || max < 1 || max > 20000) return { ok: false, error: "El límite diario debe ser un número entre 1 y 20.000." };
    await setSetting("chatbot_info", text(fd, "info", 8000) || null);
    await setSetting("chatbot_greeting", text(fd, "greeting", 300) || null);
    await setSetting("chatbot_daily_max", String(max));
    refresh();
    return { ok: true, message: "Guardado" };
  } catch (e) { return fail(e); }
}

export async function saveWhatsappAction(fd: FormData): Promise<Result> {
  try {
    await guardAction("ajustes");
    const phoneId = text(fd, "phoneId"), wabaId = text(fd, "wabaId");
    if ([phoneId, wabaId].some((x) => x && !/^\d+$/.test(x))) return { ok: false, error: "Los identificadores de Meta son solo números." };
    // Empty secret fields keep what is saved (it is never sent back to the browser)
    if (text(fd, "token")) await setSetting("wa_token", text(fd, "token", 1000));
    if (text(fd, "appSecret")) await setSetting("wa_app_secret", text(fd, "appSecret"));
    await setSetting("wa_phone_id", phoneId || null);
    await setSetting("wa_waba_id", wabaId || null);
    refresh();
    return { ok: true, message: "Guardado" };
  } catch (e) { return fail(e); }
}

export async function subscribeAction(): Promise<Result> {
  try { await guardAction("ajustes"); await subscribeWhatsapp(); return { ok: true, message: "Meta enviará los mensajes a la app" }; } catch (e) { return fail(e); }
}
