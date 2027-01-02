import "server-only";
import { randomUUID } from "node:crypto";
import type { ResultSetHeader } from "mysql2";
import { db, q } from "./pos";
import type { WebOrderInput } from "./webstore";

/** Conversations of the customer chatbot: what is saved and what each side sees. The bot itself is in chatbot.ts. */

export type ChatChannel = "web" | "whatsapp";
export type ChatRole = "customer" | "bot" | "staff";
export type DraftCard = {
  type: "draft"; draftId: string; lines: { qty: number; name: string; detail: string; total: number }[];
  service: "pickup" | "delivery"; address: string | null; payment: string; name: string; phone: string; fee: number; total: number; lang: "es" | "en";
};
export type OrderCard = { type: "order"; token: string; code: string; total: number; pay: boolean; lang: "es" | "en" };
/** Paid order, shown as a bill. */
export type BillCard = Omit<DraftCard, "type" | "draftId"> & { type: "bill"; token: string; code: string; brand: string; at: string };
export type ChatCard = DraftCard | OrderCard | BillCard;
export type ChatMessage = { id: number; role: ChatRole; text: string; card: ChatCard | null; at: string };
export type ChatDraft = { input: WebOrderInput; card: DraftCard };
export type ChatSession = {
  id: string; channel: ChatChannel; externalId: string | null; name: string | null; status: "bot" | "human";
  needsStaff: boolean; draftId: string | null; draft: ChatDraft | null; orders: string[];
};
/** What the customer's browser gets. */
export type ChatView = { id: string; status: "bot" | "human"; draftId: string | null; messages: ChatMessage[] };

const json = <T,>(s: string | null, fallback: T): T => { try { return s ? JSON.parse(s) as T : fallback; } catch { return fallback; } };

type Row = { id: string; channel: ChatChannel; external_id: string | null; name: string | null; status: "bot" | "human"; needs_staff: number; draft_id: string | null; draft: string | null; orders: string | null };
const COLS = "id, channel, external_id, name, status, needs_staff, draft_id, draft, orders";
const toSession = (r: Row): ChatSession => ({
  id: r.id, channel: r.channel, externalId: r.external_id, name: r.name, status: r.status, needsStaff: !!r.needs_staff,
  draftId: r.draft_id, draft: json<ChatDraft | null>(r.draft, null), orders: json<string[]>(r.orders, []),
});

export async function getSession(id: string): Promise<ChatSession | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const [r] = await q<Row>(`SELECT ${COLS} FROM chat_sessions WHERE id=?`, [id]);
  return r ? toSession(r) : null;
}

export async function createWebSession(): Promise<ChatSession> {
  const id = randomUUID();
  await db().query("INSERT INTO chat_sessions (id, channel, last_at) VALUES (?, 'web', NOW())", [id]);
  return (await getSession(id))!;
}

/** The conversation with a WhatsApp number (one per number, it never ends). */
export async function whatsappSession(number: string, name: string | null): Promise<ChatSession> {
  await db().query("INSERT INTO chat_sessions (id, channel, external_id, name, last_at) VALUES (?, 'whatsapp', ?, ?, NOW()) ON DUPLICATE KEY UPDATE name=COALESCE(VALUES(name), name)",
    [randomUUID(), number, name?.slice(0, 255) || null]);
  const [r] = await q<Row>(`SELECT ${COLS} FROM chat_sessions WHERE channel='whatsapp' AND external_id=?`, [number]);
  return toSession(r);
}

/** Saves a message. Returns its id, or null when it was already saved (Meta sometimes delivers a message twice). */
export async function addMessage(sessionId: string, role: ChatRole, text: string, opts: { card?: ChatCard; externalId?: string; cost?: number } = {}): Promise<number | null> {
  const [r] = await db().query<ResultSetHeader>("INSERT IGNORE INTO chat_messages (session_id, role, body, card, external_id, cost) VALUES (?,?,?,?,?,?)",
    [sessionId, role, text.slice(0, 8000), opts.card ? JSON.stringify(opts.card) : null, opts.externalId ?? null, Math.round(opts.cost ?? 0)]);
  if (!r.affectedRows) return null;
  await db().query("UPDATE chat_sessions SET last_at=NOW() WHERE id=?", [sessionId]);
  return r.insertId;
}

/** Latest messages, oldest first. `hours` leaves out old ones: a WhatsApp number can come back weeks later. */
export async function lastMessages(sessionId: string, limit = 60, hours = 24 * 365): Promise<ChatMessage[]> {
  const rows = await q<{ id: number; role: ChatRole; body: string; card: string | null; created_at: Date }>(
    "SELECT id, role, body, card, created_at FROM chat_messages WHERE session_id=? AND created_at >= NOW() - INTERVAL ? HOUR ORDER BY id DESC LIMIT ?", [sessionId, hours, limit]);
  return rows.reverse().map((r) => ({ id: Number(r.id), role: r.role, text: r.body, card: json<ChatCard | null>(r.card, null), at: new Date(r.created_at).toISOString() }));
}

export async function chatView(id: string): Promise<ChatView | null> {
  const s = await getSession(id);
  return s ? { id: s.id, status: s.status, draftId: s.draftId, messages: await lastMessages(id) } : null;
}

export async function setDraft(sessionId: string, draft: ChatDraft | null) {
  await db().query("UPDATE chat_sessions SET draft_id=?, draft=? WHERE id=?", [draft?.card.draftId ?? null, draft ? JSON.stringify(draft) : null, sessionId]);
}

/** Takes the draft out of the conversation. Only one caller gets true, so a double tap never makes two orders. */
export async function claimDraft(sessionId: string, draftId: string) {
  const [r] = await db().query<ResultSetHeader>("UPDATE chat_sessions SET draft_id=NULL, draft=NULL WHERE id=? AND draft_id=?", [sessionId, draftId]);
  return r.affectedRows === 1;
}

export async function addOrder(sessionId: string, orders: string[], token: string) {
  await db().query("UPDATE chat_sessions SET orders=? WHERE id=?", [JSON.stringify([...orders, token].slice(-10)), sessionId]);
}

/** 'human': the team answers and the bot stays quiet. */
export async function setHuman(sessionId: string, human: boolean, needsStaff = human) {
  await db().query("UPDATE chat_sessions SET status=?, human_at=IF(?, NOW(), NULL), needs_staff=? WHERE id=?", [human ? "human" : "bot", human, needsStaff, sessionId]);
}
export async function setNeedsStaff(sessionId: string, on: boolean) {
  await db().query("UPDATE chat_sessions SET needs_staff=? WHERE id=?", [on, sessionId]);
}

/** Nobody from the team wrote for an hour: the bot answers again. */
export async function backToBot(sessionId: string) {
  const [r] = await db().query<ResultSetHeader>("UPDATE chat_sessions SET status='bot', human_at=NULL, needs_staff=0 WHERE id=? AND status='human' AND human_at < NOW() - INTERVAL 1 HOUR", [sessionId]);
  return r.affectedRows === 1;
}

/** How many customers are waiting for a person (red number in the menu). 0 before the tables exist. */
export async function chatsWaiting(): Promise<number> {
  try {
    const [r] = await q<{ n: number }>("SELECT COUNT(*) AS n FROM chat_sessions WHERE needs_staff=1 AND last_at >= NOW() - INTERVAL 1 DAY");
    return Number(r?.n ?? 0);
  } catch { return 0; }
}

export type InboxRow = { id: string; channel: ChatChannel; who: string; status: "bot" | "human"; needsStaff: boolean; orders: number; last: string; at: string };

/** Conversations where the customer wrote something, newest first. */
export async function inbox(): Promise<InboxRow[]> {
  const rows = await q<Row & { last: string | null; last_at: Date }>(`
    SELECT ${COLS}, last_at, (SELECT m.body FROM chat_messages m WHERE m.session_id=s.id ORDER BY m.id DESC LIMIT 1) AS last
    FROM chat_sessions s WHERE EXISTS (SELECT 1 FROM chat_messages m WHERE m.session_id=s.id AND m.role='customer')
    ORDER BY needs_staff DESC, last_at DESC LIMIT 60`);
  return rows.map((r) => {
    const s = toSession(r);
    return { id: s.id, channel: s.channel, who: [s.name, s.externalId ? `+${s.externalId}` : null].filter(Boolean).join(" · ") || "Cliente web",
      status: s.status, needsStaff: s.needsStaff, orders: s.orders.length, last: (r.last ?? "").slice(0, 120), at: new Date(r.last_at).toISOString() };
  });
}

/** Bot answers in the last 24 hours (for the daily limit), and this month's answers and AI cost in US dollars. */
export async function botUsage() {
  const [r] = await q<{ day: number; month: number; cost: number | null }>(`
    SELECT COALESCE(SUM(created_at >= NOW() - INTERVAL 1 DAY), 0) AS day, COALESCE(SUM(created_at >= DATE_FORMAT(NOW(), '%Y-%m-01')), 0) AS month,
      SUM(IF(created_at >= DATE_FORMAT(NOW(), '%Y-%m-01'), cost, 0)) AS cost
    FROM chat_messages WHERE role='bot' AND created_at >= NOW() - INTERVAL 32 DAY`);
  return { day: Number(r?.day ?? 0), month: Number(r?.month ?? 0), usd: Number(r?.cost ?? 0) / 1e6 };
}
