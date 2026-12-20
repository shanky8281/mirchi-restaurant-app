import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { parseRange } from "@/lib/range";
import { buildReport } from "@/lib/reports";
import { listCuentas } from "@/lib/cuentas";
import { cuentaStatus, cuentaTitle, kindOf, KIND_LABEL, type CuentaView } from "@/lib/cuenta-status";
import { channelName } from "@/lib/channels";
import { BRAND } from "@/lib/brand";
import { denyApi } from "@/lib/auth";

/** CSV files that open in Excel (semicolon separated, UTF-8 with BOM). ?tipoarchivo=cuentas|dias|pagos|productos */
export async function GET(request: Request) {
  await connection();
  const denied = await denyApi("reportes", "cuentas");
  if (denied) return denied;
  if (!getDb()) return new Response("Sin base de datos", { status: 503 });
  const url = new URL(request.url);
  const sp = Object.fromEntries(url.searchParams);
  const range = parseRange(sp);
  const type = sp.tipoarchivo ?? "cuentas";
  let rows: (string | number)[][];
  if (type === "cuentas") {
    const list = await listCuentas({ from: range.from, to: range.to, status: ({ abiertas: "open", cerradas: "closed", anuladas: "voided" } as Record<string, string>)[sp.estado ?? ""], kind: sp.tipo, search: sp.q }, 20000);
    const dt = (d: Date | null) => d ? new Date(d).toLocaleString("es-CL", { timeZone: "America/Santiago" }) : "";
    rows = [["Número", "Abierta", "Cerrada", "Tipo", "Cuenta", "Estado", "Subtotal", "Descuentos", "Total", "Pagado", "Propina", "Medios de pago", "Motivo anulación"],
      ...list.map((r) => {
        const v = { ...r, opened_at: String(r.opened_at), closed_at: r.closed_at ? String(r.closed_at) : null } as CuentaView;
        const k = kindOf(v);
        return [r.code, dt(r.opened_at), dt(r.closed_at), k === "delivery" ? `Delivery ${channelName(r.channel)}` : KIND_LABEL[k], cuentaTitle(v), cuentaStatus(v).label,
          r.subtotal, r.discounts, r.subtotal - r.discounts, r.paid, r.tips, r.methods ?? "", r.void_reason ?? ""];
      })];
  } else {
    const r = await buildReport(range.from, range.to);
    rows = type === "dias" ? [["Día", "Cuentas", "Ventas"], ...r.byDay.map((d) => [d.day, d.count, d.sales])]
      : type === "pagos" ? [["Medio de pago", "Pagos", "Propina", "Monto"], ...r.byMethod.map((m) => [m.method, m.count, m.tips, m.amount])]
      : [["Producto", "Categoría", "Cantidad", "Monto"], ...r.products.map((p) => [p.name, p.category, p.qty, p.amount])];
  }
  const cell = (v: string | number) => typeof v === "number" ? String(v) : /[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  const body = "﻿" + rows.map((r) => r.map(cell).join(";")).join("\r\n");
  const name = `${BRAND.key}-${type}-${range.desde}${range.hasta !== range.desde ? `_${range.hasta}` : ""}.csv`;
  return new Response(body, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" } });
}
