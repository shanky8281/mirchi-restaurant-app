"use client";

import { useT } from "@/components/Lang";
import { useState, useTransition } from "react";
import type { UberHoursSync } from "@/lib/hours";
import { dayName, rangesText, type NextOpening, type Range, type ShopHours, type SpecialDay } from "@/lib/hours-rules";
import { longDay } from "@/lib/reserva-rules";
import { fromHHMM, toHHMM } from "@/lib/schedule";
import { resendHours, saveHours, type Res } from "./actions";

const field = "rounded-xl border border-stone-300 bg-card px-3 py-2.5 text-base text-stone-900 focus:border-brand focus:outline-none";
const box = "rounded-2xl border border-stone-200 bg-card p-4 sm:p-5";
const light = "rounded-xl border border-stone-300 px-3 py-2 text-sm font-semibold text-stone-700 hover:border-brand disabled:opacity-50";
const USUAL: Range = { from: 690, to: 1320 };

export function HoursEditor({ saved, hours, now, today, holidays, webOn, uber }: {
  saved: boolean; hours: ShopHours; now: { open: boolean; next: NextOpening | null } | null; today: string; holidays: { day: string; name: string }[];
  webOn: boolean; uber: { link: "none" | "sandbox" | "production"; last: UberHoursSync | null };
}) {
  const tr = useT();
  const [h, setH] = useState(hours);
  const [dirty, setDirty] = useState(!saved);
  const [res, setRes] = useState<Res | null>(null);
  const [pending, start] = useTransition();
  const change = (x: Partial<ShopHours>) => { setH({ ...h, ...x }); setDirty(true); setRes(null); };
  const setDay = (i: number, r: Range[]) => change({ week: h.week.map((d, k) => (k === i ? r : d)) });
  const setSpecial = (i: number, x: Partial<SpecialDay>) => change({ special: h.special.map((s, k) => (k === i ? { ...s, ...x } : s)) });
  const add = (day: string, name: string) => change({ special: [...h.special, { from: day, to: day, name, ranges: [] }] });
  const left = holidays.filter((x) => !h.special.some((s) => x.day >= s.from && x.day <= s.to));
  const when = (n: NextOpening) => `${n.inDays === 0 ? tr("hoy") : n.inDays === 1 ? tr("mañana") : longDay(n.day, tr.locale)} ${tr("a las {0}", toHHMM(n.minute))}`;

  return (
    <div className="mx-auto max-w-3xl space-y-5 pb-24">
      <div>
        <h1 className="display text-[40px] leading-tight text-stone-900">{tr("Horario")}</h1>
        {now && <p className={`mt-1 font-semibold ${now.open ? "text-emerald-700" : "text-red-700"}`}>{now.open ? tr("● Abierto ahora") : `${tr("● Cerrado ahora")}${now.next ? ` · ${tr("abre")} ${when(now.next)}` : ""}`}</p>}
        {!saved && <p className="mt-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{tr("Este es el horario que tenías en Justo. Revísalo y toca Guardar: desde ese momento la tienda web abre y cierra sola con este horario.")}</p>}
      </div>

      <section className={box}>
        <h2 className="mb-3 text-lg font-bold text-stone-900">{tr("Cada semana")}</h2>
        <ul className="divide-y divide-stone-200">
          {h.week.map((ranges, i) => (
            <li key={i} className="flex flex-wrap items-start gap-x-4 gap-y-2 py-3">
              <label className="flex w-36 items-center gap-3 py-2 font-semibold text-stone-900">
                <input type="checkbox" checked={ranges.length > 0} onChange={(e) => setDay(i, e.target.checked ? [h.week.find((d) => d.length)?.[0] ?? USUAL] : [])} className="h-5 w-5 accent-brand" />{dayName(i, tr.lang)}
              </label>
              <Ranges list={ranges} onChange={(r) => setDay(i, r)} name={dayName(i, tr.lang)} />
              {ranges.length > 0 && <button type="button" className="py-2.5 text-sm font-semibold text-brand underline" onClick={() => change({ week: h.week.map((d) => (d.length ? ranges : d)) })}>{tr("Copiar a los días abiertos")}</button>}
            </li>
          ))}
        </ul>
      </section>

      <section className={box}>
        <h2 className="text-lg font-bold text-stone-900">{tr("Feriados y días especiales")}</h2>
        <p className="mt-1 text-sm text-stone-600">{tr("En estas fechas vale lo que pongas aquí en vez del horario de la semana. El nombre lo ven los clientes.")}</p>
        {left.length > 0 && <div className="mt-3 flex flex-wrap gap-2" aria-label={tr("Próximos feriados")}>
          {left.map((x) => <button key={x.day} type="button" className={light} onClick={() => add(x.day, x.name)}>+ {tr(x.name)} · {longDay(x.day, tr.locale).split(" ").filter((w) => w !== "de").slice(1).join(" ")}</button>)}
        </div>}
        <ul className="mt-4 space-y-3">
          {h.special.map((s, i) => (
            <li key={i} className="space-y-3 rounded-xl border border-stone-200 p-3">
              <div className="flex flex-wrap items-end gap-3">
                <label className="text-sm font-semibold text-stone-700">{tr("Desde")}<input type="date" required min={s.from < today ? undefined : today} value={s.from} onChange={(e) => setSpecial(i, { from: e.target.value, to: s.to === s.from || s.to < e.target.value ? e.target.value : s.to })} className={`mt-1 block ${field}`} /></label>
                <label className="text-sm font-semibold text-stone-700">{tr("Hasta")}<input type="date" required min={s.from} value={s.to} onChange={(e) => setSpecial(i, { to: e.target.value })} className={`mt-1 block ${field}`} /></label>
                <label className="min-w-40 flex-1 text-sm font-semibold text-stone-700">{tr("Nombre")}<input value={s.name} maxLength={60} placeholder={tr("Ej: Vacaciones")} onChange={(e) => setSpecial(i, { name: e.target.value })} className={`mt-1 block w-full ${field}`} /></label>
              </div>
              <div className="flex flex-wrap items-start gap-3">
                <div className="flex overflow-hidden rounded-xl border border-stone-300">
                  {[false, true].map((open) => (
                    <button key={String(open)} type="button" aria-pressed={s.ranges.length > 0 === open} onClick={() => setSpecial(i, { ranges: open ? (s.ranges.length ? s.ranges : [USUAL]) : [] })}
                      className={`px-4 py-2.5 text-sm font-semibold ${s.ranges.length > 0 === open ? "bg-brand text-black" : "text-stone-600"}`}>{open ? tr("Horario especial") : tr("Cerrado")}</button>
                  ))}
                </div>
                {s.ranges.length > 0 && <Ranges list={s.ranges} onChange={(ranges) => setSpecial(i, { ranges })} name={s.name || s.from} />}
                <button type="button" onClick={() => change({ special: h.special.filter((_, k) => k !== i) })} className="ml-auto px-2 py-2.5 text-sm font-semibold text-red-700">{tr("Eliminar")}</button>
              </div>
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => add(today, "")} className="mt-3 w-full rounded-xl border border-dashed border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700 hover:border-brand">{tr("+ Agregar otra fecha")}</button>
      </section>

      <section className={box}>
        <h2 className="mb-2 text-lg font-bold text-stone-900">{tr("Dónde se aplica")}</h2>
        <ul className="divide-y divide-stone-200 text-sm">
          <Place name={tr("Tienda web, chatbot y reservas")} state="on" label={saved ? tr("Al guardar") : tr("Desde que guardes")}
            text={webOn ? tr("Fuera de horario no se reciben pedidos y se muestra cuándo abren.") : tr("La tienda web está cerrada con su interruptor en Delivery → Tienda web, así que no abre aunque estén en horario.")} />
          <Place name="Uber Eats" state={uber.link === "none" ? "off" : uber.last && !uber.last.ok ? "error" : "on"}
            label={uber.link === "none" ? tr("Sin conectar") : uber.link === "sandbox" ? tr("Solo tienda de prueba") : tr("Al guardar")}
            text={uber.link === "production" ? "" : tr("Tu local real en Uber todavía no recibe este horario: falta que Uber apruebe la conexión. Mientras tanto cámbialo en Uber Eats Manager.")}>
            {uber.last && uber.link !== "none" && <p className={uber.last.ok ? "text-stone-600" : "text-red-700"}>{new Date(uber.last.at).toLocaleString(tr.locale, { timeZone: "America/Santiago", dateStyle: "short", timeStyle: "short" })} · {tr(uber.last.message)}</p>}
            {uber.link !== "none" && saved && <button type="button" disabled={pending || dirty} onClick={() => start(async () => setRes(await resendHours()))} className={`mt-2 ${light}`}>{tr("Enviar de nuevo")}</button>}
          </Place>
          <Place name="Rappi" state="off" label={tr("Todavía no")} text={tr("Rappi aún no entrega las claves de acceso. Cámbialo en el portal de Rappi.")} />
          <Place name="PedidosYa" state="off" label={tr("Todavía no")} text={tr("PedidosYa aún no entrega acceso. Cámbialo en el portal de PedidosYa.")} />
        </ul>
      </section>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-page p-3">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-3">
          <button type="button" disabled={pending || !dirty} onClick={() => start(async () => { const r = await saveHours(h); setRes(r); if (r.ok) setDirty(false); })}
            className="rounded-xl bg-brand px-6 py-3 font-semibold text-black disabled:opacity-50">{pending ? tr("Guardando…") : tr("Guardar horario")}</button>
          <div role="status" className="min-w-0 flex-1 whitespace-pre-line text-sm">
            {res && (res.ok ? <><p className="font-semibold text-emerald-700">✓ {tr(res.message)}</p>{res.warn && <p className="text-amber-800">{res.warn.split("\n").map((l) => tr(l)).join("\n")}</p>}</> : <p className="font-semibold text-red-700">{tr(res.error)}</p>)}
            {!res && dirty && saved && <p className="text-stone-600">{tr("Hay cambios sin guardar.")}</p>}
          </div>
        </div>
      </div>
    </div>
  );
}

/** One or more opening blocks of a day (lunch and dinner). */
function Ranges({ list, onChange, name }: { list: Range[]; onChange: (r: Range[]) => void; name: string }) {
  const tr = useT();
  if (!list.length) return <span className="py-2.5 text-stone-500">{tr("Cerrado")}</span>;
  const set = (i: number, x: Partial<Range>) => onChange(list.map((r, k) => (k === i ? { ...r, ...x } : r)));
  return (
    <div className="space-y-2">
      {list.map((r, i) => (
        <div key={i} className="flex items-center gap-2">
          <input type="time" required aria-label={tr("{0}: abre", name)} value={toHHMM(r.from)} onChange={(e) => e.target.value && set(i, { from: fromHHMM(e.target.value) })} className={field} />
          <span className="text-stone-500">{tr("a")}</span>
          <input type="time" required aria-label={tr("{0}: cierra", name)} value={toHHMM(r.to)} onChange={(e) => e.target.value && set(i, { to: fromHHMM(e.target.value) || 1440 })} className={field} />
          {i > 0
            ? <button type="button" aria-label={tr("Quitar {0}", rangesText([r]))} onClick={() => onChange(list.filter((_, k) => k !== i))} className="px-2 py-2 text-lg text-red-700">×</button>
            : list.length < 3 && list[list.length - 1].to < 1380 && <button type="button" title={tr("Agregar otro horario el mismo día")} aria-label={tr("Agregar otro horario el mismo día")} onClick={() => { const last = list[list.length - 1].to; onChange([...list, { from: last + 30, to: Math.min(1440, last + 180) }]); }} className="px-2 py-2 text-lg font-semibold text-brand">+</button>}
        </div>
      ))}
    </div>
  );
}

function Place({ name, state, label, text, children }: { name: string; state: "on" | "off" | "error"; label: string; text: string; children?: React.ReactNode }) {
  return (
    <li className="py-3">
      <p className="flex flex-wrap items-center gap-2 font-semibold text-stone-900">{name}
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${state === "on" ? "bg-emerald-100 text-emerald-800" : state === "error" ? "bg-red-100 text-red-800" : "bg-stone-200 text-stone-700"}`}>{label}</span></p>
      {text && <p className="mt-0.5 text-stone-600">{text}</p>}{children}
    </li>
  );
}
