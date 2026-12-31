"use client";
import { useT } from "@/components/Lang";
import { useShowPrices } from "@/components/Prices";
import { useCallback, useState, useTransition } from "react";
import Link from "next/link";
import { clp } from "@/lib/money";
import { channelName, channelBadge } from "@/lib/channels";
import { cuentaStatus, cuentaTitle, cuentaTotal, kindOf, sisterNet, KIND_LABEL, type CuentaView, type Kind } from "@/lib/cuenta-status";
import { CuentaSide } from "./CuentaSide";
import { openTableTab } from "./pos-actions";
import { ago } from "@/lib/time";

/** sister: our dishes charged today on the other restaurant's bills. */
type Props = { rows: CuentaView[]; sister: { name: string; sales: number; count: number }; perms: string[]; tables: HomeTable[] };
/** tab: its open cuenta. reserved: time of the next reservation. */
export type HomeTable = { id: string; name: string; seats: number; tab: string | null; total: number; items: number; unsent: boolean; reserved: string | null };
type Filter = "abiertas" | Kind | "cerradas";

const time = (iso: string) => new Date(iso).toLocaleTimeString("es-CL", { timeZone: "America/Santiago", hour: "2-digit", minute: "2-digit" });

export function Dashboard({ rows, sister, perms, tables }: Props) {
  const tr = useT();
  const showPrices = useShowPrices();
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

  const listOf = (f: Filter) => f === "abiertas" ? open : f === "cerradas" ? rows.filter((r) => r.status !== "open") : open.filter((r) => kindOf(r) === f);
  const shown = listOf(filter);
  const count = (f: Filter) => listOf(f).length;
  const amount = (f: Filter) => listOf(f).reduce((s, r) => s + (r.status === "voided" ? 0 : cuentaTotal(r)), 0);
  const chips: [Filter, string][] = [["abiertas", tr("Abiertas")], ["mesa", tr("Mesas")], ["llevar", tr("Para llevar")], ["delivery", tr("Delivery")], ["cerradas", tr("Cerradas hoy")]];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold text-stone-900">{tr("Dashboard")}</h1>
        <div className="ml-auto flex gap-2">
          {can("ajustes") && <Link prefetch={false} href="/ajustes" className="rounded-xl border border-stone-300 bg-card px-3 py-2.5 text-sm font-semibold text-stone-700">{tr("Ajustes")}</Link>}
        </div>
      </div>

      {/* Computer: the chosen cuenta sits next to the list. Phone and tablet: it covers the page. */}
      <div className={selected ? "lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-4" : ""}>
        <div className="min-w-0 space-y-4">
          {tables.length > 0 && <Tables tables={tables} rows={open} openId={openId} canOpen={can("mesas")} onPick={setOpenId} />}
          {can("delivery") && <DeliveryBoxes rows={open} />}

          <h2 className="eyebrow pt-2 text-brand">{tr("Resumen de pedidos")}</h2>
          <div className="grid grid-cols-6 gap-2 sm:grid-cols-5 sm:gap-3">
            {chips.map(([f, label], i) => (
              <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}
                className={`rounded-xl border px-3 py-2.5 text-left transition ${i < 2 ? "max-sm:col-span-3" : "max-sm:col-span-2"} ${filter === f ? "border-brand bg-brand text-black" : "border-stone-200 bg-card text-stone-900 hover:border-brand"}`}>
                <span className={`block truncate text-xs font-semibold ${filter === f ? "text-black/70" : "text-stone-600"}`}>{label}</span>
                <span className="figures block text-2xl leading-tight">{count(f)}</span>
                {can("ventas") && <span className={`block truncate text-xs ${filter === f ? "text-black/70" : "text-stone-500"}`}>{clp(amount(f))}</span>}
              </button>
            ))}
          </div>
          {can("ventas") && <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <Kpi label={tr("Ventas de hoy")} value={clp(sales)} sub={`${salesCount} ${salesCount === 1 ? tr("venta") : tr("ventas")}${theirs > 0 ? (" " + tr("· aparte {0} de {1}", clp(theirs), sister.name)) : ""}`} />
            <Kpi label={tr("Por cobrar")} value={clp(pending)} sub={tr("en cuentas abiertas")} />
            <Kpi label={tr("Ticket promedio")} value={clp(salesCount ? Math.round(sales / salesCount) : 0)} sub={tr("hoy")} />
          </div>}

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
                        {showPrices && <span className="block text-lg font-extrabold text-stone-900">{clp(cuentaTotal(r))}</span>}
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

/** Every mesa as a small floating box: five in a row on phones, all in one line on computers. */
function Tables({ tables, rows, openId, canOpen, onPick }: { tables: HomeTable[]; rows: CuentaView[]; openId: string | null; canOpen: boolean; onPick: (tab: string) => void }) {
  const tr = useT();
  const showPrices = useShowPrices();
  const [opening, start] = useTransition();
  const n = tables.length;
  return (
    <section aria-labelledby="home-mesas">
      <h2 id="home-mesas" className="mb-3 eyebrow text-brand">{tr("Mesas")}</h2>
      <div className="grid grid-cols-5 gap-2 sm:grid-cols-(--in-line) sm:gap-3" style={{ "--in-line": `repeat(${n <= 12 ? Math.max(n, 6) : Math.min(12, Math.ceil(n / 2))}, minmax(0, 1fr))` } as React.CSSProperties}>
        {tables.map((t) => {
          const row = rows.find((r) => r.id === t.tab);
          const ready = (row?.ready ?? 0) > 0;
          return (
            <button key={t.id} type="button" disabled={opening || (!t.tab && !canOpen)} aria-pressed={t.tab ? t.tab === openId : undefined}
              // An occupied mesa opens its cuenta on the side; a free one starts a new cuenta, like in Mesas
              onClick={() => { if (t.tab) onPick(t.tab); else start(() => openTableTab(t.id)); }}
              aria-label={[tr("Mesa {0}", t.name), t.tab ? tr("ocupada") : tr("Libre · {0} personas", t.seats), ready ? tr("Lista para servir") : t.unsent ? tr("Sin enviar a cocina") : "", t.reserved ? tr("Reserva {0}", t.reserved) : ""].filter(Boolean).join(", ")}
              className={`flex h-16 min-w-0 flex-col justify-between rounded-xl border p-1.5 text-left transition hover:-translate-y-0.5 disabled:opacity-60 sm:h-20 sm:p-2 ${t.tab ? "mesa-busy border-brand bg-brand text-black" : "mesa-free text-stone-900"} ${t.tab && t.tab === openId ? "outline-2 outline-offset-2 outline-brand" : ""}`}>
              <span className="flex items-start justify-between gap-1">
                <span className={`figures overflow-hidden leading-none ${t.name.length > 3 ? "whitespace-nowrap text-sm tracking-tighter" : "text-xl sm:text-2xl"}`}>{t.name}</span>
                <span className={`mt-0.5 h-2 w-2 shrink-0 rounded-full ${!t.tab ? "bg-emerald-500" : ready ? "bg-emerald-600 ring-2 ring-white" : t.unsent ? "bg-red-500 ring-2 ring-white" : "bg-black/70"}`} />
              </span>
              <span className={`truncate text-[11px] leading-none sm:text-xs ${t.tab ? "font-bold" : t.reserved ? "font-bold text-brand" : "text-stone-600"}`}>{t.tab ? showPrices ? clp(row ? cuentaTotal(row) : t.total) : tr("{0} prod.", t.items) : t.reserved ?? tr("Libre")}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

const DELIVERY = [
  { state: "pending", title: "Pendientes", head: "bg-red-500 text-white" },
  { state: "accepted", title: "En preparación", head: "bg-orange-500 text-black" },
  { state: "ready", title: "Listo", head: "bg-emerald-600 text-white" },
];

/** What is waiting in Delivery, in three boxes. A tap opens Delivery, where orders are accepted and handed over. */
function DeliveryBoxes({ rows }: { rows: CuentaView[] }) {
  const tr = useT();
  return (
    <section aria-labelledby="home-delivery">
      <h2 id="home-delivery" className="mb-3 eyebrow text-brand">{tr("Delivery")}</h2>
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {DELIVERY.map((d) => {
          // The one waiting longest first
          const list = rows.filter((r) => r.channel_state === d.state).sort((a, b) => a.opened_at.localeCompare(b.opened_at));
          return (
            <Link key={d.state} href="/pedidos" prefetch={false} className={`mesa-free flex min-w-0 flex-col overflow-hidden rounded-xl border text-stone-900 transition hover:-translate-y-0.5`}>
              <span className={`truncate px-2 py-1.5 text-center text-xs font-bold sm:text-sm ${list.length ? d.head : "bg-stone-200 text-stone-700"}`}>{tr(d.title)}</span>
              <span className="figures py-2 text-center text-3xl leading-none">{list.length}</span>
              {list.length > 0 && <span className="hidden space-y-1 border-t border-stone-300 px-3 py-2 text-xs sm:block">
                {list.slice(0, 3).map((r) => <span key={r.id} className="flex justify-between gap-2"><span className="truncate font-semibold">{tr(cuentaTitle(r))}</span><span className="shrink-0 text-stone-600">{tr(channelName(r.channel))} · {tr(ago(r.opened_at))}</span></span>)}
                {list.length > 3 && <span className="block text-stone-600">{tr("y {0} más", list.length - 3)}</span>}
              </span>}
            </Link>
          );
        })}
      </div>
    </section>
  );
}

function Kpi({ label, value, sub }: { label: string; value: string; sub: string }) {
  const tr = useT();
  return (
    <div className="rounded-2xl border border-stone-200 bg-card p-2.5 shadow-sm sm:p-4">
      <p className="truncate text-[10px] font-semibold uppercase tracking-normal sm:text-[11px] sm:tracking-[0.14em] text-brand">{tr(label)}</p>
      <p className="figures mt-1 truncate text-base sm:text-3xl text-stone-900">{value}</p>
      <p className="mt-0.5 truncate text-xs text-stone-500">{tr(sub)}</p>
    </div>
  );
}
