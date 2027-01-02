import { getT } from "@/lib/lang";
import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { getDb } from "@/lib/db";
import { BRAND } from "@/lib/brand";
import { listCuentas } from "@/lib/cuentas";
import { parseRange } from "@/lib/range";
import { getBillSettings } from "@/lib/bill-settings";
import { NotConnected } from "@/components/NotConnected";
import { RangePicker } from "@/components/RangePicker";
import { CuentasList } from "./CuentasList";
import { guardPage } from "@/lib/auth";

export const metadata: Metadata = { title: `Cuentas · ${BRAND.name}` };

/** All cuentas (like Justo's "Cuentas"): filter by dates, status and type, open the detail, export to Excel (CSV). */
export default async function CuentasPage(props: PageProps<"/cuentas">) {
  const tr = await getT();
  return <Suspense fallback={<p className="text-stone-500">{tr("Cargando cuentas…")}</p>}><Cuentas {...props} /></Suspense>;
}

async function Cuentas({ searchParams }: PageProps<"/cuentas">) {
  const tr = await getT();
  await connection();
  await guardPage("cuentas");
  if (!getDb()) return <NotConnected />;
  const sp = await searchParams;
  const range = parseRange(sp);
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const filters = { estado: one("estado"), tipo: one("tipo"), q: one("q") };
  const [rows, cfg] = await Promise.all([
    listCuentas({ from: range.from, to: range.to, status: { abiertas: "open", cerradas: "closed", anuladas: "voided" }[filters.estado], kind: filters.tipo, search: filters.q }),
    getBillSettings(),
  ]);
  const keep = Object.fromEntries(Object.entries(filters).filter(([, v]) => v)) as Record<string, string>;
  const rangeQs: Record<string, string> = range.preset ? { p: range.preset } : { desde: range.desde, hasta: range.hasta };
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-stone-900">{tr("Cuentas")}</h1>
      <RangePicker path="/cuentas" range={range} extra={keep} />
      <CuentasList rows={rows.map((r) => ({ ...r, opened_at: new Date(r.opened_at).toISOString(), closed_at: r.closed_at ? new Date(r.closed_at).toISOString() : null }))}
        filters={filters} rangeQs={rangeQs} brand={BRAND.name} logo={BRAND.logoPrint} reviewUrl={cfg.reviewUrl} footer={cfg.footer} address={cfg.address} />
    </div>
  );
}
