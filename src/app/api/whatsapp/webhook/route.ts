import { after, connection } from "next/server";
import { getDb } from "@/lib/db";
import { ensureColumnsOnce } from "@/lib/migrate";
import { setSetting } from "@/lib/rappi";
import { getWhatsappChatConfig, handleWhatsapp, verifyMetaSignature } from "@/lib/chat-whatsapp";

/** Meta checks the address once, when it is saved in the Meta app. */
export async function GET(request: Request) {
  await connection();
  if (!getDb()) return new Response("database not configured", { status: 503 });
  const p = new URL(request.url).searchParams;
  const { verifyToken } = await getWhatsappChatConfig();
  if (p.get("hub.mode") !== "subscribe" || p.get("hub.verify_token") !== verifyToken) return new Response("forbidden", { status: 403 });
  return new Response(p.get("hub.challenge") ?? "", { headers: { "Content-Type": "text/plain" } });
}

/** Customers' WhatsApp messages. */
export async function POST(request: Request) {
  const db = getDb();
  if (!db) return new Response("database not configured", { status: 503 });
  await ensureColumnsOnce(db);
  const raw = await request.text();
  const { appSecret } = await getWhatsappChatConfig();
  const at = new Date().toISOString();
  if (!verifyMetaSignature(raw, request.headers.get("x-hub-signature-256"), appSecret)) {
    await setSetting("wa_last_rejected", JSON.stringify({ at, reason: appSecret ? "la firma no coincide con la clave secreta de la app" : "falta la clave secreta de la app de Meta" })).catch(() => null);
    return new Response("invalid signature", { status: 401 });
  }
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return new Response("bad json", { status: 400 }); }
  await setSetting("wa_last_webhook", at);
  after(() => handleWhatsapp(data as Parameters<typeof handleWhatsapp>[0]).catch((e) => console.error("[whatsapp]", e)));
  return Response.json({ ok: true });
}
