"use client";
import { useT } from "@/components/Lang";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { clp } from "@/lib/money";
import { channelName } from "@/lib/channels";
import { cuentaStatus, cuentaTitle, cuentaTotal, kindOf, KIND_LABEL, type CuentaView } from "@/lib/cuenta-status";
import { BillDialog } from "@/components/BillDialog";

type Filters = { estado: string; tipo: string; q: string };
const dt = (loc: string, iso: string) => new Date(iso).toLocaleString(loc, { timeZone: "America/Santiago", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export function CuentasList({ rows, filters, rangeQs, brand, logo, reviewUrl, footer, address }: {
  rows: CuentaView[]; filters: Filters; rangeQs: Record<string, string>; brand: string; logo: string; reviewUrl: string | null; footer: string | null; address: string | null;
}) {
  const tr = useT();
  const router = useRouter();
  const [openId, setOpenId] = useState<string | null>(null);
  const go = (patch: Partial<Filters>) => {
    const all = { ...rangeQs, ...filters, ...patch };
    router.push(`/cuentas?${new URLSearchParams(Object.entries(all).filter(([, v]) => v) as [string, string][])}`);
  };
  const closed = rows.filter((r) => r.status === "closed");
  const total = closed.reduce((s, r) => s + cuentaTotal(r), 0);
  const exportQs = new URLSearchParams(Object.entries({ ...rangeQs, ...filters, tipoarchivo: "cuentas" }).filter(([, v]) => v) as [string, string][]);
  const sel = "rounded-xl border border-stone-300 bg-card px-3 py-2 text-sm";
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <select value={filters.estado} onChange={(e) => go({ estado: e.target.value })} className={sel} aria-label={tr("Estado")}>
          <option value="">{tr("Todos los estados")}</option><option value="abiertas">{tr("Abiertas")}</option><option value="cerradas">{tr("Cerradas")}</option><option value="anuladas">{tr("Anuladas")}</option>
        </select>
        <select value={filters.tipo} onChange={(e) => go({ tipo: e.target.value })} className={sel} aria-label={tr("Tipo")}>
          <option value="">{tr("Todos los tipos")}</option><option value="mesa">{tr("Mesa")}</option><option value="llevar">{tr("Para llevar")}</option><option value="delivery">{tr("Delivery")}</option>
        </select>
        <form onSubmit={(e) => { e.preventDefault(); go({ q: String(new FormData(e.currentTarget).get("q") ?? "") }); }}>
          <input name="q" defaultValue={filters.q} placeholder={tr("Buscar # o nombre")} className={`${sel} w-44`} />
        </form>
        <a href={`/api/export?${exportQs}`} className="ml-auto rounded-xl border border-stone-300 bg-card px-3 py-2 text-sm font-semibold text-stone-700">{tr("⬇ Excel (CSV)")}</a>
      </div>
      <p className="text-sm text-stone-600">{tr("{0} cuentas · {1} cerradas por", rows.length, closed.length)}{" "}<b>{clp(total)}</b></p>

      <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-card shadow-sm">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-stone-50 text-left text-xs font-semibold uppercase tracking-wider text-stone-500">
            <tr><th className="px-3 py-2.5">#</th><th className="px-3 py-2.5">{tr("Fecha")}</th><th className="px-3 py-2.5">{tr("Tipo")}</th><th className="px-3 py-2.5">{tr("Cuenta")}</th>
              <th className="px-3 py-2.5">{tr("Estado")}</th><th className="px-3 py-2.5">{tr("Medio de pago")}</th><th className="px-3 py-2.5 text-right">{tr("Total")}</th></tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {rows.map((r) => {
              const st = cuentaStatus(r); const k = kindOf(r);
              return (
                <tr key={r.id} onClick={() => setOpenId(r.id)} className="cursor-pointer hover:bg-stone-100">
                  <td className="px-3 py-2.5 font-mono text-xs text-stone-500">{r.code}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-stone-700">{dt(tr.locale, r.opened_at)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-stone-700">{k === "delivery" ? tr("Delivery · {0}", tr(channelName(r.channel))) : tr(KIND_LABEL[k])}</td>
                  <td className="max-w-[220px] truncate px-3 py-2.5 font-semibold text-stone-900">{tr(cuentaTitle(r))}</td>
                  <td className="px-3 py-2.5"><span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${st.tone}`}>{tr(st.label)}</span></td>
                  <td className="max-w-[180px] truncate px-3 py-2.5 text-stone-600">{r.methods ?? "—"}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right font-bold text-stone-900">{clp(cuentaTotal(r))}</td>
                </tr>
              );
            })}
            {rows.length === 0 && <tr><td colSpan={7} className="py-12 text-center text-stone-500">{tr("No hay cuentas en estas fechas.")}</td></tr>}
          </tbody>
        </table>
      </div>
      {openId && <BillDialog id={openId} brand={brand} logo={logo} reviewUrl={reviewUrl} footer={footer} address={address} onClose={() => setOpenId(null)} />}
    </div>
  );
}
