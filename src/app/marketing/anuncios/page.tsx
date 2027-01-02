import { getT } from "@/lib/lang";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import type { Metadata } from "next";
import { getDb } from "@/lib/db";
import { BRAND } from "@/lib/brand";
import { clp } from "@/lib/money";
import { guardPage } from "@/lib/auth";
import { ensureColumnsOnce } from "@/lib/migrate";
import { parseRange } from "@/lib/range";
import { getAdIds, ordersBySource } from "@/lib/ads";
import { NotConnected } from "@/components/NotConnected";
import { RangePicker } from "@/components/RangePicker";
import { box } from "../ui";
import { AdSetup } from "./AdSetup";

export const metadata: Metadata = { title: `Anuncios · ${BRAND.name}` };

/** Web orders by the ad that brought the customer, and the ids of the Google and Meta tags. */
export default async function AnunciosPage(props: PageProps<"/marketing/anuncios">) {
  const tr = await getT();
  return <Suspense fallback={<p className="text-stone-500">{tr("Cargando…")}</p>}><Anuncios {...props} /></Suspense>;
}

async function Anuncios({ searchParams }: PageProps<"/marketing/anuncios">) {
  const tr = await getT();
  await connection();
  await guardPage("marketing");
  const pool = getDb();
  if (!pool) return <NotConnected />;
  await ensureColumnsOnce(pool);
  const range = parseRange(await searchParams, "7d");
  const [rows, ids] = await Promise.all([ordersBySource(range.from, range.to), getAdIds()]);
  const sum = (l: typeof rows) => ({ orders: l.reduce((n, r) => n + r.orders, 0), sales: l.reduce((n, r) => n + r.sales, 0) });
  const all = sum(rows), paid = sum(rows.filter((r) => r.paid));
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <Link href="/marketing" className="text-sm font-medium text-stone-500 hover:text-stone-900">{tr("← Marketing")}</Link>
      <h1 className="text-2xl font-bold text-stone-900">{tr("Anuncios")}</h1>
      <RangePicker path="/marketing/anuncios" range={range} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={tr("Pedidos por anuncios")} value={String(paid.orders)} />
        <Kpi label={tr("Ventas por anuncios")} value={clp(paid.sales)} />
        <Kpi label={tr("Todos los pedidos web")} value={String(all.orders)} />
        <Kpi label={tr("Todas las ventas web")} value={clp(all.sales)} />
      </div>
      <section className={box}>
        <h2 className="font-semibold text-stone-900">{tr("De dónde llegaron los pedidos")}</h2>
        {rows.length ? (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-stone-200 text-xs uppercase text-stone-500">
                <tr><th className="py-2 pr-3">{tr("Origen")}</th><th className="px-3 py-2">{tr("Campaña")}</th><th className="px-3 py-2">{tr("Anuncio")}</th><th className="px-3 py-2 text-right">{tr("Pedidos")}</th><th className="px-3 py-2 text-right">{tr("Ventas")}</th><th className="py-2 pl-3 text-right">{tr("Promedio")}</th></tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {rows.map((r) => (
                  <tr key={r.key}>
                    <td className="py-2 pr-3 font-medium text-stone-900">{tr(r.label)}</td><td className="px-3 py-2 text-stone-600">{r.campaign || "—"}</td><td className="px-3 py-2 text-stone-600">{r.content || "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.orders}</td><td className="px-3 py-2 text-right tabular-nums">{clp(r.sales)}</td><td className="py-2 pl-3 text-right tabular-nums">{clp(Math.round(r.sales / r.orders))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="mt-3 text-sm text-stone-500">{tr("No hay pedidos web en estas fechas.")}</p>}
        <p className="mt-3 text-xs text-stone-500">{tr("Cuenta los pedidos de la tienda web pagados, o por pagar al retirar, sin el despacho. Un pedido es de un anuncio si el cliente lo tocó en los últimos 30 días, en el mismo navegador. Costo por pedido = lo que gastaste en el anuncio ÷ sus pedidos.")}</p>
      </section>
      <AdSetup ids={ids} storeUrl={`https://${BRAND.domain}/pedir`} brand={BRAND.key} />
    </div>
  );
}

async function Kpi({ label, value }: { label: string; value: string }) {
  const tr = await getT();
  return <div className={box}><p className="text-xs font-semibold uppercase tracking-wider text-stone-500">{tr(label)}</p><p className="mt-1 truncate text-xl font-extrabold text-stone-900">{value}</p></div>;
}
