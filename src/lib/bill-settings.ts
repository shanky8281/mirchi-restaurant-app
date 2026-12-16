import "server-only";
import { q } from "./pos";

/** Printed bill / dashboard settings (edited on the dashboard → Ajustes de impresión). */
export async function getBillSettings() {
  const rows = await q<{ k: string; v: string }>("SELECT k, v FROM settings WHERE k IN ('bill_review_url','bill_footer','web_address')");
  const v = Object.fromEntries(rows.map((r) => [r.k, r.v])) as Record<string, string | undefined>;
  return { reviewUrl: v.bill_review_url?.trim() || null, footer: v.bill_footer?.trim() || null, address: v.web_address?.trim() || null };
}
