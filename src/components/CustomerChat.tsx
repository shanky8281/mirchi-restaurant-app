import { Suspense } from "react";
import { connection } from "next/server";
import { BRAND } from "@/lib/brand";
import { getChatbotConfig } from "@/lib/chatbot";
import { getDb } from "@/lib/db";
import { ChatWidget } from "@/app/pedir/ChatWidget";

/** The customer's chat, on every public page of the store. Shows nothing while the chatbot is off. */
export function CustomerChat() {
  return <Suspense><Chat /></Suspense>;
}

async function Chat() {
  await connection();
  if (!getDb()) return null;
  const bot = await getChatbotConfig().catch(() => null);
  return bot?.web && bot.key ? <ChatWidget brand={BRAND.name} logo={BRAND.logo} greeting={bot.greeting} /> : null;
}
