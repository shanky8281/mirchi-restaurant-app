import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { ensureColumnsOnce } from "@/lib/migrate";
import { NEW_ALERT_SQL, q } from "@/lib/pos";
import { chatsWaiting } from "@/lib/chat-store";
import { sendReservaReminders, webReservasToday } from "@/lib/reservas";
import { sisterEvents, syncSisterSoon } from "@/lib/sister";
import { syncJustoSoon } from "@/lib/justo";
import { keepShopOff } from "@/lib/shop";
import { currentStaff } from "@/lib/auth";
import { getSoundSettings } from "@/lib/sound-settings";

/** Small snapshot of recent cuentas, so each screen can play a sound when something changes. */
export async function GET() {
  await connection();
  const db = getDb();
  if (!db) return Response.json({ tabs: [], map: {} });
  await ensureColumnsOnce(db); // right after an update this can be the first request
  syncSisterSoon();
  keepShopOff();
  // If it is this request's turn to read Justo, its new orders go out in this same answer (it normally takes under 1 s)
  await Promise.race([syncJustoSoon(), new Promise((r) => setTimeout(r, 2000))]);
  // Boletas waiting to reach the SII are retried here (at most every 2 minutes)
  void import("@/lib/sii").then((m) => m.sendPendingBoletas()).catch((e) => console.error("SII", e));
  void sendReservaReminders().catch((e) => console.error("reservas", e));
  const [tabs, cfg, chats, shared, reservas, staff] = await Promise.all([
    q<{ id: string; s: string; c: string | null; ch: string | null; sent: number; ready: number; a: number | null }>(`
      SELECT t.id, t.status AS s, t.channel_state AS c, t.channel AS ch, ${NEW_ALERT_SQL} AS a,
        COALESCE(SUM(i.sent_to_kitchen_at IS NOT NULL AND i.brand IS NULL), 0) AS sent,
        COALESCE(SUM(i.sent_to_kitchen_at IS NOT NULL AND i.kitchen_status IN ('ready','served')), 0) AS ready
      FROM tabs t LEFT JOIN tab_items i ON i.tab_id=t.id AND i.voided_at IS NULL
      WHERE (t.pay_status IS NULL OR t.pay_status='approved')
        AND (t.status='open' OR COALESCE(t.closed_at, t.state_changed_at, t.opened_at) >= NOW() - INTERVAL 2 HOUR)
      GROUP BY t.id`),
    getSoundSettings(),
    chatsWaiting(),
    sisterEvents(),
    webReservasToday(),
    currentStaff(),
  ]);
  return Response.json({ tabs: [...tabs.map((t) => ({ ...t, sent: Number(t.sent), ready: Number(t.ready), a: !!t.a })), ...shared], map: cfg.map, chats, reservas, /** May accept orders, in Delivery. */ accepts: !staff || staff.perms.includes("delivery") },
    { headers: { "Cache-Control": "no-store" } });
}
