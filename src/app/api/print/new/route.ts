import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { currentStaff } from "@/lib/auth";
import { q } from "@/lib/pos";
import { takeJobs } from "@/lib/printer";

/**
 * What a computer has to print. ?printer=<id>: cuentas sent from other devices (jobs, null = it no longer has the printer).
 * ?auto=1: orders that just arrived (delivery apps, web, phone…), for the device with auto-print on.
 */
export async function GET(req: Request) {
  await connection();
  if (!getDb()) return Response.json({ ids: [], jobs: [] });
  if (!(await currentStaff())) return Response.json({ error: "Tu sesión terminó." }, { status: 401 });
  const params = new URL(req.url).searchParams, printer = params.get("printer");
  const jobs = printer ? await takeJobs(printer) : [];
  const rows = params.get("auto") !== "1" ? [] : await q<{ id: string }>(`
    SELECT id FROM tabs
    WHERE channel_state IN ('pending','accepted') AND status <> 'voided'
      AND (pay_status IS NULL OR pay_status = 'approved')
      AND opened_at >= NOW() - INTERVAL 1 DAY
    ORDER BY opened_at`);
  return Response.json({ ids: rows.map((r) => r.id), jobs }, { headers: { "Cache-Control": "no-store" } });
}
