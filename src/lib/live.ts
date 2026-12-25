import "server-only";
import { createHash } from "node:crypto";
import { q } from "./pos";
import { chatsWaiting } from "./chat-store";
import { sendReservaReminders, webReservasToday } from "./reservas";
import { sisterEvents, syncSisterSoon } from "./sister";
import { syncJustoSoon } from "./justo";
import { syncWaitingPayments } from "./payments";
import { syncCouriers } from "./uber-direct";
import { getSoundSettings } from "./sound-settings";

/*
 * New orders are pushed to the screens. Each staff screen keeps one request open (/api/live) and the server answers it
 * the moment something changes, or after HOLD_MS with nothing new. It is not a stream (SSE, WebSocket) on purpose: the
 * hosting's web server may keep back the pieces of a stream, but always delivers a finished answer.
 * One look at the database every LOOK_MS serves all the screens together. Looking there, and not only at what this
 * process did, also catches the orders written by the websites, which are separate apps on the same database.
 */
export const HOLD_MS = 40_000;
const LOOK_MS = 1_500;
const JOBS_MS = 5_000;
/** The hosting limits how many requests an account may have open. Over this, a screen is answered at once and asks later. */
const MAX_WAITING = 25;

const CHANGES = [
  `SELECT COUNT(*) n, SUM(CRC32(CONCAT_WS('|', id, status, channel_state, pay_status, customer_name, customer_phone, delivery_address, type, service, guests, notes, courier_status, courier_info, courier_error, boleta_folio, boleta_error, sister_error, justo_error, club_points, closed_at, state_changed_at))) c
     FROM tabs WHERE status='open' OR opened_at >= NOW() - INTERVAL 1 DAY`,
  `SELECT COUNT(*) n, SUM(CRC32(CONCAT_WS('|', i.id, i.quantity, i.unit_price, i.comment, i.kitchen_status, i.sent_to_kitchen_at, i.voided_at))) c
     FROM tab_items i JOIN tabs t ON t.id=i.tab_id WHERE t.status='open' OR t.opened_at >= NOW() - INTERVAL 1 DAY`,
  "SELECT COUNT(*) n, SUM(CRC32(CONCAT_WS('|', x.tab_id, x.table_id))) c FROM tab_tables x JOIN tabs t ON t.id=x.tab_id WHERE t.status='open'",
  "SELECT COUNT(*) n, SUM(CRC32(CONCAT_WS('|', p.id, p.amount, p.tip_amount, p.voided_at))) c FROM tab_payments p JOIN tabs t ON t.id=p.tab_id WHERE t.status='open'",
  "SELECT COUNT(*) n, SUM(CRC32(CONCAT_WS('|', d.id, d.amount, d.voided_at))) c FROM tab_discounts d JOIN tabs t ON t.id=d.tab_id WHERE t.status='open'",
  `SELECT COUNT(*) n, SUM(CRC32(CONCAT_WS('|', i.id, i.quantity, i.comment, i.kitchen_status, i.voided, t.status, t.label))) c
     FROM sister_items i JOIN sister_tabs t ON t.id=i.tab_id WHERE i.sent_at >= NOW() - INTERVAL 1 DAY`,
  "SELECT COUNT(*) n, SUM(CRC32(CONCAT_WS('|', id, day, minute, party, status, seen_at, name, table_ids))) c FROM reservations WHERE day >= CURDATE() - INTERVAL 1 DAY",
  "SELECT COUNT(*) n, SUM(CRC32(CONCAT_WS('|', id, status, needs_staff, last_at))) c FROM chat_sessions WHERE last_at >= NOW() - INTERVAL 1 DAY",
  "SELECT COUNT(*) n, SUM(CRC32(v)) c FROM settings WHERE k IN ('sound_map','sound_custom')",
];

/** The same text while nothing changed, also after a restart or in another process. */
async function look() {
  const rows = await Promise.all(CHANGES.map((sql) => q<{ n: number; c: string | null }>(sql)));
  return createHash("sha1").update(rows.map(([r]) => `${r.n}:${r.c}`).join(" ")).digest("base64url").slice(0, 16);
}

/** Recent cuentas and what waits for an answer: what the sounds need to know what changed. */
export async function snapshot() {
  const [tabs, cfg, chats, shared, reservas] = await Promise.all([
    q<{ id: string; s: string; c: string | null; ch: string | null; sent: number; ready: number }>(`
      SELECT t.id, t.status AS s, t.channel_state AS c, t.channel AS ch,
        COALESCE(SUM(i.sent_to_kitchen_at IS NOT NULL AND i.brand IS NULL), 0) AS sent,
        COALESCE(SUM(i.sent_to_kitchen_at IS NOT NULL AND i.kitchen_status IN ('ready','served')), 0) AS ready
      FROM tabs t LEFT JOIN tab_items i ON i.tab_id=t.id AND i.voided_at IS NULL
      WHERE (t.pay_status IS NULL OR t.pay_status='approved')
        AND (t.status='open' OR COALESCE(t.closed_at, t.state_changed_at, t.opened_at) >= NOW() - INTERVAL 2 HOUR)
      GROUP BY t.id`),
    getSoundSettings(), chatsWaiting(), sisterEvents(), webReservasToday(),
  ]);
  return { tabs: [...tabs.map((t) => ({ ...t, sent: Number(t.sent), ready: Number(t.ready) })), ...shared], map: cfg.map, chats, reservas };
}
type Snapshot = Awaited<ReturnType<typeof snapshot>>;

/** What has to happen from time to time while the restaurant has a screen open. Each one limits itself further. */
function jobs() {
  syncSisterSoon();
  syncJustoSoon();
  // Boletas waiting to reach the SII are retried here (at most every 2 minutes)
  void import("@/lib/sii").then((m) => m.sendPendingBoletas()).catch((e) => console.error("SII", e));
  // Web orders whose online payment was not confirmed yet, and Uber Direct couriers whose webhook did not arrive
  void syncWaitingPayments().catch(() => null);
  void syncCouriers().catch(() => null);
  void sendReservaReminders().catch((e) => console.error("reservas", e));
}

let version = "";
let shared: { version: string; data: Promise<Snapshot> } | null = null;
let looking: Promise<void> | null = null;
let lastJobs = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
const waiting = new Set<{ known: string; answer: () => void }>();

function lookNow() {
  looking ??= look().then((v) => {
    version = v;
    for (const w of [...waiting]) if (w.known !== v) w.answer();
  }).finally(() => { looking = null; });
  return looking;
}

/** Looks again and again while any screen is waiting; stops by itself when none is. */
function keepLooking() {
  if (timer) return;
  timer = setTimeout(async () => {
    try {
      if (Date.now() - lastJobs > JOBS_MS) { lastJobs = Date.now(); jobs(); }
      await lookNow();
    } catch (e) { console.error("[live]", (e as Error).message); } // database away for a moment: the screens keep waiting
    timer = null;
    if (waiting.size) keepLooking();
  }, LOOK_MS);
}

/** Answers when something is different from what the screen already has (`known`), or after HOLD_MS. */
export async function nextChange(known: string, signal: AbortSignal): Promise<{ v: string; data?: Snapshot; later?: boolean }> {
  await lookNow();
  let later = false;
  if (version === known && !signal.aborted) {
    if (waiting.size >= MAX_WAITING) later = true;
    else await new Promise<void>((resolve) => {
      const me = { known, answer: () => { waiting.delete(me); clearTimeout(end); signal.removeEventListener("abort", me.answer); resolve(); } };
      const end = setTimeout(me.answer, HOLD_MS);
      signal.addEventListener("abort", me.answer);
      waiting.add(me);
      keepLooking();
    });
  }
  if (version === known) return { v: known, later };
  const v = version;
  if (shared?.version !== v) {
    const data = snapshot();
    shared = { version: v, data };
    data.catch(() => { shared = null; });
  }
  return { v, data: await shared!.data };
}
