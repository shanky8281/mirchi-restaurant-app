import "server-only";
import { reservaConfig } from "./reservas";
import { picanteText } from "./picante";
import { randomUUID } from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import { BRAND } from "./brand";
import { clp } from "./money";
import { cleanGroupName, cleanOptionName } from "./modifiers";
import { getMenuRoles, getPosMenu, q, type PosMenu, type PosProduct } from "./pos";
import { setSetting } from "./rappi";
import { longDay } from "./reserva-rules";
import { DAY_NAMES, nowInRestaurant, toHHMM } from "./schedule";
import { getSiteInfo } from "./site";
import { checkWebOrder, createWebOrder, getWebOrder, getWebStoreConfig, FeeChanged, TotalChanged, type WebOrderInput, type WebStoreConfig } from "./webstore";
import { linkOrderToChat } from "./chat-orders";
import { addMessage, backToBot, botUsage, claimDraft, getSession, lastMessages, setDraft, setHuman, setNeedsStaff,
  type ChatCard, type ChatDraft, type ChatMessage, type ChatSession, type DraftCard } from "./chat-store";

/**
 * Customer chatbot (web store and WhatsApp). Claude answers questions with the menu and the restaurant's own information,
 * and prepares orders. It can never place one: it only fills in a draft, which the server prices from the Delivery menu,
 * and the customer's own "Confirmar" sends it through the same createWebOrder as the online store.
 */
const MODEL = "claude-haiku-5-5";
/** US dollars per million tokens (platform.claude.com pricing, prompts up to 100K tokens). */
const PRICE = { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 };
const MAX_STEPS = 6;
export const MAX_TEXT = 1000;

export type ChatbotConfig = { web: boolean; whatsapp: boolean; key: string; info: string; greeting: string; dailyMax: number; lastError: string };

export async function getChatbotConfig(): Promise<ChatbotConfig> {
  const keys = ["chatbot_web", "chatbot_whatsapp", "anthropic_api_key", "chatbot_info", "chatbot_greeting", "chatbot_daily_max", "chatbot_last_error"];
  const rows = await q<{ k: string; v: string }>("SELECT k, v FROM settings WHERE k IN (?)", [keys]);
  const v = Object.fromEntries(rows.map((r) => [r.k, r.v])) as Record<string, string | undefined>;
  return {
    web: v.chatbot_web === "1", whatsapp: v.chatbot_whatsapp === "1", key: v.anthropic_api_key ?? "", info: v.chatbot_info ?? "",
    greeting: v.chatbot_greeting || `¡Hola! Soy el asistente virtual de ${BRAND.name}. Puedo ayudarte con la carta o tomar tu pedido. ¿Qué se te antoja?`,
    dailyMax: Number(v.chatbot_daily_max) || 500, lastError: v.chatbot_last_error ?? "",
  };
}

const client = (apiKey: string) => new Anthropic({ apiKey, timeout: 25_000, maxRetries: 1, ...(process.env.ANTHROPIC_BASE_URL ? { baseURL: process.env.ANTHROPIC_BASE_URL } : {}) });

/** Checks that a key works (one very short question). Throws a readable error. */
export async function testKey(key: string) {
  try {
    await client(key).messages.create({ model: MODEL, max_tokens: 200, output_config: { effort: "low" }, messages: [{ role: "user", content: "Responde solo: ok" }] });
  } catch (e) { throw new Error(explain(e)); }
}

function explain(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError) return "La API key de Anthropic no es válida o fue desactivada.";
  if (e instanceof Anthropic.RateLimitError) return "Anthropic está limitando las consultas. Intenta de nuevo en un momento.";
  if (e instanceof Anthropic.APIConnectionError) return "No pudimos conectar con Anthropic desde el servidor.";
  if (e instanceof Anthropic.APIError) return `Anthropic respondió: ${e.message}`;
  return e instanceof Error ? e.message : String(e);
}

// ───────────── What the bot knows ─────────────

/** Short ids for the prompt (a full UUID costs many tokens). Longer only if two would be equal. */
export function shortIds(ids: string[]) {
  const toShort = new Map<string, string>(), toFull = new Map<string, string>();
  for (const id of ids) {
    if (toShort.has(id)) continue;
    let n = 6;
    while (n < id.length && toFull.has(id.slice(0, n))) n++;
    toShort.set(id, id.slice(0, n));
    toFull.set(id.slice(0, n), id);
  }
  return { short: (id: string) => toShort.get(id) ?? id, full: (s: string) => toFull.get(s) ?? null };
}

const oneLine = (s: string, max: number) => { const t = s.replace(/\s+/g, " ").trim(); return t.length > max ? `${t.slice(0, max - 1)}…` : t; };
const optionGroups = (p: PosProduct, menu: PosMenu) => p.groups.map((g) => menu.groups[g]).filter((g) => g?.options.length);
const DIET = { vegano: "vegano", vegetariano: "vegetariano", sin_gluten: "sin gluten" } as Record<string, string>;

function menuText(menu: PosMenu, short: (id: string) => string) {
  return menu.categories.map((c) => `## ${c.name}\n` + menu.products.filter((p) => p.category_id === c.id).map((p) => {
    const groups = optionGroups(p, menu);
    const mark = groups.some((g) => g.min_select > 0) ? "elegir opciones" : groups.length ? "opciones extra" : "";
    return [`[${short(p.id)}] ${p.name}`, clp(p.price), p.description ? oneLine(p.description, 160) : "", (p.diet ?? []).map((d) => DIET[d] ?? d).join(", "), mark].filter(Boolean).join(" | ");
  }).join("\n")).join("\n\n");
}

function optionsText(p: PosProduct, menu: PosMenu, short: (id: string) => string) {
  const groups = optionGroups(p, menu);
  if (!groups.length) return `${p.name} no tiene opciones para elegir.`;
  return `Opciones de ${p.name}:\n` + groups.map((g) => {
    const rule = g.min_select > 0 ? `obligatorio, ${g.min_select === g.max_select ? `elegir ${g.min_select}` : `mínimo ${g.min_select}${g.max_select ? `, máximo ${g.max_select}` : ""}`}` : `opcional${g.max_select ? `, máximo ${g.max_select}` : ""}`;
    return `- ${cleanGroupName(g.name)} (${rule}): ${g.options.map((o) => `[${short(o.id)}] ${picanteText(cleanOptionName(o.name))}${o.price ? ` +${clp(o.price)}` : ""}${o.max_qty > 1 ? ` (hasta ${o.max_qty})` : ""}`).join("; ")}`;
  }).join("\n");
}

type Payment = { key: "mercadopago" | "webpay" | "getnet" | "local"; label: string };
function payments(cfg: WebStoreConfig): Payment[] {
  return [cfg.mercadopago && { key: "mercadopago", label: "Mercado Pago (tarjeta o saldo, online)" }, cfg.webpay && { key: "webpay", label: "Webpay (tarjeta, online)" }, cfg.getnet && { key: "getnet", label: "Getnet (tarjeta, online)" },
    cfg.pickup && cfg.payAtPickup && { key: "local", label: "pagar en la caja del local al venir a buscar el pedido (solo retiro en local, nunca al recibir un delivery)" }].filter(Boolean) as Payment[];
}

/** Everything that stays the same between messages, so Anthropic can cache it. Nothing with the time or the customer goes here. */
async function systemPrompt(bot: ChatbotConfig, cfg: WebStoreConfig, menu: PosMenu, short: (id: string) => string) {
  const [site, reservas] = await Promise.all([getSiteInfo(), reservaConfig()]);
  const facts = [
    `Restaurante: ${BRAND.name} (${BRAND.about}), Santiago, Chile.`,
    site.address && `Dirección: ${site.address}`, site.hours && `Horario: ${oneLine(site.hours, 600)}`, site.phone && `Teléfono: ${site.phone}`,
    `Tienda web: https://${BRAND.domain}/pedir`,
    reservas.on ? `Reservas de mesa: el cliente las hace en https://${BRAND.domain}/pedir/reservar. Tú no puedes tomarlas ni ver si hay mesa: comparte ese enlace.` : "Reservas de mesa por la web: no disponibles.",
    cfg.pickup ? `Retiro en local: sí, demora ${cfg.etaPickup}.` : "Retiro en local: no disponible.",
    cfg.delivery ? `Delivery: sí, demora ${cfg.etaDelivery}. Costo: ${cfg.feeFromUber ? "depende de la dirección, se calcula al preparar el pedido" : cfg.deliveryFee ? clp(cfg.deliveryFee) : "gratis"}. Se paga online.` : "Delivery propio: no disponible.",
    cfg.minOrder ? `Pedido mínimo: ${clp(cfg.minOrder)}.` : "",
    `Formas de pago: ${payments(cfg).map((p) => `${p.key} = ${p.label}`).join("; ") || "ninguna disponible ahora"}.`,
    site.about && `Sobre el local: ${oneLine(site.about, 800)}`, cfg.message && `Aviso de la tienda: ${cfg.message}`,
  ].filter(Boolean).join("\n");
  return `Eres el asistente virtual de ${BRAND.name}. Atiendes a clientes por chat: respondes preguntas y tomas pedidos.

Cómo escribes:
- Español de Chile, amable y natural, tuteando. Si el cliente escribe en otro idioma, responde en ese idioma.
- Mensajes cortos, de una a tres frases. Texto simple, sin Markdown, asteriscos ni tablas. Para listas usa líneas con guion, y no más de seis platos a la vez.
- No muestres los códigos entre corchetes: son internos.

Qué puedes decir:
- Usa solo la información de abajo. Si algo no aparece (horario, estacionamiento, promociones), di que no tienes ese dato y ofrece avisar al equipo. No inventes platos, precios, descuentos ni tiempos.
- Alergias: comparte lo que dice la carta, aclara que en la cocina se manipulan todos los ingredientes y ofrece confirmar con el equipo. Nunca asegures que un plato es seguro para una alergia.
- Si preguntan por temas ajenos al restaurante, vuelve amablemente a la carta o al pedido.
- Si preguntan, di que eres un asistente virtual.

Cómo tomas un pedido:
1. Averigua qué platos y cuántos. Si un plato dice "elegir opciones", llama a ver_opciones y pregunta lo que falte. No elijas por el cliente.
2. Averigua si es retiro o delivery, el nombre, el teléfono y la forma de pago. Para delivery también calle, número y comuna. Pide solo lo que falte, varias cosas en un mismo mensaje. Si hay una sola forma de pago posible, no la preguntes.
3. Con todo listo llama a preparar_pedido. El sistema calcula el total y muestra al cliente un resumen con un botón para confirmar.
4. El pedido se envía solo cuando el cliente confirma ese resumen. Tú no puedes enviarlo, así que nunca digas que quedó hecho. Si el cliente quiere cambiar algo, llama otra vez a preparar_pedido con el pedido completo corregido.

Llama a pedir_persona si el cliente pide hablar con alguien, tiene un reclamo, un problema con un pago o un pedido, o necesita algo que no puedes resolver.

# Información del local
${facts}
${bot.info ? `\n# Más información del equipo\n${bot.info.slice(0, 8000)}\n` : ""}
# Carta disponible ahora (código, plato, precio, descripción)
${menuText(menu, short) || "No hay platos disponibles en este horario."}`;
}

const STATE: Record<string, string> = { pending: "recibido, el local lo está revisando", accepted: "en preparación", ready: "listo", picked_up: "entregado o en camino", rejected: "cancelado", cancelled: "cancelado" };
type OrderState = { code: string; state: string | null; status: string; payStatus: string | null };
const orderState = (o: OrderState) => `${o.code}: ${o.status === "voided" ? "cancelado" : o.payStatus && o.payStatus !== "approved" ? "falta pagarlo, no se envió a la cocina" : STATE[o.state ?? ""] ?? "recibido"}`;

/** What changes on every message: time, the order in progress, who the customer is. */
async function turnContext(s: ChatSession, cfg: WebStoreConfig, known: KnownCustomer | null) {
  const { day, minute } = nowInRestaurant();
  const orders = (await Promise.all(s.orders.slice(-3).map((t) => getWebOrder(t)))).filter((o) => o && Date.now() - new Date(o.openedAt).getTime() < 24 * 3600_000);
  return [
    `Ahora es ${DAY_NAMES[day - 1]} ${toHHMM(minute)} en Santiago.`,
    cfg.open ? "La tienda está recibiendo pedidos." : "La tienda NO está recibiendo pedidos ahora: responde preguntas, pero no tomes pedidos.",
    cfg.opens ? `El local está cerrado y abre el ${longDay(cfg.opens.day)} a las ${toHHMM(cfg.opens.minute)}.` : "",
    s.channel === "whatsapp" ? `El cliente escribe por WhatsApp desde el +${s.externalId}${s.name ? ` (perfil: ${s.name})` : ""}. Usa ese teléfono, no lo pidas.` : "",
    known ? `Datos guardados del cliente (confírmalos antes de usarlos): ${JSON.stringify(known)}` : "",
    s.draft ? `Resumen ya mostrado, esperando que el cliente confirme: ${JSON.stringify(s.draft.card)}` : "",
    orders.length ? `Pedidos de este chat: ${orders.map((o) => orderState(o!)).join("; ")}.` : "",
  ].filter(Boolean).join("\n");
}

// ───────────── Tools ─────────────

const TOOLS: Anthropic.Tool[] = [
  { name: "ver_opciones", description: "Muestra las opciones de un plato (salsas, acompañamientos, tamaños) con sus códigos y precios. Úsala antes de pedir un plato con opciones.",
    input_schema: { type: "object", properties: { plato: { type: "string", description: "Código del plato en la carta, sin corchetes" } }, required: ["plato"], additionalProperties: false } },
  { name: "preparar_pedido", description: "Calcula el total y muestra al cliente el resumen para que lo confirme. No envía el pedido. Manda siempre el pedido completo.",
    input_schema: { type: "object", additionalProperties: false, required: ["items", "servicio", "nombre", "telefono", "pago", "idioma"], properties: {
      items: { type: "array", items: { type: "object", additionalProperties: false, required: ["plato", "cantidad"], properties: {
        plato: { type: "string", description: "Código del plato" }, cantidad: { type: "integer" },
        opciones: { type: "array", items: { type: "object", additionalProperties: false, required: ["codigo"], properties: { codigo: { type: "string" }, cantidad: { type: "integer" } } } },
        comentario: { type: "string", description: "Pedido especial para la cocina, por ejemplo: sin cilantro" } } } },
      servicio: { type: "string", enum: ["retiro", "delivery"] }, nombre: { type: "string" }, telefono: { type: "string" },
      direccion: { type: "string", description: "Calle y número (delivery)" }, comuna: { type: "string", description: "Comuna (delivery)" },
      indicaciones: { type: "string", description: "Depto, block u otras indicaciones" }, nota: { type: "string", description: "Nota para el local" },
      pago: { type: "string", enum: ["mercadopago", "webpay", "getnet", "local"] }, idioma: { type: "string", enum: ["es", "en"], description: "Idioma del cliente (en para cualquier otro que no sea español)" } } } },
  { name: "consultar_pedido", description: "Estado de un pedido web que el cliente hizo fuera de este chat. Necesita el código del pedido y el teléfono con que se hizo.",
    input_schema: { type: "object", additionalProperties: false, required: ["codigo", "telefono"], properties: { codigo: { type: "string" }, telefono: { type: "string" } } } },
  { name: "pedir_persona", description: "Avisa al equipo del restaurante para que una persona siga la conversación.",
    input_schema: { type: "object", additionalProperties: false, required: ["motivo"], properties: { motivo: { type: "string" } } } },
];

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const digits = (v: unknown) => String(v ?? "").replace(/\D/g, "");

/** The model's order → the same input the online store sends. Unknown codes come back as an error the model can fix. */
function toOrder(raw: Record<string, unknown>, menu: PosMenu, ids: Ids): WebOrderInput {
  if (!Array.isArray(raw.items) || !raw.items.length) throw new Error("El pedido no tiene platos.");
  const items = (raw.items as Record<string, unknown>[]).map((it) => {
    const p = menu.products.find((x) => x.id === ids.full(str(it?.plato, 40)));
    if (!p) throw new Error(`No existe el plato con código "${str(it?.plato, 40)}". Usa los códigos de la carta.`);
    const quantity = Number(it.cantidad);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) throw new Error(`Cantidad no válida para ${p.name}.`);
    const modifiers = (Array.isArray(it.opciones) ? it.opciones as Record<string, unknown>[] : []).map((o) => {
      const optionId = ids.full(str(o?.codigo, 40));
      if (!optionId || !optionGroups(p, menu).some((g) => g.options.some((x) => x.id === optionId))) throw new Error(`Una opción no existe. ${optionsText(p, menu, ids.short)}`);
      return { optionId, quantity: Math.max(1, Math.floor(Number(o.cantidad)) || 1) };
    });
    return { productId: p.id, quantity, modifiers, comment: str(it.comentario, 200) || undefined };
  });
  if (raw.servicio !== "retiro" && raw.servicio !== "delivery") throw new Error("Falta saber si es retiro o delivery.");
  const payment = raw.pago === "getnet" ? "online" : raw.pago === "mercadopago" || raw.pago === "webpay" || raw.pago === "local" ? raw.pago : null;
  if (!payment) throw new Error("Falta la forma de pago.");
  return { service: raw.servicio === "retiro" ? "pickup" : "delivery", name: str(raw.nombre, 120), phone: str(raw.telefono, 40), address: str(raw.direccion, 250),
    comuna: str(raw.comuna, 60), addressNote: str(raw.indicaciones, 200), note: str(raw.nota, 300), payment, items };
}

const PAY_LABEL = { es: { mercadopago: "Mercado Pago", webpay: "Webpay", online: "Getnet", card: "Tarjeta guardada", local: "En el local, cuando vengas a buscarlo" }, en: { mercadopago: "Mercado Pago (online)", webpay: "Webpay (card, online)", online: "Getnet (card, online)", card: "Saved card", local: "At the restaurant, when you come to pick it up" } };

/** Prices the order on the server and turns it into the summary the customer confirms. */
async function makeDraft(input: WebOrderInput, lang: "es" | "en"): Promise<ChatDraft> {
  const c = await checkWebOrder({ ...input, shownFee: Number.MAX_SAFE_INTEGER, shownTotal: undefined });
  const card: DraftCard = {
    type: "draft", draftId: randomUUID(), lang, service: input.service, name: c.name, phone: c.phone, fee: c.fee, total: c.total,
    address: c.address ? [c.address, input.addressNote].filter(Boolean).join(" · ") : null, payment: PAY_LABEL[lang][input.payment],
    lines: c.lines.map((l) => ({
      qty: l.qty, name: l.name, total: l.qty * (l.price + l.mods.reduce((t, m) => t + m.price * m.qty, 0)),
      detail: [...l.mods.map((m) => `${m.qty > 1 ? `${m.qty}× ` : ""}${cleanOptionName(m.name)}`), l.comment ? `“${l.comment}”` : ""].filter(Boolean).join(", "),
    })),
  };
  return { input: { ...input, shownFee: c.fee, shownTotal: c.total }, card };
}

async function lookUpOrder(codigo: unknown, telefono: unknown): Promise<string> {
  const phone = digits(telefono).slice(-8);
  const rows = await q<{ code: string; customer_phone: string | null; channel_state: string | null; status: string; pay_status: string | null }>(
    "SELECT code, customer_phone, channel_state, status, pay_status FROM tabs WHERE channel='web' AND code=? AND opened_at >= NOW() - INTERVAL 2 DAY", [str(codigo, 12).toUpperCase().replace(/^#/, "")]);
  const o = phone.length === 8 ? rows.find((r) => digits(r.customer_phone).slice(-8) === phone) : undefined;
  return o ? orderState({ code: o.code, state: o.channel_state, status: o.status, payStatus: o.pay_status }) : "No hay un pedido web reciente con ese código y teléfono.";
}

// ───────────── Answering ─────────────

export type KnownCustomer = { nombre?: string; telefono?: string; direccion?: string; comuna?: string; indicaciones?: string };
type Ids = ReturnType<typeof shortIds>;

const TEXT = {
  draft: { es: "Este es tu pedido. Revísalo y confírmalo para enviarlo.", en: "Here is your order. Please check it and confirm to send it." },
  sorry: "Disculpa, en este momento no puedo responder por aquí. Ya le avisé al equipo para que te escriba.",
  limit: "Disculpa, hoy el asistente recibió demasiados mensajes. Ya le avisé al equipo para que te escriba.",
};

/** Conversation as the model sees it. Order summaries are left out (the current one is in turnContext). */
function history(messages: ChatMessage[]): Anthropic.MessageParam[] {
  const out: Anthropic.MessageParam[] = [];
  for (const m of messages) {
    if (!m.text || (!out.length && m.role !== "customer")) continue; // must start with the customer
    out.push({ role: m.role === "customer" ? "user" : "assistant", content: m.role === "staff" ? `(Escribió una persona del equipo) ${m.text}` : m.text });
  }
  return out;
}

const queue = new Map<string, Promise<unknown>>();
/** One message at a time per conversation. */
function inOrder<T>(sessionId: string, fn: () => Promise<T>): Promise<T> {
  const run = (queue.get(sessionId) ?? Promise.resolve()).catch(() => null).then(fn);
  const tail = run.catch(() => null).finally(() => { if (queue.get(sessionId) === tail) queue.delete(sessionId); });
  queue.set(sessionId, tail);
  return run;
}

export type BotReply = { text: string; card?: ChatCard };

const YES = /^\s*(s[ií]|confirmo|confirmar( pedido)?|dale|ok|yes|confirm)[\s.!]*$/i;

/**
 * Answers the customer's latest message (already saved as `messageId`). Returns what to send back, or null when the bot
 * should stay quiet: a person took over, or a newer message will be answered instead.
 */
export function answer(sessionId: string, messageId: number, known: KnownCustomer | null = null): Promise<BotReply | null> {
  return inOrder(sessionId, async () => {
    await backToBot(sessionId); // the team went quiet: the bot takes the conversation again
    const s = await getSession(sessionId);
    if (!s) return null;
    if (s.status === "human") { await setNeedsStaff(sessionId, true); return null; }
    const messages = await lastMessages(sessionId, 40, 12);
    const mine = messages.filter((m) => m.role === "customer").at(-1);
    if (!mine || mine.id !== messageId) return null;
    // "sí" right after the summary is the same as tapping Confirmar
    const before = messages[messages.indexOf(mine) - 1];
    if (s.draftId && before?.card?.type === "draft" && before.card.draftId === s.draftId && YES.test(mine.text)) return confirm(s, s.draftId);

    const bot = await getChatbotConfig();
    let reply: BotReply, cost = 0;
    if (!bot.key || (await botUsage()).day >= bot.dailyMax) {
      await setHuman(sessionId, true);
      reply = { text: bot.key ? TEXT.limit : TEXT.sorry };
    } else {
      const meter = { cost: 0 };
      try {
        reply = await think(s, bot, messages, known, meter);
        if (bot.lastError) await setSetting("chatbot_last_error", null);
      } catch (e) {
        console.error("[chatbot]", e);
        await setSetting("chatbot_last_error", JSON.stringify({ at: new Date().toISOString(), message: explain(e).slice(0, 500) })).catch(() => null);
        await setNeedsStaff(sessionId, true); // the bot tries again with the next message
        reply = { text: TEXT.sorry };
      }
      cost = meter.cost;
    }
    await addMessage(sessionId, "bot", reply.text, { card: reply.card, cost });
    return reply;
  });
}

async function think(s: ChatSession, bot: ChatbotConfig, past: ChatMessage[], known: KnownCustomer | null, meter: { cost: number }): Promise<BotReply> {
  const cfg = await getWebStoreConfig();
  const { delivery } = await getMenuRoles();
  const menu: PosMenu = delivery ? await getPosMenu(delivery, "delivery") : { categories: [], products: [], groups: {} };
  const ids = shortIds([...menu.products.map((p) => p.id), ...Object.values(menu.groups).flatMap((g) => g.options.map((o) => o.id)).sort()]);
  const system: Anthropic.TextBlockParam[] = [{ type: "text", text: await systemPrompt(bot, cfg, menu, ids.short), cache_control: { type: "ephemeral" } }];
  const messages: Anthropic.MessageParam[] = [...history(past), { role: "system", content: await turnContext(s, cfg, known) }];
  const api = client(bot.key);

  for (let step = 0; step < MAX_STEPS; step++) {
    const res = await api.messages.create({ model: MODEL, max_tokens: 8000, output_config: { effort: "low" }, system, tools: TOOLS, messages });
    const u = res.usage;
    meter.cost += u.input_tokens * PRICE.input + u.output_tokens * PRICE.output + (u.cache_read_input_tokens ?? 0) * PRICE.cacheRead + (u.cache_creation_input_tokens ?? 0) * PRICE.cacheWrite;
    const text = res.content.filter((b): b is Anthropic.TextBlock => b.type === "text").map((b) => b.text).join("\n").trim();
    if (res.stop_reason === "refusal") return { text: "Disculpa, con eso no te puedo ayudar. ¿Quieres ver algo de la carta?" };
    if (res.stop_reason !== "tool_use") {
      if (!text) throw new Error(`Respuesta vacía de la IA (${res.stop_reason})`);
      return { text: text.replace(/\*\*/g, "") };
    }
    messages.push({ role: "assistant", content: res.content });
    const results: Anthropic.ToolResultBlockParam[] = [];
    let draft: ChatDraft | null = null;
    for (const call of res.content) {
      if (call.type !== "tool_use") continue;
      const input = (call.input ?? {}) as Record<string, unknown>;
      try {
        let content: string;
        if (call.name === "ver_opciones") {
          const p = menu.products.find((x) => x.id === ids.full(str(input.plato, 40)));
          content = p ? optionsText(p, menu, ids.short) : "No existe un plato con ese código.";
        } else if (call.name === "preparar_pedido") {
          draft = await makeDraft(toOrder(input, menu, ids), input.idioma === "en" ? "en" : "es");
          content = "Resumen mostrado al cliente.";
        } else if (call.name === "consultar_pedido") content = await lookUpOrder(input.codigo, input.telefono);
        else if (call.name === "pedir_persona") {
          await setHuman(s.id, true);
          content = "Equipo avisado. Dile al cliente que una persona le va a responder por este mismo chat, sin prometer cuánto demora.";
        } else content = "Esa función no existe.";
        results.push({ type: "tool_result", tool_use_id: call.id, content });
      } catch (e) {
        results.push({ type: "tool_result", tool_use_id: call.id, is_error: true, content: (e as Error).message });
      }
    }
    if (draft) {
      // The app writes this part itself: the text next to a summary must only ask to confirm it
      await setDraft(s.id, draft);
      return { text: TEXT.draft[draft.card.lang], card: draft.card };
    }
    messages.push({ role: "user", content: results });
  }
  throw new Error("La IA no terminó de responder.");
}

type Confirmed = BotReply & { order?: { id: string; total: number }; input?: WebOrderInput };

/** The customer tapped "Confirmar" on the summary. null = that order was already sent (double tap): nothing new to say. */
export function confirmDraft(sessionId: string, draftId: string): Promise<Confirmed | null> {
  return inOrder(sessionId, async () => {
    const s = await getSession(sessionId);
    if (!s) throw new Error("No encontramos esta conversación.");
    return confirm(s, draftId);
  });
}

async function confirm(s: ChatSession, draftId: string): Promise<Confirmed | null> {
  const say = async (r: BotReply) => { await addMessage(s.id, "bot", r.text, { card: r.card }); return r; };
  const draft = s.draft;
  if (!draft || s.draftId !== draftId || !(await claimDraft(s.id, draftId))) {
    const past = await lastMessages(s.id);
    const shown = past.findIndex((m) => m.card?.type === "draft" && m.card.draftId === draftId);
    const next = shown < 0 ? undefined : past.slice(shown + 1).find((m) => m.card);
    if (next?.card?.type === "order") return null;
    return say({ text: "Ese resumen ya no está vigente. Dime qué quieres pedir y lo preparo de nuevo." });
  }
  const { lang } = draft.card;
  try {
    const o = await createWebOrder(draft.input);
    await linkOrderToChat(s.id, o);
    const pay = draft.input.payment !== "local";
    const text = lang === "en"
      ? pay ? `Your order ${o.code} is ready to be paid. We start cooking as soon as the payment goes through.` : `Thank you! We received your order ${o.code}. You pay ${clp(o.total)} at the restaurant.`
      : pay ? `Tu pedido ${o.code} está listo para pagar. Lo enviamos a la cocina apenas se confirme el pago.` : `¡Gracias! Recibimos tu pedido ${o.code}. Pagas ${clp(o.total)} en el local, cuando vengas a buscarlo.`;
    return { ...(await say({ text, card: { type: "order", token: o.token, code: o.code, total: o.total, pay, lang } })), order: { id: o.id, total: o.total }, input: draft.input };
  } catch (e) {
    if (e instanceof FeeChanged || e instanceof TotalChanged) {
      try {
        const again = await makeDraft(draft.input, lang);
        await setDraft(s.id, again);
        return say({ text: lang === "en" ? "The price changed. Please check the new total and confirm." : "El precio cambió. Revisa el nuevo total y confirma.", card: again.card });
      } catch { /* told below */ }
    }
    return say({ text: `No pude enviar el pedido: ${(e as Error).message}` });
  }
}
