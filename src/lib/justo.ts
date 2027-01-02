import "server-only";
import { randomUUID } from "node:crypto";
import { BRAND } from "@/lib/brand";
import { db, getMenuRoles, getSetting, getStoreId, q } from "@/lib/pos";
import { ensureColumnsOnce } from "@/lib/migrate";
import { handOver } from "@/lib/hand-over";
import { callSister, sisterReady } from "@/lib/sister";
import { getShopHours } from "@/lib/hours";
import { assumedUse, costOf, justoInterval, quotaWeek } from "@/lib/justo-pace";

/**
 * Justo bridge: until Uber Eats, Rappi and PedidosYa give us production credentials, their orders keep arriving in the
 * restaurant's Justo account and this app copies them from Justo's API (https://docs.getjusto.com).
 *
 * - Reading: syncJusto() asks Justo for its recent cuentas, creates the new app orders here and follows their state.
 *   It runs while a staff screen is open (/api/events, Delivery and Cocina call syncJustoSoon), as often as justo-pace.ts allows.
 * - Accept and reject are sent to Justo at once: the order only changes here if Justo said yes.
 * - "Listo" (and, if switched on, closing the cuenta) can come from several screens, so pushJusto() compares what we have
 *   with what Justo was told (tabs.justo_sent) and sends the difference, again later if it fails.
 * - Both restaurants share one Justo account: each app only takes the channels with its own name. The account also has one
 *   weekly quota, so whichever app reads Justo passes the other restaurant's orders to its app, which then skips its turn.
 * - The order keeps the delivery app's own id (integrationOrderId), so it is never duplicated when the official
 *   integration is connected later.
 */
const API = "https://api.service.getjusto.com/v3";
/** The "Mirchi" store of the restaurant's Justo account (both restaurants' channels are in it). */
export const JUSTO_DEFAULT_STORE = "bhzLffz9Fa2GS9Jr5";
const MIN = 60_000;

export type JustoConfig = { on: boolean; userKey: string; appToken: string; storeId: string; closeInJusto: boolean; since: number; skip: string[] };

export async function getJustoConfig(): Promise<JustoConfig> {
  const [on, userKey, appToken, storeId, close, since, skip] = await Promise.all(
    ["justo_on", "justo_user_key", "justo_app_token", "justo_store_id", "justo_close", "justo_since", "justo_skip"].map(getSetting));
  // justo_skip: delivery apps whose new orders are NOT copied from Justo (they arrive through the official integration)
  return { on: on === "1", userKey: userKey ?? "", appToken: appToken ?? "", storeId: storeId || JUSTO_DEFAULT_STORE, closeInJusto: close === "1", since: Number(since) || 0,
    skip: (skip ?? "").split(",").filter(Boolean) };
}

async function save(k: string, v: string | null) {
  if (v == null) await db().query("DELETE FROM settings WHERE k=?", [k]);
  else await db().query("INSERT INTO settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v=VALUES(v)", [k, v]);
}
export const saveJustoSetting = save;

/** Justo answered with an error. `final`: trying again will not help (as opposed to a network problem or its rate limit). */
export class JustoError extends Error {
  constructor(message: string, readonly final: boolean, /** The week's quota is used up: nothing works until it is renewed. */ readonly noQuota = false) { super(message); }
}

async function justoFetch<T>(token: string, path: string, body?: object): Promise<T> {
  const began = Date.now();
  let res: Response;
  try {
    res = await fetch((process.env.JUSTO_API_BASE || API) + path, { // JUSTO_API_BASE: only for tests against a simulated Justo
      method: body ? "POST" : "GET", body: body ? JSON.stringify(body) : undefined, cache: "no-store", signal: AbortSignal.timeout(15_000),
      headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    });
  } catch (e) {
    throw new JustoError((e as Error).name === "TimeoutError" ? "Justo no respondió a tiempo." : "No hay conexión con Justo.", false);
  }
  void spend(token, costOf(Date.now() - began));
  const data = await res.json().catch(() => null) as { success?: boolean; data?: T; error?: { code?: string; message?: string } | string } | null;
  if (res.ok && data && data.success !== false) return data.data as T;
  const err = data?.error;
  const code = typeof err === "object" ? err?.code : undefined;
  const detail = (typeof err === "object" ? err?.message : err) || `error ${res.status}`;
  if (res.status === 401) throw new JustoError("Justo no aceptó la clave. Revisa que esté completa y activa.", true);
  if (`${code} ${detail}`.match(/mcpWeeklyUsage|semanal MCP/i)) throw new JustoError("Se acabó la cuota semanal de Justo. Se renueva el domingo a las 00:00.", false, true);
  if (code === "userRequired") throw new JustoError("Justo pide la clave personal para esta acción (Delivery → Justo).", true);
  throw new JustoError(`Justo respondió: ${detail}`.slice(0, 300), res.status >= 400 && res.status < 500 && res.status !== 429);
}

/**
 * Justo's point of sale tools (pausing the delivery apps) are not in its API, only in its MCP server, which takes the same
 * personal key. One call = one JSON-RPC message.
 */
async function justoTool<T>(cfg: JustoConfig, name: string, args: object): Promise<T> {
  if (!cfg.userKey) throw new JustoError("Falta la clave personal de Justo (Delivery → Justo).", true);
  const free = name === "authorization_info";
  if (!free) await spend(cfg.userKey, 3.5); // these cost up to 0.35 s
  const url = process.env.JUSTO_MCP_URL || API.replace(/\/v3$/, "/mcp"); // JUSTO_MCP_URL: only for tests against a simulated Justo
  const headers: Record<string, string> = { Authorization: `Bearer ${cfg.userKey}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" };
  const send = async (message: object) => {
    let res: Response, text: string;
    try {
      res = await fetch(url, { method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", ...message }), cache: "no-store", signal: AbortSignal.timeout(20_000) });
      text = await res.text();
    } catch (e) { throw new JustoError((e as Error).name === "TimeoutError" ? "Justo no respondió a tiempo." : "No hay conexión con Justo.", false); }
    if (res.status === 401 || res.status === 403) throw new JustoError("Justo no aceptó la clave. Revisa que esté completa y activa.", true);
    if (!res.ok) throw new JustoError(`Justo respondió: error ${res.status}`, res.status < 500 && res.status !== 429);
    const session = res.headers.get("mcp-session-id");
    if (session) headers["Mcp-Session-Id"] = session;
    // The answer comes as JSON, or as an event stream whose last message with an id is the answer
    const parts = /event-stream/.test(res.headers.get("content-type") ?? "")
      ? text.split(/\r?\n\r?\n/).map((b) => b.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).join("\n")).filter(Boolean)
      : text.trim() ? [text] : [];
    const all = parts.map((p) => JSON.parse(p) as { id?: number; result?: unknown; error?: { message?: string } });
    return all.reverse().find((m) => m.id != null) ?? null;
  };
  const version = "2025-06-18";
  const hello = await send({ id: 1, method: "initialize", params: { protocolVersion: version, capabilities: {}, clientInfo: { name: "pos", version: "1.0" } } });
  if (hello?.error) throw new JustoError(`Justo respondió: ${hello.error.message}`, true);
  headers["MCP-Protocol-Version"] = (hello?.result as { protocolVersion?: string } | undefined)?.protocolVersion ?? version;
  await send({ method: "notifications/initialized" });
  const answer = await send({ id: 2, method: "tools/call", params: { name, arguments: args } });
  if (!answer || answer.error) throw new JustoError(`Justo respondió: ${answer?.error?.message ?? "nada"}`.slice(0, 300), true);
  const r = answer.result as { isError?: boolean; structuredContent?: T; content?: { type: string; text?: string }[] };
  const text = r.content?.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new JustoError(`Justo respondió: ${text}`.slice(0, 300), true);
  return r.structuredContent ?? JSON.parse(text) as T;
}

export type JustoSalesChannel = { name: string; state: "open" | "suspended" | "closed" | string; canPause?: boolean; pauseOptions?: string[] };

/** The delivery apps of this restaurant in Justo and whether each one is open. */
export async function justoSalesChannels(cfg: JustoConfig): Promise<JustoSalesChannel[]> {
  const r = await justoTool<{ result?: { channels?: JustoSalesChannel[]; error?: string } }>(cfg, "query_pos", { storeId: cfg.storeId, tool: "salesChannels", input: {} });
  if (r.result?.error || !r.result?.channels) throw new JustoError(r.result?.error ?? "Justo no dio los canales de venta.", false);
  return r.result.channels.filter((c) => justoChannel({ channelName: c.name }) && justoBrand(c.name) === BRAND.key);
}

/** Pauses (for so many minutes) or opens one delivery app through Justo. */
export async function setJustoChannel(cfg: JustoConfig, name: string, pauseMinutes: number | null) {
  const input = { operation: pauseMinutes ? "pause" : "open", channels: [name], ...(pauseMinutes ? { minutes: pauseMinutes } : {}) };
  const p = await justoTool<{ result?: { actionId?: string; error?: string } }>(cfg, "propose_pos_action", { storeId: cfg.storeId, tool: "proposeChannelAction", input });
  if (!p.result?.actionId) throw new JustoError(p.result?.error ?? "Justo no aceptó el cambio.", true);
  const done = await justoTool<{ error?: string; status?: string; result?: { error?: string } | null }>(cfg, "confirm_pos_action", { storeId: cfg.storeId, actionId: p.result.actionId });
  const error = done.error ?? done.result?.error;
  if (error || done.status === "failed" || done.status === "error") throw new JustoError(error ?? "Justo no pudo hacer el cambio.", true);
}

// ───────── Weekly quota of the personal key ─────────
const usedKey = () => `justo_used_${quotaWeek().n}`;
const sisterKey = () => `justo_sister_used_${quotaWeek().n}`;
const KEEP = "CAST(v AS DECIMAL(12,1))";

/** Counts what this app spends of the week's quota, in tenths of a second (the personal key is the only one that has it). */
async function spend(token: string, tenths: number) {
  if (!token.startsWith("jpk_")) return;
  try { await db().query(`INSERT INTO settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v=${KEEP}+?`, [usedKey(), String(assumedUse() + tenths), tenths]); }
  catch (e) { console.warn("[justo] cuota:", (e as Error).message); }
}
/** The other app spends from the same quota: each tells the other its count when they share a reading. */
async function saveSisterUsed(n: number | undefined) {
  if (Number.isFinite(n)) await save(sisterKey(), String(n));
}
/** What Justo itself says was used, and how our two counts were at that moment. `ratio`: real use for each tenth we counted. */
type Real = { week: number; at: number; /** All in tenths of a second. The limit grows with a bigger plan */ limit: number; used: number; own: number; sister: number; ratio: number };
const REAL_EVERY = 20 * MIN;
async function counts() {
  const [own, sister, real] = await Promise.all([getSetting(usedKey()), getSetting(sisterKey()), getSetting("justo_real")]);
  const last = quotaWeek().n - 1;
  if (own == null) await db().query("DELETE FROM settings WHERE k IN (?, ?)", [`justo_used_${last}`, `justo_sister_used_${last}`]);
  let r: Real | null = null;
  try { r = real ? JSON.parse(real) as Real : null; } catch { /* asked again */ }
  return { own: own == null ? assumedUse() : Number(own), sister: Number(sister) || 0, real: r };
}
/** Used this week by everything that has the restaurant's quota, in tenths of a second. */
async function quotaUsed() {
  const { own, sister, real } = await counts();
  const ratio = real?.ratio ?? 1, limit = real?.limit ?? 10_000;
  if (real?.week !== quotaWeek().n) return { used: own + sister, limit, ratio, known: false };
  return { used: real.used + (Math.max(0, own - real.own) + Math.max(0, sister - real.sister)) * ratio, limit, ratio, known: true };
}
/** Asks Justo for the real figure, which costs nothing, also when the quota is used up. */
async function checkQuota(cfg: JustoConfig) {
  if (!cfg.userKey || cfg.appToken) return;
  const before = await counts(), week = quotaWeek().n;
  if (before.real && before.real.week === week && Date.now() - before.real.at < REAL_EVERY) return;
  try {
    const info = await justoTool<{ weeklyUsage?: { usedSeconds?: number; limitSeconds?: number } }>(cfg, "authorization_info", {});
    const seconds = info.weeklyUsage?.usedSeconds;
    if (!Number.isFinite(seconds)) throw new Error("sin dato de uso");
    const { own, sister, real } = await counts(), used = seconds! * 10;
    let ratio = real?.ratio ?? 1;
    const counted = real?.week === week ? own - real.own + sister - real.sister : 0;
    // Our clock includes the trip to Justo; something else using the quota for a while must not slow us down for ever
    if (counted > 30) ratio = Math.min(1.5, Math.max(0.3, (used - real!.used) / counted));
    await save("justo_real", JSON.stringify({ week, at: Date.now(), limit: (info.weeklyUsage?.limitSeconds || 1000) * 10, used, own, sister, ratio } satisfies Real));
  } catch (e) {
    console.warn("[justo] uso real:", (e as Error).message);
    // Not again at once: keep our own count until the next turn
    const { used, limit, ratio } = await quotaUsed();
    await save("justo_real", JSON.stringify({ week, at: Date.now(), limit, used, own: before.own, sister: before.sister, ratio } satisfies Real));
  }
}

/** Reading prefers the app token (no weekly quota). Actions need a key that belongs to a person. */
const readKey = (c: JustoConfig) => c.appToken || c.userKey;
const actionKey = (c: JustoConfig) => c.userKey || c.appToken;
const tabPath = (c: JustoConfig, id = "") => `/tabs/${encodeURIComponent(c.storeId)}/tabs${id ? `/${encodeURIComponent(id)}` : ""}`;

// ───────── What Justo sends ─────────
type JustoMod = { modifierName?: string; modifierGroupName?: string; modifierQuantity?: number; unitPrice?: number };
type JustoItem = { amount?: number; unitPrice?: number; priceWithModifiers?: number; productName?: string; comment?: string | null; modifiers?: JustoMod[] | null };
export type JustoTab = {
  _id: string; code?: string; description?: string; comments?: string | null; createdAt: string;
  closedAt?: string | null; deletedAt?: string | null; cancelledAt?: string | null; readyToPickupAt?: string | null; integrationIsPending?: boolean;
  source?: string | null; channelName?: string | null; integrationOrderId?: string | null; deliveryType?: string | null;
  totalPrice?: number; clientData?: { name?: string; phone?: string; addressLine1?: string; addressLine2?: string; addressExtra?: string } | null;
  items?: JustoItem[] | null;
};

/** Which delivery app an order came from. null: tables, the counter and Justo's own online store, which are not copied. */
export function justoChannel(t: Pick<JustoTab, "source" | "channelName">): "ubereats" | "rappi" | "pedidosya" | null {
  const s = `${t.source ?? ""} ${t.channelName ?? ""}`;
  return /uber/i.test(s) ? "ubereats" : /rappi/i.test(s) ? "rappi" : /pedidos\s*ya|peya/i.test(s) ? "pedidosya" : null;
}
/** Channels are named "UberEats Casa Aji", "Rappi Mirchi"... One without a restaurant name goes to Mirchi, the owner of the account. */
export const justoBrand = (channelName: string | null | undefined) => (/casa\s*aj[ií]/i.test(channelName ?? "") ? "casaji" : "mirchi");

type State = "pending" | "accepted" | "ready" | "picked_up" | "cancelled";
const RANK: Record<string, number> = { pending: 0, accepted: 1, ready: 2, picked_up: 3 };
export function justoState(t: JustoTab): State {
  if (t.cancelledAt || t.deletedAt) return "cancelled";
  if (t.closedAt) return "picked_up";
  if (t.integrationIsPending) return "pending";
  return t.readyToPickupAt ? "ready" : "accepted";
}

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// ───────── Justo → here ─────────
async function createOrder(t: JustoTab, channel: string, state: State) {
  const storeId = await getStoreId();
  if (!storeId) throw new Error("No hay local configurado.");
  const { delivery } = await getMenuRoles();
  const products = new Map((await q<{ id: string; name: string }>("SELECT id, name FROM products WHERE active=1")).map((p) => [norm(p.name), p]));
  const lines = (t.items ?? []).map((i) => {
    const qty = Math.max(1, Math.round(i.amount ?? 1));
    const mods = (i.modifiers ?? []).map((m) => ({ name: m.modifierName ?? "Opción", group: m.modifierGroupName ?? null, qty: Math.max(1, m.modifierQuantity ?? 1), unit: Math.round(m.unitPrice ?? 0) }));
    // Price of one dish without its choices. The line total (with choices) decides when the two don't agree.
    const extra = mods.reduce((s, m) => s + m.qty * m.unit, 0);
    const unit = i.priceWithModifiers != null ? Math.round(i.priceWithModifiers / qty) - extra : Math.round(i.unitPrice ?? 0);
    const match = products.get(norm(i.productName ?? ""));
    return { productId: match?.id ?? null, name: match?.name ?? i.productName ?? "Producto", qty, unit, comment: i.comment?.trim() || null, mods };
  });
  const sum = lines.reduce((s, l) => s + l.qty * (l.unit + l.mods.reduce((a, m) => a + m.qty * m.unit, 0)), 0);
  const discount = t.totalPrice != null ? sum - Math.round(t.totalPrice) : 0;
  const c = t.clientData ?? {};
  const code = (t.description?.match(/#\s*(\S+)\s*$/)?.[1] ?? t.code ?? t._id.slice(-5)).toUpperCase().slice(0, 20);
  const pickup = t.deliveryType != null && t.deliveryType !== "delivery";
  const address = [c.addressLine1, c.addressLine2, c.addressExtra].filter(Boolean).join(", ") || null;
  const id = randomUUID();
  // Everything or nothing: an order must never reach the kitchen with half of its dishes
  const conn = await db().getConnection();
  try {
    await conn.beginTransaction();
    await conn.query(`INSERT INTO tabs (id, store_id, code, type, origin, service, channel, channel_order_id, channel_state, customer_name, customer_phone,
        delivery_address, menu_id, notes, channel_total, channel_data, justo_tab_id, new_alert, opened_at, state_changed_at)
      VALUES (?,?,?,'virtual','channel',?,?,?,?,?,?,?,?,?,?,?,?,?,FROM_UNIXTIME(?),NOW())`,
      [id, storeId, code, pickup ? "paraLlevar" : "delivery", channel, t.integrationOrderId || t._id, state === "pending" ? "pending" : "accepted",
        c.name ?? null, c.phone?.slice(0, 50) ?? null, address?.slice(0, 500) ?? null, delivery, t.comments?.trim() || null, t.totalPrice ?? null, JSON.stringify(t), t._id, state === "accepted" ? 1 : 0,
        Math.floor(new Date(t.createdAt).getTime() / 1000)]);
    for (const l of lines) {
      const itemId = randomUUID();
      await conn.query(`INSERT INTO tab_items (id, tab_id, product_id, name, unit_price, quantity, comment, sent_to_kitchen_at) VALUES (?,?,?,?,?,?,?,${state === "pending" ? "NULL" : "NOW()"})`,
        [itemId, id, l.productId, l.name, l.unit, l.qty, l.comment]);
      for (const [n, m] of l.mods.entries())
        await conn.query("INSERT INTO tab_item_modifiers (id, tab_item_id, option_id, name, unit_price, quantity, group_name, group_sort) VALUES (?,?,NULL,?,?,?,?,?)",
          [randomUUID(), itemId, m.name, m.unit, m.qty, m.group, n]);
    }
    if (discount > 0) await conn.query("INSERT INTO tab_discounts (id, tab_id, name, amount) VALUES (?,?,?,?)", [randomUUID(), id, "Descuento de la app", discount]);
    await conn.commit();
  } catch (e) {
    await conn.rollback();
    if ((e as { code?: string }).code === "ER_DUP_ENTRY") return; // the official integration, or another process, saved it first
    throw e;
  } finally { conn.release(); }
}

type Local = { id: string; channel_state: string; justo_tab_id: string | null; justo_sent: string | null };

/** Moves our copy forward to the state the order has in Justo. It never goes back. */
async function follow(local: Local, remote: State) {
  if (["cancelled", "rejected"].includes(local.channel_state)) return;
  if (remote === "cancelled") {
    await db().query(`UPDATE tabs SET channel_state='cancelled', status=IF(status='open','voided',status), void_reason='Cancelado en Justo o en la app de delivery',
      state_changed_at=NOW() WHERE id=?`, [local.id]);
    return;
  }
  if (remote === "ready" && !local.justo_sent) await db().query("UPDATE tabs SET justo_sent='ready', justo_error=NULL WHERE id=?", [local.id]);
  if (remote === "picked_up" && local.justo_sent !== "closed") await db().query("UPDATE tabs SET justo_sent='closed', justo_error=NULL WHERE id=?", [local.id]);
  if (RANK[remote] <= (RANK[local.channel_state] ?? 9)) return;
  await db().query("UPDATE tab_items SET sent_to_kitchen_at=NOW() WHERE tab_id=? AND sent_to_kitchen_at IS NULL AND voided_at IS NULL", [local.id]);
  if (remote === "picked_up") { await handOver(local.id); return; }
  if (remote === "ready") await db().query("UPDATE tab_items SET kitchen_status='ready' WHERE tab_id=? AND kitchen_status IN ('new','preparing') AND voided_at IS NULL", [local.id]);
  await db().query("UPDATE tabs SET channel_state=?, state_changed_at=NOW() WHERE id=? AND channel_state IN ('pending','accepted')", [remote, local.id]);
}

const LOCAL = "SELECT id, channel_state, justo_tab_id, justo_sent FROM tabs";

async function applyTab(t: JustoTab, since: number, skip: string[] = []) {
  const channel = justoChannel(t);
  if (!channel || justoBrand(t.channelName) !== BRAND.key) return false;
  const find = () => q<Local>(`${LOCAL} WHERE channel=? AND channel_order_id=?`, [channel, t.integrationOrderId || t._id]);
  const remote = justoState(t);
  let [local] = await find();
  const isNew = !local;
  if (!local) {
    // Orders from before the connection were handled in Justo; a cancelled one has nothing to cook
    if (new Date(t.createdAt).getTime() < since || remote === "cancelled") return false;
    if (skip.includes(channel)) return false; // this delivery app now comes through its own integration
    await createOrder(t, channel, remote);
    [local] = await find();
  }
  if (!local?.justo_tab_id) return false; // came through the official integration
  await follow(local, remote);
  return isNew;
}

/** At least the last 3 hours (states change), or everything since the last good reading if that was longer ago (max. 1 day). */
async function readFrom(c: JustoConfig) {
  const lastOk = Number(await getSetting("justo_last_ok")) || 0;
  return Math.max(c.since, Date.now() - 24 * 60 * MIN, Math.min(Date.now() - 180 * MIN, lastOk ? lastOk - 10 * MIN : Infinity));
}

async function readJusto(c: JustoConfig): Promise<number> {
  const from = await readFrom(c), at = Date.now();
  const tabs: JustoTab[] = [], began = Date.now();
  for (let page = 1; page <= 5; page++) {
    const qs = new URLSearchParams({ fromDate: new Date(from).toISOString(), limit: "100", page: String(page), sortBy: "createdAt", sortType: "desc" });
    const r = await justoFetch<{ items?: JustoTab[]; hasNextPage?: boolean }>(readKey(c), `${tabPath(c)}?${qs}`);
    tabs.push(...(r.items ?? []));
    if (!r.hasNextPage) break;
  }
  // What one reading costs, smoothed
  const old = Number(await getSetting("justo_cost")) || costOf(Date.now() - began);
  await save("justo_cost", (old * 0.9 + costOf(Date.now() - began) * 0.1).toFixed(2));
  if (sisterReady()) {
    const theirs = tabs.filter((t) => justoChannel(t) && justoBrand(t.channelName) !== BRAND.key);
    // If it does not answer it simply reads Justo itself
    void getSetting(usedKey())
      .then((used) => callSister<{ used?: number }>({ op: "justo", at, readFrom: from, storeId: c.storeId, tabs: theirs, used: Number(used) || 0 }))
      .then((a) => saveSisterUsed(a.used)).catch((e) => {
        console.warn("[justo] otra app:", (e as Error).message);
        // It may now be reading on its own, unseen: count one of its calls for each of ours
        return db().query(`INSERT INTO settings (k, v) VALUES (?, '1') ON DUPLICATE KEY UPDATE v=${KEEP}+1`, [sisterKey()]).catch(() => null);
      });
  }
  return applyTabs(c, tabs);
}

/** The other app read Justo and sends the orders of this restaurant. */
export async function justoFromSister(m: { at: number; readFrom: number; storeId: string; tabs: JustoTab[]; used?: number }) {
  const c = await getJustoConfig();
  await saveSisterUsed(m.used);
  if (!c.on || !readKey(c) || m.storeId !== c.storeId) return { ok: false };
  await ensureColumnsOnce(db());
  const enough = m.readFrom <= (await readFrom(c)); // it may have looked less far back than this app needs
  await applyTabs(c, m.tabs);
  if (enough) {
    for (const k of ["justo_last_try", "justo_last_ok"]) await save(k, String(Math.min(m.at, Date.now())));
    await save("justo_last_error", null);
  }
  return { ok: enough, used: Number(await getSetting(usedKey())) || 0 };
}

/** When each old open order was last asked for on its own: every one costs a call. */
const askedAlone = new Map<string, number>();
/** The older it is, the less often: one left open all day is asked about 8 times, not every 10 minutes. */
const askAgainAfter = (opened: Date) => Math.max(20 * MIN, (Date.now() - new Date(opened).getTime()) / 3);

async function applyTabs(c: JustoConfig, tabs: JustoTab[]): Promise<number> {
  const seen = new Set<string>();
  let added = 0;
  const failed: string[] = [];
  const apply = async (t: JustoTab) => {
    seen.add(t._id);
    // One order that cannot be saved must not hold back the others
    try { if (await applyTab(t, c.since, c.skip)) added++; } catch (e) { console.error("[justo]", t._id, e); failed.push(`${t.description ?? t._id}: ${(e as Error).message}`); }
  };
  for (const t of tabs) await apply(t);
  // Orders still open here that the list did not bring (older, or cancelled and no longer listed): asked one by one
  const open = await q<Local & { opened_at: Date }>(`SELECT id, channel_state, justo_tab_id, justo_sent, opened_at FROM tabs WHERE justo_tab_id IS NOT NULL AND channel_state IN ('pending','accepted','ready') AND opened_at >= NOW() - INTERVAL 1 DAY ORDER BY opened_at DESC`);
  const due = open.filter((x) => !seen.has(x.justo_tab_id!) && Date.now() - (askedAlone.get(x.id) ?? 0) > askAgainAfter(x.opened_at)).slice(0, 5);
  for (const o of due) {
    askedAlone.set(o.id, Date.now());
    await apply(await justoFetch<JustoTab>(readKey(c), tabPath(c, o.justo_tab_id!)));
  }
  if (failed.length) throw new Error(`No se pudo guardar un pedido de Justo (${failed[0]}). Revísalo en Justo.`);
  return added;
}

// ───────── Here → Justo ─────────
async function justoTab(tabId: string) {
  const [t] = await q<{ justo_tab_id: string | null }>("SELECT justo_tab_id FROM tabs WHERE id=?", [tabId]);
  if (!t?.justo_tab_id) throw new Error("Este pedido no viene de Justo.");
  const cfg = await getJustoConfig();
  if (!actionKey(cfg)) throw new Error("Justo está desconectado: hazlo directamente en Justo.");
  return { cfg, path: tabPath(cfg, t.justo_tab_id) };
}

export async function acceptInJusto(tabId: string) {
  const { cfg, path } = await justoTab(tabId);
  await justoFetch(actionKey(cfg), `${path}/accept`, {});
}

/** Each delivery app only takes its own list of reasons. */
export async function justoRejectReasons(tabId: string) {
  const { cfg, path } = await justoTab(tabId);
  return (await justoFetch<{ label: string; value: string }[]>(actionKey(cfg), `${path}/rejection-reasons`)) ?? [];
}

export async function rejectInJusto(tabId: string, reason: string) {
  const { cfg, path } = await justoTab(tabId);
  await justoFetch(actionKey(cfg), `${path}/reject`, { reason });
}

const retry = new Map<string, { at: number; n: number }>();
let pushing = false;

/** Tells Justo about orders that are ready (or handed over) here and not there yet. */
export async function pushJusto() {
  if (pushing) return;
  pushing = true;
  try {
    const cfg = await getJustoConfig();
    if (!cfg.on || !actionKey(cfg)) return;
    const due = await q<Local>(`${LOCAL} WHERE justo_tab_id IS NOT NULL AND justo_error IS NULL AND opened_at >= NOW() - INTERVAL 1 DAY AND (
      (channel_state IN ('ready','picked_up') AND justo_sent IS NULL)${cfg.closeInJusto ? " OR (channel_state='picked_up' AND justo_sent='ready')" : ""})`);
    for (const t of due) {
      const wait = retry.get(t.id);
      if (wait && wait.at > Date.now()) continue;
      const path = tabPath(cfg, t.justo_tab_id!);
      try {
        if (!t.justo_sent) {
          await justoFetch(actionKey(cfg), `${path}/ready-to-pickup`, {});
          await db().query("UPDATE tabs SET justo_sent='ready' WHERE id=? AND justo_sent IS NULL", [t.id]);
        }
        if (t.channel_state === "picked_up" && cfg.closeInJusto) {
          await justoFetch(actionKey(cfg), `${path}/close`, {});
          await db().query("UPDATE tabs SET justo_sent='closed' WHERE id=?", [t.id]);
        }
        retry.delete(t.id);
      } catch (e) {
        if ((e as JustoError).noQuota) { retry.set(t.id, { at: Date.now() + 10 * MIN, n: wait?.n ?? 0 }); continue; } // told when the quota is renewed
        const n = (wait?.n ?? 0) + 1;
        retry.set(t.id, { at: Date.now() + n * 20_000, n });
        console.error("[justo push]", t.id, (e as Error).message);
        // Shown on the order, so someone does it in Justo
        if ((e as JustoError).final || n >= 5) { await db().query("UPDATE tabs SET justo_error=? WHERE id=?", [(e as Error).message.slice(0, 300), t.id]); retry.delete(t.id); }
      }
    }
  } finally { pushing = false; }
}

// ───────── When it runs ─────────
/** How long to wait between two readings right now (src/lib/justo-pace.ts). */
async function currentInterval(c: JustoConfig) {
  if (c.appToken) return justoInterval({ appToken: true, used: 0, hours: null });
  const [{ used, limit, ratio }, cost, hours] = await Promise.all([quotaUsed(), getSetting("justo_cost"), getShopHours()]);
  // Both apps are due at the same moment: this one waits a little longer, so only one of them reads
  return justoInterval({ appToken: false, used, limit, cost: Math.max(1, (Number(cost) || 1) * ratio), hours }) + (sisterReady() && BRAND.key === "casaji" ? 8_000 : 0);
}

/** Reads Justo if it is time to. Several screens and server processes ask: only one of them gets to do it. */
export async function syncJusto(force = false): Promise<number | null> {
  const cfg = await getJustoConfig();
  if (!cfg.on || !readKey(cfg)) return null;
  await ensureColumnsOnce(db());
  await db().query("INSERT IGNORE INTO settings (k, v) VALUES ('justo_last_try', '0')");
  const wait = force ? 0 : await currentInterval(cfg);
  const now = Date.now();
  const [claim] = await db().query("UPDATE settings SET v=? WHERE k='justo_last_try' AND CAST(v AS UNSIGNED) <= ?",
    [String(now), now - wait]) as unknown as [{ affectedRows: number }];
  if (!claim.affectedRows) return null;
  await checkQuota(cfg);
  try {
    const n = await readJusto(cfg);
    await save("justo_last_ok", String(now));
    await save("justo_last_error", null);
    return n;
  } catch (e) {
    await save("justo_last_error", JSON.stringify({ at: now, message: (e as Error).message }));
    throw e;
  }
}

let lastCheck = 0;
/**
 * Called by the staff screens every few seconds; does its work in the background.
 * The promise ends when this reading has saved its orders (or at once if it was not time to read) and never fails.
 */
export function syncJustoSoon(): Promise<void> {
  if (Date.now() - lastCheck < 4000) return Promise.resolve();
  lastCheck = Date.now();
  const read = syncJusto().then(() => {}, (e) => { console.error("[justo]", (e as Error).message); });
  void read.then(() => pushJusto()).catch(() => null);
  return read;
}

/** For the Delivery board: is it on, and has it stopped working? */
export async function justoStatus() {
  const [cfg, ok, error, quota] = await Promise.all([getJustoConfig(), getSetting("justo_last_ok"), getSetting("justo_last_error"), quotaUsed()]);
  const err = error ? JSON.parse(error) as { at: number; message: string } : null;
  return { on: cfg.on, lastOk: Number(ok) || null, error: err, /** Part of the week's quota already used, 0 to 100 */ used: cfg.appToken || !cfg.userKey || !quota.known ? null : Math.min(100, Math.round(quota.used / quota.limit * 100)) };
}

/** Checks the keys and reports which channels Justo has had orders from in the last week, and which app takes each. */
export async function testJusto() {
  const c = await getJustoConfig();
  if (!readKey(c)) throw new Error("Primero guarda la clave de Justo.");
  const qs = new URLSearchParams({ fromDate: new Date(Date.now() - 7 * 24 * 60 * MIN).toISOString(), limit: "100", sortBy: "createdAt", sortType: "desc" });
  const names = new Set<string>();
  for (const key of new Set([readKey(c), actionKey(c)])) {
    const r = await justoFetch<{ items?: JustoTab[] }>(key, `${tabPath(c)}?${qs}`);
    for (const t of r.items ?? []) if (justoChannel(t)) names.add(t.channelName || channelLabel(t));
  }
  return [...names].map((name) => ({ name, here: justoBrand(name) === BRAND.key }));
}
const channelLabel = (t: JustoTab) => t.source ?? "App de delivery";
