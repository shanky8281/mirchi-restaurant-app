"use client";

import { useT } from "@/components/Lang";
import { useState, useTransition } from "react";
import type { ReservaConfig, ReservaHours } from "@/lib/reserva-rules";
import { DAY_NAMES, fromHHMM, toHHMM } from "@/lib/schedule";
import { saveReservaRules, type Res } from "./actions";

const field = "rounded-xl border border-stone-300 bg-card px-3 py-2.5 text-sm";
const label = "mb-1 block text-sm font-semibold text-stone-700";

export function ReservaRules({ config, seats, email, link }: { config: ReservaConfig; seats: number; email: boolean; link: string }) {
  const tr = useT();
  const [c, setC] = useState(config);
  const [res, setRes] = useState<Res | null>(null);
  const [pending, start] = useTransition();
  const n = (v: string) => Number(v.replace(/\D/g, "")) || 0;
  const hour = (i: number, x: Partial<ReservaHours>) => setC({ ...c, hours: c.hours.map((h, k) => (k === i ? { ...h, ...x } : h)) });
  const num = (id: keyof ReservaConfig, text: string, hint?: string) => (
    <div><label className={label} htmlFor={`rr-${id}`}>{tr(text)}</label><input id={`rr-${id}`} inputMode="numeric" value={(c[id] as number | null) || ""} placeholder={tr(hint ?? "0")} onChange={(e) => setC({ ...c, [id]: n(e.target.value) })} className={`w-full ${field}`} /></div>
  );
  return (
    <form className="space-y-6 rounded-2xl border border-stone-200 bg-card p-5" onSubmit={(e) => {
      e.preventDefault();
      if (c.hours.some((h) => h.from > h.to)) { setRes({ ok: false, error: tr("En el horario, la última llegada debe ser después de la primera.") }); return; }
      start(async () => setRes(await saveReservaRules(c)));
    }}>
      <div><label className="flex items-center gap-3 font-semibold text-stone-900"><input type="checkbox" checked={c.on} onChange={(e) => setC({ ...c, on: e.target.checked })} className="h-5 w-5" />{tr("Recibir reservas por la web")}</label>
        <p className="mt-1 break-all text-sm text-stone-600">{link}</p></div>
      <fieldset className="space-y-3">
        <legend className="mb-2 font-semibold text-stone-900">{tr("Horario para reservar")}</legend>
        {c.hours.map((h, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            {DAY_NAMES.map((d, k) => { const on = h.days.includes(k + 1); return <button key={d} type="button" aria-pressed={on} onClick={() => hour(i, { days: on ? h.days.filter((x) => x !== k + 1) : [...h.days, k + 1] })} className={`rounded-lg border px-2.5 py-2 text-sm font-semibold ${on ? "border-brand bg-brand text-black" : "border-stone-300 text-stone-600"}`}>{d}</button>; })}
            <label className="flex items-center gap-2 text-sm text-stone-600">{tr("Primera llegada")}<input required type="time" value={toHHMM(h.from)} onChange={(e) => hour(i, { from: fromHHMM(e.target.value) })} className={`${field} scheme-dark`} /></label>
            <label className="flex items-center gap-2 text-sm text-stone-600">{tr("Última llegada")}<input required type="time" value={toHHMM(h.to)} onChange={(e) => hour(i, { to: fromHHMM(e.target.value) })} className={`${field} scheme-dark`} /></label>
            <button type="button" onClick={() => setC({ ...c, hours: c.hours.filter((_, k) => k !== i) })} className="px-2 py-2 text-sm text-red-700">{tr("Eliminar")}</button>
          </div>
        ))}
        <button type="button" onClick={() => setC({ ...c, hours: [...c.hours, { days: [], from: 1140, to: 1260 }] })} className="rounded-xl border border-dashed border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700">{tr("+ Agregar horario")}</button>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {num("duration", tr("Minutos por reserva"))}
        <div><label className={label} htmlFor="rr-step">{tr("Horas disponibles cada")}</label><select id="rr-step" value={c.step} onChange={(e) => setC({ ...c, step: Number(e.target.value) })} className={`w-full ${field}`}>{[...new Set([15, 30, 45, 60, 90, 120, c.step])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{tr("{0} minutos", m)}</option>)}</select></div>
        {num("notice", tr("Reservar al menos (minutos antes)"))}
        {num("daysAhead", tr("Reservar hasta (días antes)"))}
        {num("maxParty", tr("Máximo de personas por reserva"))}
        {num("seats", tr("Asientos para reservas a la vez"), tr("Todos ({0})", seats))}
        <div><label className={label} htmlFor="rr-conf">{tr("Confirmación")}</label><select id="rr-conf" value={c.confirmFrom === 0 ? "0" : c.confirmFrom === 1 ? "1" : "n"} onChange={(e) => setC({ ...c, confirmFrom: e.target.value === "n" ? 8 : Number(e.target.value) })} className={`w-full ${field}`}><option value="0">{tr("Se confirman solas")}</option><option value="n">{tr("Grupos grandes: las confirmas tú")}</option><option value="1">{tr("Todas: las confirmas tú")}</option></select>
          {c.confirmFrom > 1 && <label className="mt-2 flex items-center gap-2 text-sm text-stone-600">{tr("Desde")}<input inputMode="numeric" value={c.confirmFrom} onChange={(e) => setC({ ...c, confirmFrom: Math.max(2, n(e.target.value)) })} className={`w-20 ${field}`} />{tr("personas")}</label>}</div>
        <div><label className={label} htmlFor="rr-rem">{tr("Recordatorio por correo")}</label><select id="rr-rem" value={c.remind} onChange={(e) => setC({ ...c, remind: Number(e.target.value) })} className={`w-full ${field}`}><option value={0}>{tr("No enviar")}</option>{[...new Set([1, 2, 3, 6, 24, ...(c.remind ? [c.remind] : [])])].sort((a, b) => a - b).map((h) => <option key={h} value={h}>{tr("{0} {1} antes", h, h === 1 ? tr("hora") : tr("horas"))}</option>)}</select></div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label className={label} htmlFor="rr-before">{tr("Mensaje antes de reservar")}</label><textarea id="rr-before" rows={2} maxLength={400} value={c.before} onChange={(e) => setC({ ...c, before: e.target.value })} className={`w-full ${field}`} /></div>
        <div><label className={label} htmlFor="rr-after">{tr("Mensaje con la reserva confirmada")}</label><textarea id="rr-after" rows={2} maxLength={400} value={c.after} onChange={(e) => setC({ ...c, after: e.target.value })} className={`w-full ${field}`} /></div>
        <div><label className={label} htmlFor="rr-mail">{tr("Avisar de cada reserva web a este correo")}</label><input id="rr-mail" type="email" value={c.notify} onChange={(e) => setC({ ...c, notify: e.target.value })} className={`w-full ${field}`} /></div>
      </div>
      {!email && <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{tr("Los correos de confirmación y recordatorio empiezan a salir cuando configures el correo en Marketing. Mientras tanto, usa el botón WhatsApp de cada reserva.")}</p>}
      <div className="flex flex-wrap items-center gap-3"><button disabled={pending} className="rounded-xl bg-brand px-5 py-2.5 font-bold text-black disabled:opacity-60">{pending ? tr("Guardando…") : tr("Guardar reglas")}</button>
        {res && <p role="status" className={`rounded-lg px-3 py-2 text-sm ${res.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"}`}>{res.ok ? tr(res.message) : tr(res.error)}</p>}</div>
    </form>
  );
}
