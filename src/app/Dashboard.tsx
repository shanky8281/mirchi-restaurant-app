"use client";
import { useT } from "@/components/Lang";
import { useCallback, useState } from "react";
import Link from "next/link";
import { clp } from "@/lib/money";
import { channelName, channelBadge } from "@/lib/channels";
import { cuentaStatus, cuentaTitle, cuentaTotal, kindOf, sisterNet, KIND_LABEL, type CuentaView, type Kind } from "@/lib/cuenta-status";
import { CuentaSide } from "./CuentaSide";
import { ago } from "@/lib/time";

/** sister: our dishes charged today on the other restaurant's bills. */
type Props = { rows: CuentaView[]; sister: { name: string; sales: number; count: number }; perms: string[] };
type Filter = "abiertas" | Kind | "cerradas";

const time = (iso: string) => new Date(iso).toLocaleTimeString("es-CL", { timeZone: "America/Santiago", hour: "2-digit", minute: "2-digit" });

export function Dashboard({ rows, sister, perms }: Props) {
  const tr = useT();
  const can = (p: string) => perms.includes(p);
  const [filter, setFilter] = useState<Filter>("abiertas");
  const [openId, setOpenId] = useState<string | null>(null);
  const closePanel = useCallback(() => setOpenId(null), []);
  const selected = rows.find((r) => r.id === openId);

  const open = rows.filter((r) => r.status === "open");
  const closedToday = rows.filter((r) => r.status === "closed");
  // Sales of this restaurant's dishes only, wherever they were charged
  const theirs = closedToday.reduce((s, r) => s + sisterNet(r.subtotal, r.sister, r.discounts), 0);
  const sales = closedToday.reduce((s, r) => s + cuentaTotal(r), 0) - theirs + sister.sales;
  const salesCount = closedToday.filter((r) => !r.sister || r.sister < r.subtotal).length + sister.count;
  const pending = open.reduce((s, r) => s + Math.max(0, cuentaTotal(r) - r.paid), 0);

  const shown = filter === "abiertas" ? open : filter === "cerradas" ? rows.filter((r) => r.status !== "open") : open.filter((r) => kindOf(r) === filter);

  const count = (f: Filter) => f === "abiertas" ? open.length : f === "cerradas" ? rows.length - open.length : open.filter((r) => kindOf(r) === f).length;
  const chips: [Filter, string][] = [["abiertas", tr("Abiertas")], ["mesa", tr("Mesas")], ["llevar", tr("Para llevar")], ["delivery", tr("Delivery")], ["cerradas", tr("Cerradas hoy")]];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold text-stone-900">{tr("Inicio")}</h1>
        <div className="ml-auto flex gap-2">
          {(can("mesas") || can("cobrar")) && <Link prefetch={false} href="/mesas" className="rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-black">{tr("+ Mesa")}</Link>}
          {can("delivery") && <Link prefetch={false} href="/pedidos" className="rounded-xl border border-stone-300 bg-card px-4 py-2.5 text-sm font-semibold text-stone-700">{tr("Delivery")}</Link>}
          {can("ajustes") && <Link prefetch={false} href="/ajustes" className="rounded-xl border border-stone-300 bg-card px-3 py-2.5 text-sm font-semibold text-stone-700">{tr("Ajustes")}</Link>}
        </div>
      </div>

      {/* Computer: the chosen cuenta sits next to the list. Phone and tablet: it covers the page. */}
      <div className={selected ? "lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-4" : ""}>
        <div className="min-w-0 space-y-4">
          <div className={`grid grid-cols-2 gap-3 ${selected ? "xl:grid-cols-4" : "lg:grid-cols-4"}`}>
            {can("ventas") && <Kpi label={tr("Ventas de hoy")} value={clp(sales)} sub={`${salesCount} ${salesCount === 1 ? tr("venta") : tr("ventas")}${theirs > 0 ? (" " + tr("· aparte {0} de {1}", clp(theirs), sister.name)) : ""}`} />}
            <Kpi label={tr("Cuentas abiertas")} value={String(open.length)} sub={tr("{0} mesas · {1} llevar · {2} delivery", count("mesa"), count("llevar"), count("delivery"))} />
            {can("ventas") && <Kpi label={tr("Por cobrar")} value={clp(pending)} sub={tr("en cuentas abiertas")} />}
            {can("ventas") && <Kpi label={tr("Ticket promedio")} value={clp(salesCount ? Math.round(sales / salesCount) : 0)} sub={tr("hoy")} />}
          </div>

          <div className="no-scrollbar flex gap-2 overflow-x-auto">
            {chips.map(([f, label]) => (
              <button key={f} onClick={() => setFilter(f)}
                className={`whitespace-nowrap rounded-full border px-4 py-2 text-sm font-semibold ${filter === f ? "border-brand bg-brand text-black" : "border-stone-200 bg-card text-stone-700"}`}>
                {tr(label)} <span className={filter === f ? "text-black/60" : "text-stone-400"}>{count(f)}</span>
              </button>
            ))}
          </div>

          <ul className={`grid min-w-0 content-start gap-3 sm:grid-cols-2 ${selected ? "xl:grid-cols-3" : "lg:grid-cols-3 xl:grid-cols-4"}`}>
            {shown.map((r) => {
              const st = cuentaStatus(r);
              const k = kindOf(r);
              return (
                <li key={r.id}>
                  <button aria-pressed={r.id === openId} onClick={() => setOpenId(r.id)} className={`flex h-full w-full flex-col gap-2 rounded-2xl border bg-card p-4 text-left shadow-sm transition hover:border-brand hover:shadow-md ${r.id === openId ? "border-brand" : "border-stone-200"}`}>
                    <div className="flex items-center gap-2">
                      <span className={`rounded-md px-2 py-0.5 text-xs font-bold ${k === "mesa" ? "bg-brand/15 text-brand" : k === "llevar" ? "bg-amber-50 text-amber-800" : channelBadge(r.channel)}`}>
                        {k === "delivery" ? tr(channelName(r.channel)) : tr(KIND_LABEL[k])}
                      </span>
                      <span className="font-mono text-xs text-stone-500">#{r.code}</span>
                      <span className="ml-auto text-xs text-stone-500">{time(r.opened_at)}{r.status === "open" && ` · ${ago(r.opened_at)}`}</span>
                    </div>
                    <p className="figures truncate text-xl text-stone-900">{tr(cuentaTitle(r))}</p>
                    <div className="mt-auto flex items-end justify-between gap-2">
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${st.tone}`}>{tr(st.label)}</span>
                      <span className="text-right">
                        <span className="block text-lg font-extrabold text-stone-900">{clp(cuentaTotal(r))}</span>
                        <span className="block text-xs text-stone-500">{tr("{0} productos", r.items)}</span>
                      </span>
                    </div>
                  </button>
                </li>
              );
            })}
            {shown.length === 0 && <li className="col-span-full rounded-2xl border border-dashed border-stone-300 py-12 text-center text-stone-500">{tr("No hay cuentas aquí.")}</li>}
          </ul>
        </div>
        {selected && <CuentaSide key={selected.id} row={selected} rows={rows} sisterName={sister.name} perms={perms} onClose={closePanel} />}
      </div>
    </div>
  );
}

function Kpi({ label, value, sub }: { label: string; value: string; sub: string }) {
  const tr = useT();
  return (
    <div className="rounded-2xl border border-stone-200 bg-card p-4 shadow-sm">
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand">{tr(label)}</p>
      <p className="figures mt-1 text-xl sm:text-3xl text-stone-900">{value}</p>
      <p className="mt-0.5 truncate text-xs text-stone-500">{tr(sub)}</p>
    </div>
  );
}
