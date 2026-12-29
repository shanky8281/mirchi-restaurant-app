import { getT } from "@/lib/lang";
import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { getDb } from "@/lib/db";
import { ensureColumnsOnce } from "@/lib/migrate";
import { BRAND } from "@/lib/brand";
import { guardPage } from "@/lib/auth";
import { getChatbotConfig } from "@/lib/chatbot";
import { getWhatsappChatConfig } from "@/lib/chat-whatsapp";
import { botUsage, inbox } from "@/lib/chat-store";
import { NotConnected } from "@/components/NotConnected";
import { ChatbotHome } from "./ChatbotHome";

export const metadata: Metadata = { title: `Chatbot · ${BRAND.name}` };

/** The customer chatbot: conversations (answer as a person) and its settings. */
export default async function ChatbotPage() {
  const tr = await getT();
  return <Suspense fallback={<p className="text-stone-500">{tr("Cargando…")}</p>}><Chatbot /></Suspense>;
}

const when = (s: string) => { try { return JSON.parse(s) as { at: string; message?: string; reason?: string }; } catch { return null; } };

async function Chatbot() {
  await connection();
  const staff = await guardPage("delivery", "ajustes");
  const db = getDb();
  if (!db) return <NotConnected />;
  await ensureColumnsOnce(db);
  const canChat = staff.perms.includes("delivery"), canSetup = staff.perms.includes("ajustes");
  const chats = canChat ? await inbox() : [];
  if (!canSetup) return <ChatbotHome chats={chats} canChat setup={null} />;
  const [cfg, wa, usage] = await Promise.all([getChatbotConfig(), getWhatsappChatConfig(), botUsage()]);
  return (
    <ChatbotHome chats={chats} canChat={canChat} setup={{
      web: cfg.web, whatsapp: cfg.whatsapp, hasKey: !!cfg.key, info: cfg.info, greeting: cfg.greeting, dailyMax: cfg.dailyMax, usage, lastError: when(cfg.lastError),
      wa: { hasToken: !!wa.token, phoneId: wa.phoneId, wabaId: wa.wabaId, hasSecret: !!wa.appSecret, verifyToken: wa.verifyToken, url: `${BRAND.staffOrigin}/api/whatsapp/webhook`, lastWebhook: wa.lastWebhook, lastRejected: when(wa.lastRejected) },
    }} />
  );
}
