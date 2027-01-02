import "server-only";
import { q } from "./pos";

/** One row per cuenta with its totals: used by the dashboard, the Cuentas list and the reports. */
export type CuentaRow = {
  id: string; code: string; status: string; service: string; channel: string | null; channel_state: string | null;
  customer_name: string | null; opened_at: Date; closed_at: Date | null; pay_status: string | null; void_reason: string | null;
  tables: string | null; subtotal: number; discounts: number; paid: number; tips: number; methods: string | null;
  items: number; unsent: number; cooking: number; ready: number; sister: number;
};

const SELECT = `
  SELECT t.id, t.code, t.status, t.service, t.channel, t.channel_state, t.customer_name, t.opened_at, t.closed_at, t.pay_status, t.void_reason,
    (SELECT GROUP_CONCAT(dt.name ORDER BY dt.name SEPARATOR ', ') FROM tab_tables tt JOIN dining_tables dt ON dt.id=tt.table_id WHERE tt.tab_id=t.id) AS tables,
    COALESCE(it.subtotal,0) AS subtotal, COALESCE(it.items,0) AS items, COALESCE(it.unsent,0) AS unsent, COALESCE(it.cooking,0) AS cooking, COALESCE(it.ready,0) AS ready, COALESCE(it.sister,0) AS sister,
    (SELECT COALESCE(SUM(d.amount),0) FROM tab_discounts d WHERE d.tab_id=t.id AND d.voided_at IS NULL) AS discounts,
    (SELECT COALESCE(SUM(p.amount),0) FROM tab_payments p WHERE p.tab_id=t.id AND p.voided_at IS NULL) AS paid,
    (SELECT COALESCE(SUM(p.tip_amount),0) FROM tab_payments p WHERE p.tab_id=t.id AND p.voided_at IS NULL) AS tips,
    (SELECT GROUP_CONCAT(DISTINCT pm.name SEPARATOR ', ') FROM tab_payments p JOIN payment_methods pm ON pm.id=p.method_id WHERE p.tab_id=t.id AND p.voided_at IS NULL) AS methods
  FROM tabs t
  LEFT JOIN (
    SELECT i.tab_id,
      SUM(i.quantity * (i.unit_price + COALESCE(md.extra,0))) AS subtotal, SUM(IF(i.name IN ('Uber Delivery','Despacho'), 0, i.quantity)) AS items,
      SUM(IF(i.brand IS NULL, 0, i.quantity * (i.unit_price + COALESCE(md.extra,0)))) AS sister,
      SUM(i.sent_to_kitchen_at IS NULL) AS unsent,
      SUM(i.sent_to_kitchen_at IS NOT NULL AND i.kitchen_status IN ('new','preparing')) AS cooking,
      SUM(i.sent_to_kitchen_at IS NOT NULL AND i.kitchen_status = 'ready') AS ready
    FROM tab_items i
    LEFT JOIN (SELECT tab_item_id, SUM(unit_price*quantity) AS extra FROM tab_item_modifiers GROUP BY tab_item_id) md ON md.tab_item_id=i.id
    WHERE i.voided_at IS NULL GROUP BY i.tab_id
  ) it ON it.tab_id=t.id`;

const num = (r: CuentaRow): CuentaRow => ({ ...r, subtotal: Number(r.subtotal), discounts: Number(r.discounts), paid: Number(r.paid), tips: Number(r.tips),
  items: Number(r.items), unsent: Number(r.unsent), cooking: Number(r.cooking), ready: Number(r.ready), sister: Number(r.sister) });

/** Web orders waiting for online payment are not real orders yet. */
const NOT_UNPAID_WEB = "(t.pay_status IS NULL OR t.pay_status='approved')";

/** Dashboard: everything open now, plus what closed since `since`. */
export async function dashboardCuentas(since: Date) {
  return (await q<CuentaRow>(`${SELECT} WHERE ${NOT_UNPAID_WEB} AND (t.status='open' OR COALESCE(t.closed_at, t.opened_at) >= ?) ORDER BY t.opened_at DESC LIMIT 400`, [since])).map(num);
}

export type CuentaFilter = { from: Date; to: Date; status?: string; kind?: string; search?: string };
/** Cuentas opened in [from, to). */
export async function listCuentas(f: CuentaFilter, limit = 1000) {
  const where = [NOT_UNPAID_WEB, "t.opened_at >= ?", "t.opened_at < ?"];
  const params: unknown[] = [f.from, f.to];
  if (f.status && ["open", "closed", "voided"].includes(f.status)) { where.push("t.status=?"); params.push(f.status); }
  if (f.kind === "mesa") where.push("EXISTS (SELECT 1 FROM tab_tables tt WHERE tt.tab_id=t.id)");
  if (f.kind === "llevar") where.push("t.service<>'delivery' AND NOT EXISTS (SELECT 1 FROM tab_tables tt WHERE tt.tab_id=t.id)");
  if (f.kind === "delivery") where.push("t.service='delivery'");
  if (f.search?.trim()) { where.push("(t.code LIKE ? OR t.customer_name LIKE ?)"); params.push(`%${f.search.trim()}%`, `%${f.search.trim()}%`); }
  return (await q<CuentaRow>(`${SELECT} WHERE ${where.join(" AND ")} ORDER BY t.opened_at DESC LIMIT ${Number(limit)}`, params)).map(num);
}

export type Kind = "mesa" | "llevar" | "delivery";
export function cuentaKind(r: Pick<CuentaRow, "tables" | "service">): Kind {
  if (r.tables) return "mesa";
  return r.service === "delivery" ? "delivery" : "llevar";
}
