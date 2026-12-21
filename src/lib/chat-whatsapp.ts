import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { BRAND } from "./brand";
import { clp } from "./money";
import { q } from "./pos";
import { getWhatsappConfig, graph } from "./marketing";
import { setSetting } from "./rappi";
import { MAX_TEXT, answer, confirmDraft, getChatbotConfig, type BotReply } from "./chatbot";
import { addMessage, getSession, setNeedsStaff, whatsappSession, type ChatMessage, type BillCard, type DraftCard } from "./chat-store";

/**
 * The chatbot on WhatsApp (Meta's Cloud API). Uses the same token and phone number as Marketing.
 * Meta sends the customers' messages to /api/whatsapp/webhook, signed with the Meta app's secret.
 */
export async function getWhatsappChatConfig() {
  const rows = await q<{ k: string; v: string }>("SELECT k, v FROM settings WHERE k IN ('wa_app_secret','wa_verify_token','wa_last_webhook','wa_last_rejected')");
  const v = Object.fromEntries(rows.map((r) => [r.k, r.v])) as Record<string, string | undefined>;
  let verifyToken = v.wa_verify_token;
  if (!verifyToken) {
    verifyToken = randomBytes(16).toString("hex");
    await setSetting("wa_verify_token", verifyToken);
  }
  return { ...(await getWhatsappConfig()), appSecret: v.wa_app_secret ?? "", verifyToken, lastWebhook: v.wa_last_webhook ?? "", lastRejected: v.wa_last_rejected ?? "" };
}

export function verifyMetaSignature(raw: string, header: string | null, secret: string) {
  if (!secret || !header?.startsWith("sha256=")) return false;
  const want = createHmac("sha256", secret).update(raw).digest(), got = Buffer.from(header.slice(7), "hex");
  return want.length === got.length && timingSafeEqual(want, got);
}

/** Asks Meta to send this WhatsApp account's messages to the app's webhook. */
export async function subscribeWhatsapp() {
  const cfg = await getWhatsappConfig();
  if (!cfg.token || !cfg.wabaId) throw new Error("Falta el token o el identificador de la cuenta de WhatsApp Business.");
  await graph(cfg, `${cfg.wabaId}/subscribed_apps`, {});
}

async function send(to: string, message: Record<string, unknown>) {
  const cfg = await getWhatsappConfig();
  if (!cfg.token || !cfg.phoneId) throw new Error("Falta conectar WhatsApp en Chatbot → Configuración.");
  await graph(cfg, `${cfg.phoneId}/messages`, { messaging_product: "whatsapp", recipient_type: "individual", to, ...message });
}
export const sendText = (to: string, text: string) => send(to, { type: "text", text: { preview_url: false, body: text.slice(0, 4000) } });

function draftText(c: DraftCard | BillCard) {
  const en = c.lang === "en";
  return [
    ...c.lines.map((l) => `${l.qty} x ${l.name}: ${clp(l.total)}${l.detail ? `\n   ${l.detail}` : ""}`), "",
    c.service === "pickup" ? (en ? "Pickup at the restaurant" : "Retiro en local") : `Delivery: ${c.address}`,
    ...(c.service === "delivery" ? [`${en ? "Delivery fee" : "Despacho"}: ${clp(c.fee)}`] : []),
    `${en ? "Name" : "Nombre"}: ${c.name} (${c.phone})`, `${en ? "Payment" : "Pago"}: ${c.payment}`, `*Total: ${clp(c.total)}*`,
  ].join("\n");
}

export async function sendReply(to: string, r: BotReply) {
  const c = r.card;
  if (c?.type === "draft") {
    // Text next to buttons can only have 1024 characters: a long order goes in its own message first
    let body = `${r.text}\n\n${draftText(c)}`;
    if (body.length > 1000) { await sendText(to, body); body = `Total: ${clp(c.total)}`; }
    const en = c.lang === "en";
    return send(to, { type: "interactive", interactive: { type: "button", body: { text: body }, action: { buttons: [
      { type: "reply", reply: { id: `ok:${c.draftId}`, title: en ? "Confirm order" : "Confirmar pedido" } },
      { type: "reply", reply: { id: "change", title: en ? "Change it" : "Cambiar algo" } },
    ] } } });
  }
  if (c?.type === "bill") await sendText(to, `${r.text}\n\n*${c.brand} · ${c.code}*\n${draftText(c)}`);
  if (c?.type === "order" || c?.type === "bill") {
    const pay = c.type === "order" && c.pay;
    const url = `https://${BRAND.domain}/pedir/estado/${c.token}${pay ? "?pagar=1" : ""}`;
    const label = pay ? (c.lang === "en" ? "Pay now" : "Pagar ahora") : c.lang === "en" ? "See my order" : "Ver mi pedido";
    return send(to, { type: "interactive", interactive: { type: "cta_url", body: { text: c.type === "bill" ? (c.lang === "en" ? "Follow your order here." : "Sigue tu pedido aquí.") : r.text }, action: { name: "cta_url", parameters: { display_text: label, url } } } });
  }
  return sendText(to, r.text);
}

type Incoming = { id: string; from: string; timestamp: string; type: string; text?: { body?: string }; button?: { text?: string }; interactive?: { button_reply?: { id: string; title: string } } };
type Webhook = { entry?: { changes?: { field?: string; value?: { metadata?: { phone_number_id?: string }; contacts?: { wa_id: string; profile?: { name?: string } }[]; messages?: Incoming[] } }[] }[] };

/** Handles one delivery from Meta. Runs after the 200 answer, because Meta sends it again when the answer is slow. */
export async function handleWhatsapp(data: Webhook) {
  const [{ phoneId }, bot] = await Promise.all([getWhatsappConfig(), getChatbotConfig()]);
  const jobs: Promise<void>[] = [];
  for (const change of (data.entry ?? []).flatMap((e) => e.changes ?? [])) {
    const v = change.value;
    // Two restaurants can share one Meta app: only this restaurant's number is answered here
    if (change.field !== "messages" || !v?.messages || v.metadata?.phone_number_id !== phoneId) continue;
    for (const m of v.messages) jobs.push(handleMessage(m, v.contacts?.find((c) => c.wa_id === m.from)?.profile?.name ?? null, bot.whatsapp));
  }
  for (const r of await Promise.allSettled(jobs)) if (r.status === "rejected") console.error("[whatsapp]", r.reason);
}

const ONLY_TEXT = "Por ahora solo puedo leer mensajes de texto. ¿Me lo escribes?";

async function handleMessage(m: Incoming, name: string | null, botOn: boolean) {
  if (!/^\d{8,15}$/.test(m.from) || ["reaction", "sticker", "system", "unsupported"].includes(m.type)) return;
  const tapped = m.interactive?.button_reply;
  const text = (m.text?.body ?? tapped?.title ?? m.button?.text ?? "").trim().slice(0, MAX_TEXT);
  const s = await whatsappSession(m.from, name);
  const id = await addMessage(s.id, "customer", text || `(${{ audio: "audio", image: "foto", location: "ubicación", video: "video", document: "archivo" }[m.type] ?? "mensaje"} en WhatsApp)`, { externalId: m.id });
  if (id == null) return; // already handled
  // Bot switched off, or a message Meta could only deliver much later: leave it for the team
  if (!botOn || Date.now() / 1000 - Number(m.timestamp) > 30 * 60) return setNeedsStaff(s.id, true);
  let reply: BotReply | null;
  if (tapped?.id.startsWith("ok:")) reply = await confirmDraft(s.id, tapped.id.slice(3));
  else if (!text) {
    if (s.status === "human") return setNeedsStaff(s.id, true);
    reply = { text: ONLY_TEXT };
    await addMessage(s.id, "bot", reply.text);
  } else {
    // People often split a sentence in several messages: wait a moment and answer them together
    await new Promise((r) => setTimeout(r, 1500));
    reply = await answer(s.id, id);
  }
  if (!reply) return;
  try { await sendReply(m.from, reply); }
  catch (e) {
    console.error("[whatsapp] send", e);
    await setNeedsStaff(s.id, true);
    await setSetting("chatbot_last_error", JSON.stringify({ at: new Date().toISOString(), message: `WhatsApp: ${(e as Error).message}`.slice(0, 500) }));
  }
}

/** A person of the team answers from the Chatbot page. */
export async function staffReply(sessionId: string, text: string): Promise<ChatMessage["id"] | null> {
  const s = await getSession(sessionId);
  if (!s) throw new Error("No encontramos esta conversación.");
  if (s.channel === "whatsapp") {
    try { await sendText(s.externalId!, text); }
    catch (e) { throw Object.assign(new Error((e as { code?: number }).code === 131047 ? "Pasaron más de 24 horas desde el último mensaje del cliente: WhatsApp ya no permite responder." : `WhatsApp: ${(e as Error).message}`)); }
  }
  return addMessage(sessionId, "staff", text);
}
