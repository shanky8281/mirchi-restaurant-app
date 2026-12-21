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
export default function ReportesPage(props: PageProps<"/reportes">) {
  return <Suspense fallback={<p className="text-stone-500">Calculando…</p>}><Reportes {...props} /></Suspense>;
}

const dayLabel = (ymd: string) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString("es-CL", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "UTC" });

async function Reportes({ searchParams }: PageProps<"/reportes">) {
  await connection();
  await guardPage("reportes");
  if (!getDb()) return <NotConnected />;
  const range = parseRange(await searchParams);
  const r = await buildReport(range.from, range.to);
  const qs = new URLSearchParams(range.preset ? { p: range.preset } : { desde: range.desde, hasta: range.hasta });
  const csv = (t: string) => `/api/export?${qs}&tipoarchivo=${t}`;
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-stone-900">Reportes</h1>
      <RangePicker path="/reportes" range={range} />
      <p className="text-sm text-stone-500">Cuentas cerradas del {dayLabel(range.desde)} al {dayLabel(range.hasta)}. Ventas = productos − descuentos (sin propina).</p>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        <Kpi label="Ventas" value={clp(r.sales)} />
        <Kpi label="Cuentas" value={String(r.count)} />
        <Kpi label="Ticket promedio" value={clp(r.avg)} />
        <Kpi label="Propinas" value={clp(r.tips)} />
        <Kpi label="Descuentos" value={clp(r.discounts)} />
        <Kpi label="Anuladas" value={`${r.voided.count} · ${clp(r.voided.amount)}`} />
      </div>

      {(r.shared.theirsCount > 0 || r.shared.oursCount > 0) && (
        <Card title={`Cuentas con platos de ${BRAND.name} y ${SISTER.name}`}>
          <div className="grid gap-3 sm:grid-cols-3">
            <Kpi label={`De ${SISTER.name}, cobrado aquí`} value={clp(r.shared.theirs)} />
            <Kpi label={`De ${BRAND.name}, cobrado en ${SISTER.name}`} value={clp(r.shared.ours)} />
            <Kpi label={r.shared.theirs >= r.shared.ours ? `${BRAND.name} le debe a ${SISTER.name}` : `${SISTER.name} le debe a ${BRAND.name}`} value={clp(Math.abs(r.shared.theirs - r.shared.ours))} />
          </div>
          <p className="mt-2 text-xs text-stone-500">Las ventas de arriba son solo los platos de {BRAND.name}, también los cobrados en {SISTER.name}. “Por medio de pago” y las propinas son todo lo cobrado aquí, con los platos de {SISTER.name} incluidos.</p>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Ventas por día" href={csv("dias")}>
          <Bars rows={r.byDay.map((d) => ({ label: dayLabel(d.day), value: d.sales, sub: `${d.count} cuentas` }))} />
        </Card>
        <Card title="Por medio de pago" href={csv("pagos")}>
          <Table head={["Medio", "Pagos", "Propina", "Monto"]} rows={r.byMethod.map((m) => [m.method, String(m.count), clp(m.tips), clp(m.amount)])} />
        </Card>
        <Card title="Por tipo de venta">
          <Bars rows={r.byKind.map((k) => ({ label: k.label, value: k.sales, sub: `${k.count} cuentas` }))} />
        </Card>
        <Card title="Por hora">
          <Bars rows={r.byHour.map((h) => ({ label: `${String(h.hour).padStart(2, "0")}:00`, value: h.sales, sub: `${h.count}` }))} />
        </Card>
        <Card title="Por categoría">
          <Table head={["Categoría", "Cant.", "Monto"]} rows={r.categories.map((c) => [c.name, String(c.qty), clp(c.amount)])} />
        </Card>
        <Card title="Productos más vendidos" href={csv("productos")}>
          <Table head={["Producto", "Cant.", "Monto"]} rows={r.products.slice(0, 30).map((p) => [p.name, String(p.qty), clp(p.amount)])} />
          {r.products.length > 30 && <p className="mt-2 text-xs text-stone-500">Mostrando 30 de {r.products.length}. Descarga el Excel para verlos todos.</p>}
        </Card>
      </div>

      {r.uber.orders.length > 0 && (
        <Card title="Uber Delivery (Uber Direct)">
          <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi label="Viajes entregados" value={String(r.uber.trips)} />
            <Kpi label="Cobrado a clientes" value={clp(r.uber.charged)} />
            <Kpi label="Costo Uber" value={clp(r.uber.paid)} />
            <Kpi label="Diferencia" value={clp(r.uber.charged - r.uber.paid - r.uber.pending)} />
          </div>
          {(r.uber.pending > 0 || r.uber.canceled > 0) && (
            <p className="mb-2 text-xs text-stone-500">
              {r.uber.pending > 0 && <>En curso: {clp(r.uber.pending)} (se suma al costo al entregar). </>}
              {r.uber.canceled > 0 && <>{r.uber.canceled} despacho(s) cancelado(s): revisa en Uber si cobró algo.</>}
            </p>
          )}
          <Table head={["Pedido", "Estado", "Cobrado", "Costo Uber"]} rows={r.uber.orders.slice(0, 50).map((o) => [
            `#${o.code} · ${new Date(o.at).toLocaleString("es-CL", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Santiago" })}`,
            UBER_STATUS[o.status] ?? o.status, clp(o.charged), o.paid == null ? "—" : clp(o.paid),
          ])} />
          <p className="mt-2 text-xs text-stone-500">“Costo Uber” es lo que Uber cotizó al pedir el repartidor; la factura mensual de Uber es la cifra final.</p>
        </Card>
      )}
    </div>
  );
}

const UBER_STATUS: Record<string, string> = {
  pending: "Buscando", pickup: "Va al local", pickup_complete: "Retirado", dropoff: "En camino", delivered: "Entregado",
  canceled: "Cancelado", returned: "Devuelto", failed: "Falló", requesting: "Pidiendo",
};

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">{label}</p>
      <p className="mt-1 truncate text-xl font-extrabold text-stone-900">{value}</p>
    </div>
  );
}

function Card({ title, href, children }: { title: string; href?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-semibold text-stone-900">{title}</h2>
        {href && <a href={href} className="text-xs font-semibold text-red-700 underline">⬇ Excel</a>}
      </div>
      {children}
    </section>
  );
}

function Bars({ rows }: { rows: { label: string; value: number; sub: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <p className="py-6 text-center text-sm text-stone-400">Sin ventas</p>;
  return (
    <ul className="space-y-1.5">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[110px_minmax(0,1fr)_auto] items-center gap-2 text-sm">
          <span className="truncate text-stone-600">{r.label}</span>
          <span className="h-5 rounded bg-stone-100"><span className="block h-5 rounded bg-red-600" style={{ width: `${Math.max(2, (r.value / max) * 100)}%` }} /></span>
          <span className="whitespace-nowrap text-right font-semibold text-stone-900">{clp(r.value)} <span className="text-xs font-normal text-stone-400">{r.sub}</span></span>
        </li>
      ))}
    </ul>
  );
}

function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  if (!rows.length) return <p className="py-6 text-center text-sm text-stone-400">Sin datos</p>;
  return (
    <table className="w-full text-sm">
      <thead><tr className="text-left text-xs uppercase tracking-wider text-stone-500">{head.map((h, i) => <th key={h} className={`pb-1.5 ${i ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
      <tbody className="divide-y divide-stone-100">
        {rows.map((r, k) => <tr key={k}>{r.map((c, i) => <td key={i} className={`py-1.5 ${i ? "whitespace-nowrap text-right" : "max-w-[200px] truncate text-stone-800"} ${i === r.length - 1 ? "font-semibold" : ""}`}>{c}</td>)}</tr>)}
      </tbody>
    </table>
  );
}
