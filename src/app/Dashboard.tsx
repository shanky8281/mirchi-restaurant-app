"use client";
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { clp } from "@/lib/money";
import { channelName, channelBadge } from "@/lib/channels";
import { cuentaStatus, cuentaTitle, cuentaTotal, kindOf, KIND_LABEL, type CuentaView, type Kind } from "@/lib/cuenta-status";
import { PrintSettings } from "@/components/print";
import { BillDialog } from "@/components/BillDialog";
import { saveBillSettings } from "./dashboard-actions";
import { ago } from "@/lib/time";

type Props = { rows: CuentaView[]; brand: string; reviewUrl: string | null; footer: string | null; address: string | null };
type Filter = "abiertas" | Kind | "cerradas";

const time = (iso: string) => new Date(iso).toLocaleTimeString("es-CL", { timeZone: "America/Santiago", hour: "2-digit", minute: "2-digit" });

export function Dashboard({ rows, brand, reviewUrl, footer, address }: Props) {
  const [filter, setFilter] = useState<Filter>("abiertas");
  const [openId, setOpenId] = useState<string | null>(null);
  const [settings, setSettings] = useState(false);

  const open = rows.filter((r) => r.status === "open");
  const closedToday = rows.filter((r) => r.status === "closed");
  const sales = closedToday.reduce((s, r) => s + cuentaTotal(r), 0);
  const pending = open.reduce((s, r) => s + Math.max(0, cuentaTotal(r) - r.paid), 0);

  const shown = useMemo(() => {
    if (filter === "abiertas") return open;
    if (filter === "cerradas") return rows.filter((r) => r.status !== "open");
    return open.filter((r) => kindOf(r) === filter);
  }, [filter, rows, open]);

  const count = (f: Filter) => f === "abiertas" ? open.length : f === "cerradas" ? rows.length - open.length : open.filter((r) => kindOf(r) === f).length;
  const chips: [Filter, string][] = [["abiertas", "Abiertas"], ["mesa", "Mesas"], ["llevar", "Para llevar"], ["delivery", "Delivery"], ["cerradas", "Cerradas hoy"]];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold text-stone-900">Inicio</h1>
        <div className="ml-auto flex gap-2">
          <Link href="/mesas" className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white">+ Mesa</Link>
          <Link href="/pedidos" className="rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold text-stone-700">Delivery</Link>
          <button onClick={() => setSettings(!settings)} className="rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm font-semibold text-stone-700" aria-label="Ajustes de impresión">🖨️</button>
        </div>
      </div>

      {settings && <Settings reviewUrl={reviewUrl} footer={footer} />}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Ventas de hoy" value={clp(sales)} sub={`${closedToday.length} cuentas cerradas`} />
        <Kpi label="Cuentas abiertas" value={String(open.length)} sub={`${count("mesa")} mesas · ${count("llevar")} llevar · ${count("delivery")} delivery`} />
        <Kpi label="Por cobrar" value={clp(pending)} sub="en cuentas abiertas" />
        <Kpi label="Ticket promedio" value={clp(closedToday.length ? Math.round(sales / closedToday.length) : 0)} sub="hoy" />
      </div>

      <div className="no-scrollbar flex gap-2 overflow-x-auto">
        {chips.map(([f, label]) => (
          <button key={f} onClick={() => setFilter(f)}
            className={`whitespace-nowrap rounded-full border px-4 py-2 text-sm font-semibold ${filter === f ? "border-red-600 bg-red-600 text-white" : "border-stone-200 bg-white text-stone-700"}`}>
            {label} <span className={filter === f ? "text-red-100" : "text-stone-400"}>{count(f)}</span>
          </button>
        ))}
      </div>

      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {shown.map((r) => {
          const st = cuentaStatus(r);
          const k = kindOf(r);
          return (
            <li key={r.id}>
              <button onClick={() => setOpenId(r.id)} className="flex h-full w-full flex-col gap-2 rounded-2xl border border-stone-200 bg-white p-4 text-left shadow-sm transition hover:border-red-300 hover:shadow-md">
                <div className="flex items-center gap-2">
                  <span className={`rounded-md px-2 py-0.5 text-xs font-bold ${k === "mesa" ? "bg-red-50 text-red-700" : k === "llevar" ? "bg-amber-50 text-amber-800" : channelBadge(r.channel)}`}>
                    {k === "delivery" ? channelName(r.channel) : KIND_LABEL[k]}
                  </span>
                  <span className="font-mono text-xs text-stone-500">#{r.code}</span>
                  <span className="ml-auto text-xs text-stone-500">{time(r.opened_at)}{r.status === "open" && ` · ${ago(r.opened_at)}`}</span>
                </div>
                <p className="truncate text-lg font-bold text-stone-900">{cuentaTitle(r)}</p>
                <div className="mt-auto flex items-end justify-between gap-2">
                  <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${st.tone}`}>{st.label}</span>
                  <span className="text-right">
                    <span className="block text-lg font-extrabold text-stone-900">{clp(cuentaTotal(r))}</span>
                    <span className="block text-xs text-stone-500">{r.items} productos</span>
                  </span>
                </div>
              </button>
            </li>
          );
        })}
        {shown.length === 0 && <li className="col-span-full rounded-2xl border border-dashed border-stone-300 py-12 text-center text-stone-500">No hay cuentas aquí.</li>}
      </ul>

      {openId && <BillDialog id={openId} brand={brand} reviewUrl={reviewUrl} footer={footer} address={address} onClose={() => setOpenId(null)} />}
    </div>
  );
}

function Kpi({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">{label}</p>
      <p className="mt-1 text-2xl font-extrabold text-stone-900">{value}</p>
      <p className="mt-0.5 truncate text-xs text-stone-500">{sub}</p>
    </div>
  );
}

function Settings({ reviewUrl, footer }: { reviewUrl: string | null; footer: string | null }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <section className="grid gap-4 rounded-2xl border border-stone-200 bg-stone-50 p-4 lg:grid-cols-2">
      <div>
        <h2 className="mb-2 font-semibold text-stone-900">Impresión en este equipo</h2>
        <PrintSettings />
      </div>
      <form action={(fd) => start(async () => { setMsg(null); try { await saveBillSettings(fd); setMsg("Guardado ✓"); } catch (e) { setMsg((e as Error).message); } })} className="space-y-3">
        <h2 className="font-semibold text-stone-900">Cuenta impresa</h2>
        <label className="block text-sm font-medium text-stone-700">Link de reseñas de Google (para el código QR)
          <input name="bill_review_url" defaultValue={reviewUrl ?? ""} placeholder="https://g.page/r/…/review" className="mt-1 w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5" />
          <span className="mt-1 block text-xs text-stone-500">En Google Maps / Perfil de Empresa: “Pedir reseñas” → copiar link.</span>
        </label>
        <label className="block text-sm font-medium text-stone-700">Mensaje al final
          <input name="bill_footer" defaultValue={footer ?? ""} placeholder="¡Gracias por tu visita!" className="mt-1 w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5" />
        </label>
        <div className="flex items-center gap-3">
          <button disabled={pending} className="rounded-xl bg-red-600 px-5 py-2.5 font-semibold text-white disabled:opacity-60">Guardar</button>
          {msg && <span className="text-sm text-stone-600">{msg}</span>}
        </div>
      </form>
    </section>
  );
}
