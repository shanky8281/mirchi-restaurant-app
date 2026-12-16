import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { q } from "@/lib/pos";

/** Orders that just arrived (delivery apps, web, phone…) and should be printed by the device with auto-print on. */
export async function GET() {
  await connection();
  if (!getDb()) return Response.json({ ids: [] });
  const rows = await q<{ id: string }>(`
    SELECT id FROM tabs
    WHERE channel_state IN ('pending','accepted') AND status <> 'voided'
      AND (pay_status IS NULL OR pay_status = 'approved')
      AND opened_at >= NOW() - INTERVAL 1 DAY
    ORDER BY opened_at`);
  return Response.json({ ids: rows.map((r) => r.id) }, { headers: { "Cache-Control": "no-store" } });
}
