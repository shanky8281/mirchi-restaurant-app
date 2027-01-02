import { getT } from "@/lib/lang";
import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { getDb, clp } from "@/lib/db";
import { BRAND, SISTER } from "@/lib/brand";
import { buildReport } from "@/lib/reports";
import { parseRange } from "@/lib/range";
import { NotConnected } from "@/components/NotConnected";
import { RangePicker } from "@/components/RangePicker";
import { guardPage } from "@/lib/auth";

export const metadata: Metadata = { title: `Reportes · ${BRAND.name}` };

/** Sales reports (like Justo's Reportes): totals, by day, hour, type, payment method, products and categories. */
export default async function ReportesPage(props: PageProps<"/reportes">) {
  const tr = await getT();
  return <Suspense fallback={<p className="text-stone-500">{tr("Calculando…")}</p>}><Reportes {...props} /></Suspense>;
}

const dayLabel = (loc: string, ymd: string) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString(loc, { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "UTC" });

async function Reportes({ searchParams }: PageProps<"/reportes">) {
  const tr = await getT();
  await connection();
  await guardPage("reportes");
  if (!getDb()) return <NotConnected />;
  const range = parseRange(await searchParams);
  const r = await buildReport(range.from, range.to);
  const qs = new URLSearchParams(range.preset ? { p: range.preset } : { desde: range.desde, hasta: range.hasta });
  const csv = (t: string) => `/api/export?${qs}&tipoarchivo=${t}`;
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-stone-900">{tr("Reportes")}</h1>
      <RangePicker path="/reportes" range={range} />
      <p className="text-sm text-stone-500">{tr("Cuentas cerradas del {0} al {1}. Ventas = productos − descuentos (sin propina).", dayLabel(tr.locale, range.desde), dayLabel(tr.locale, range.hasta))}</p>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        <Kpi label={tr("Ventas")} value={clp(r.sales)} />
        <Kpi label={tr("Cuentas")} value={String(r.count)} />
        <Kpi label={tr("Ticket promedio")} value={clp(r.avg)} />
        <Kpi label={tr("Propinas")} value={clp(r.tips)} />
        <Kpi label={tr("Descuentos")} value={clp(r.discounts)} />
        <Kpi label={tr("Anuladas")} value={`${r.voided.count} · ${clp(r.voided.amount)}`} />
      </div>

      {(r.shared.theirsCount > 0 || r.shared.oursCount > 0) && (
        <Card title={tr("Cuentas con platos de {0} y {1}", BRAND.name, SISTER.name)}>
          <div className="grid gap-3 sm:grid-cols-3">
            <Kpi label={tr("De {0}, cobrado aquí", SISTER.name)} value={clp(r.shared.theirs)} />
            <Kpi label={tr("De {0}, cobrado en {1}", BRAND.name, SISTER.name)} value={clp(r.shared.ours)} />
            <Kpi label={r.shared.theirs >= r.shared.ours ? tr("{0} le debe a {1}", BRAND.name, SISTER.name) : tr("{0} le debe a {1}", SISTER.name, BRAND.name)} value={clp(Math.abs(r.shared.theirs - r.shared.ours))} />
          </div>
          <p className="mt-2 text-xs text-stone-500">{tr("Las ventas de arriba son solo los platos de {0}, también los cobrados en {1}. “Por medio de pago” y las propinas son todo lo cobrado aquí, con los platos de {2} incluidos.", BRAND.name, SISTER.name, SISTER.name)}</p>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={tr("Ventas por día")} href={csv("dias")}>
          <Bars rows={r.byDay.map((d) => ({ label: dayLabel(tr.locale, d.day), value: d.sales, sub: `${d.count} cuentas` }))} />
        </Card>
        <Card title={tr("Por medio de pago")} href={csv("pagos")}>
          <Table head={[tr("Medio"), tr("Pagos"), tr("Propina"), tr("Monto")]} rows={r.byMethod.map((m) => [m.method, String(m.count), clp(m.tips), clp(m.amount)])} />
        </Card>
        <Card title={tr("Por tipo de venta")}>
          <Bars rows={r.byKind.map((k) => ({ label: k.label, value: k.sales, sub: `${k.count} cuentas` }))} />
        </Card>
        <Card title={tr("Por hora")}>
          <Bars rows={r.byHour.map((h) => ({ label: `${String(h.hour).padStart(2, "0")}:00`, value: h.sales, sub: `${h.count}` }))} />
        </Card>
        <Card title={tr("Por categoría")}>
          <Table head={[tr("Categoría"), tr("Cant."), tr("Monto")]} rows={r.categories.map((c) => [c.name, String(c.qty), clp(c.amount)])} />
        </Card>
        <Card title={tr("Productos más vendidos")} href={csv("productos")}>
          <Table head={[tr("Producto"), tr("Cant."), tr("Monto")]} rows={r.products.slice(0, 30).map((p) => [p.name, String(p.qty), clp(p.amount)])} />
          {r.products.length > 30 && <p className="mt-2 text-xs text-stone-500">{tr("Mostrando 30 de {0}. Descarga el Excel para verlos todos.", r.products.length)}</p>}
        </Card>
      </div>

      {r.uber.orders.length > 0 && (
        <Card title={tr("Uber Delivery (Uber Direct)")}>
          <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi label={tr("Viajes entregados")} value={String(r.uber.trips)} />
            <Kpi label={tr("Cobrado a clientes")} value={clp(r.uber.charged)} />
            <Kpi label={tr("Costo Uber")} value={clp(r.uber.paid)} />
            <Kpi label={tr("Diferencia")} value={clp(r.uber.charged - r.uber.paid - r.uber.pending)} />
          </div>
          {(r.uber.pending > 0 || r.uber.canceled > 0) && (
            <p className="mb-2 text-xs text-stone-500">
              {r.uber.pending > 0 && <>{tr("En curso: {0} (se suma al costo al entregar).", clp(r.uber.pending))}{" "}</>}
              {r.uber.canceled > 0 && <>{tr("{0} despacho(s) cancelado(s): revisa en Uber si cobró algo.", r.uber.canceled)}</>}
            </p>
          )}
          <Table head={[tr("Pedido"), tr("Estado"), tr("Cobrado"), tr("Costo Uber")]} rows={r.uber.orders.slice(0, 50).map((o) => [
            `#${o.code} · ${new Date(o.at).toLocaleString(tr.locale, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Santiago" })}`,
            tr(UBER_STATUS[o.status] ?? o.status), clp(o.charged), o.paid == null ? "—" : clp(o.paid),
          ])} />
          <p className="mt-2 text-xs text-stone-500">{tr("“Costo Uber” es lo que Uber cotizó al pedir el repartidor; la factura mensual de Uber es la cifra final.")}</p>
        </Card>
      )}
    </div>
  );
}

const UBER_STATUS: Record<string, string> = {
  pending: "Buscando", pickup: "Va al local", pickup_complete: "Retirado", dropoff: "En camino", delivered: "Entregado",
  canceled: "Cancelado", returned: "Devuelto", failed: "Falló", requesting: "Pidiendo",
};

async function Kpi({ label, value }: { label: string; value: string }) {
  const tr = await getT();
  return (
    <div className="rounded-2xl border border-stone-200 bg-card p-4 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">{tr(label)}</p>
      <p className="mt-1 truncate text-xl font-extrabold text-stone-900">{value}</p>
    </div>
  );
}

async function Card({ title, href, children }: { title: string; href?: string; children: React.ReactNode }) {
  const tr = await getT();
  return (
    <section className="rounded-2xl border border-stone-200 bg-card p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-semibold text-stone-900">{tr(title)}</h2>
        {href && <a href={href} className="text-xs font-semibold text-brand underline">{tr("⬇ Excel")}</a>}
      </div>
      {children}
    </section>
  );
}

async function Bars({ rows }: { rows: { label: string; value: number; sub: string }[] }) {
  const tr = await getT();
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <p className="py-6 text-center text-sm text-stone-400">{tr("Sin ventas")}</p>;
  return (
    <ul className="space-y-1.5">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[110px_minmax(0,1fr)_auto] items-center gap-2 text-sm">
          <span className="truncate text-stone-600">{tr(r.label)}</span>
          <span className="h-5 rounded bg-stone-100"><span className="block h-5 rounded bg-brand" style={{ width: `${Math.max(2, (r.value / max) * 100)}%` }} /></span>
          <span className="whitespace-nowrap text-right font-semibold text-stone-900">{clp(r.value)} <span className="text-xs font-normal text-stone-400">{tr(r.sub)}</span></span>
        </li>
      ))}
    </ul>
  );
}

async function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  const tr = await getT();
  if (!rows.length) return <p className="py-6 text-center text-sm text-stone-400">{tr("Sin datos")}</p>;
  return (
    <table className="w-full text-sm">
      <thead><tr className="text-left text-xs uppercase tracking-wider text-stone-500">{head.map((h, i) => <th key={h} className={`pb-1.5 ${i ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
      <tbody className="divide-y divide-stone-100">
        {rows.map((r, k) => <tr key={k}>{r.map((c, i) => <td key={i} className={`py-1.5 ${i ? "whitespace-nowrap text-right" : "max-w-[200px] truncate text-stone-800"} ${i === r.length - 1 ? "font-semibold" : ""}`}>{c}</td>)}</tr>)}
      </tbody>
    </table>
  );
}
