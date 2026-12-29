"use client";

import { useT } from "@/components/Lang";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { HOLDS, OCCASIONS, STATUS_LABEL, longDay, people, shortDay, openSlots, type Reserva, type ReservaBlock, type ReservaConfig, type ReservaStatus } from "@/lib/reserva-rules";
import type { ShopHours } from "@/lib/hours-rules";
import { fromHHMM, toHHMM } from "@/lib/schedule";
import { ReservaRules } from "./ReservaRules";
import { assignTables, closeDay, markReserva, openDay, saveReserva, seatReserva, seenReservas, type Res } from "./actions";

type Table = { id: string; name: string; sector: string | null; seats: number; busy: boolean };
type Brand = { name: string; link: string };
const field = "rounded-xl border border-stone-300 bg-card px-3 py-2.5 text-sm";
const label = "mb-1 block text-sm font-semibold text-stone-700";
const light = "rounded-xl border border-stone-300 bg-card px-4 py-2.5 text-sm font-semibold text-stone-700 disabled:opacity-60";
const main = "rounded-xl bg-brand px-4 py-2.5 text-sm font-bold text-black disabled:opacity-60";
const TONE: Record<ReservaStatus, string> = { pending: "bg-amber-100 text-amber-800", confirmed: "bg-emerald-100 text-emerald-800", seated: "bg-brand text-black", noshow: "bg-stone-100 text-stone-600", cancelled: "bg-red-100 text-red-800" };
const Note = ({ r }: { r: Res | null }) => { const tr = useT(); return r && <p role="status" className={`rounded-lg px-3 py-2 text-sm ${r.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"}`}>{r.ok ? tr(r.message) : tr(r.error)}</p>; };

export function ReservasBoard({ list, day, today, strip, search, blocks, tables, config, shop, seats, email, brand, canEditRules, canSeat }: {
  list: Reserva[]; day: string; today: string; strip: { day: string; n: number }[]; search: string; blocks: ReservaBlock[]; tables: Table[]; config: ReservaConfig; shop: ShopHours | null;
  /** Seats of all the tables. */ seats: number; /** Emails can be sent. */ email: boolean; brand: Brand; canEditRules: boolean; canSeat: boolean;
}) {
  const tr = useT();
  const router = useRouter();
  const [panel, setPanel] = useState<null | "new" | "rules" | "close">(null);
  const [q, setQ] = useState(search);
  const live = list.filter((r) => HOLDS.includes(r.status)), off = list.filter((r) => !HOLDS.includes(r.status));
  const toggle = (p: typeof panel) => setPanel((x) => (x === p ? null : p));
  const fresh = list.filter((r) => r.isNew).map((r) => r.id).join(",");
  // Opened on this screen: no longer new for the menu badge (it keeps its mark until the next refresh)
  useEffect(() => { if (fresh) void seenReservas(fresh.split(",")).catch(() => {}); }, [fresh]);
  const row = (r: Reserva) => <Row key={r.id} r={r} tables={tables} config={config} shop={shop} brand={brand} canSeat={canSeat} showDay={!!search} today={today} />;
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-bold text-stone-900">{tr("Reservas")}</h1>
        {canEditRules && <button onClick={() => toggle("rules")} aria-expanded={panel === "rules"} className={light}>{tr("Horario y reglas")}</button>}
        <button onClick={() => toggle("new")} aria-expanded={panel === "new"} className={main}>{tr("+ Nueva reserva")}</button>
      </div>
      {!config.on && <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{tr("Las reservas por la web están cerradas. Aquí puedes seguir anotando las del teléfono.")}</p>}
      {panel === "rules" && <ReservaRules config={config} seats={seats} email={email} link={brand.link} />}
      {panel === "new" && <ReservaForm day={day < today ? today : day} today={today} config={config} shop={shop} close={() => setPanel(null)} />}

      <div className="flex flex-wrap items-center gap-2">
        <form className="flex flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); router.push(q.trim() ? `/reservas?q=${encodeURIComponent(q.trim())}` : `/reservas?dia=${day}`); }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} aria-label={tr("Buscar reserva")} placeholder={tr("Buscar por nombre, teléfono o código")} className={`min-w-0 max-w-md flex-1 ${field}`} />
          <button className="rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-semibold text-page">{tr("Buscar")}</button>
        </form>
        <input type="date" aria-label={tr("Ir a un día")} value={day} onChange={(e) => e.target.value && router.push(`/reservas?dia=${e.target.value}`)} className={`${field}`} />
      </div>
      <nav aria-label={tr("Días")} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {strip.map(({ day: d, n }) => {
          const s = shortDay(d, tr.locale), on = d === day && !search;
          return (
            <Link key={d} prefetch={false} href={`/reservas?dia=${d}`} aria-current={on ? "page" : undefined} aria-label={`${longDay(d, tr.locale)}, ${n} ${n === 1 ? tr("reserva") : tr("reservas")}`}
              className={`flex w-[4.5rem] shrink-0 flex-col items-center rounded-xl border py-2 leading-tight ${on ? "border-brand bg-brand text-black" : "border-stone-200 bg-card text-stone-700"}`}>
              <span className="text-xs">{d === today ? tr("hoy") : s.weekday}</span><span className="figures text-xl">{s.day}</span>
              <span className={`text-xs ${on ? "" : n ? "font-semibold text-brand" : "text-stone-500"}`}>{n ? tr("{0} res.", n) : "—"}</span>
            </Link>
          );
        })}
      </nav>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="text-lg font-semibold text-stone-900">{search ? tr("Resultados para “{0}”", search) : longDay(day, tr.locale)}</h2>
        <p className="text-sm text-stone-600">{live.length} {live.length === 1 ? tr("reserva") : tr("reservas")}, {tr(people(live.reduce((n, r) => n + r.party, 0)))}</p>
        {!search && day >= today && <button onClick={() => toggle("close")} aria-expanded={panel === "close"} className="ml-auto text-sm font-semibold text-stone-600 underline">{tr("Cerrar reservas este día")}</button>}
      </div>
      {panel === "close" && !search && <CloseDay day={day} done={() => setPanel(null)} />}
      {!search && blocks.map((b) => <Block key={b.id} b={b} />)}

      {live.length ? <ul className="space-y-3">{live.map(row)}</ul> : <p className="rounded-2xl border border-stone-200 bg-card p-8 text-center text-stone-500">{search ? tr("Ninguna reserva próxima coincide.") : tr("No hay reservas para este día.")}</p>}
      {off.length > 0 && <section><h2 className="mb-3 mt-6 text-sm font-semibold text-stone-600">{tr("Canceladas y no llegaron")}</h2><ul className="space-y-3">{off.map(row)}</ul></section>}
    </>
  );
}

function Block({ b }: { b: ReservaBlock }) {
  const tr = useT();
  const [res, setRes] = useState<Res | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
      <span className="mr-auto">{tr("Web cerrada para reservas {0}{1}", b.from == null ? tr("todo el día") : tr("de {0} a {1}", toHHMM(b.from), toHHMM(b.to!)), b.reason && `: ${b.reason}`)}</span>
      <button disabled={pending} onClick={() => start(async () => setRes(await openDay(b.id)))} className="font-semibold underline">{tr("Volver a abrir")}</button><Note r={res} />
    </div>
  );
}

function CloseDay({ day, done }: { day: string; done: () => void }) {
  const tr = useT();
  const [part, setPart] = useState(false);
  const [f, setF] = useState({ from: "12:00", to: "16:00", reason: "" });
  const [res, setRes] = useState<Res | null>(null);
  const [pending, start] = useTransition();
  return (
    <form className="flex flex-wrap items-end gap-3 rounded-2xl border border-stone-200 bg-card p-4" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await closeDay(day, part ? fromHHMM(f.from) : null, part ? fromHHMM(f.to) : null, f.reason); setRes(r); if (r.ok) done(); }); }}>
      <div><label htmlFor="cp" className={label}>{tr("Cerrar")}</label><select id="cp" value={part ? "1" : ""} onChange={(e) => setPart(!!e.target.value)} className={field}><option value="">{tr("Todo el día")}</option><option value="1">{tr("Solo unas horas")}</option></select></div>
      {part && <><div><label htmlFor="cf" className={label}>{tr("Desde")}</label><input id="cf" required type="time" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} className={`${field}`} /></div>
        <div><label htmlFor="ct" className={label}>{tr("Hasta")}</label><input id="ct" required type="time" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} className={`${field}`} /></div></>}
      <div className="min-w-48 flex-1"><label htmlFor="cr" className={label}>{tr("Motivo (solo lo ve el equipo)")}</label><input id="cr" maxLength={120} placeholder={tr("Ej: evento privado")} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} className={`w-full ${field}`} /></div>
      <button disabled={pending} className={main}>{tr("Cerrar en la web")}</button><Note r={res} />
      <p className="w-full text-sm text-stone-500">{tr("Las reservas que ya existen se mantienen.")}</p>
    </form>
  );
}

function ReservaForm({ r, day, today, config, shop, close }: { r?: Reserva; day: string; today: string; config: ReservaConfig; shop: ShopHours | null; close: () => void }) {
  const tr = useT();
  const [f, setF] = useState({ day: r?.day ?? day, minute: r?.minute ?? -1, party: r?.party ?? 2, name: r?.name ?? "", phone: r?.phone ?? "", email: r?.email ?? "", occasion: r?.occasion ?? "", note: r?.note ?? "" });
  const [res, setRes] = useState<Res | null>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  // The times of the website, plus every half hour of the day for the staff
  const usual = openSlots(config, shop, f.day), times = [...new Set([...usual, ...Array.from({ length: 34 }, (_, i) => 420 + i * 30), ...(r ? [r.minute] : [])])].sort((a, b) => a - b);
  return (
    <form className="grid gap-3 rounded-2xl border border-stone-200 bg-card p-4 sm:grid-cols-2 lg:grid-cols-4" onSubmit={(e) => { e.preventDefault(); start(async () => { const x = await saveReserva(r?.id ?? null, f); setRes(x); if (x.ok) close(); }); }}>
      <div><label htmlFor="nd" className={label}>{tr("Día")}</label><input id="nd" required type="date" min={today} value={f.day} onChange={set("day")} className={`w-full ${field}`} /></div>
      <div><label htmlFor="nt" className={label}>{tr("Hora")}</label><select id="nt" required value={f.minute < 0 ? "" : f.minute} onChange={(e) => setF({ ...f, minute: Number(e.target.value) })} className={`w-full ${field}`}><option value="">{tr("Elige")}</option>{times.map((t) => <option key={t} value={t}>{toHHMM(t)}{usual.includes(t) ? "" : " " + tr("(fuera de horario)")}</option>)}</select></div>
      <div><label htmlFor="np" className={label}>{tr("Personas")}</label><input id="np" required type="number" min={1} max={200} value={f.party || ""} onChange={(e) => setF({ ...f, party: Number(e.target.value) })} className={`w-full ${field}`} /></div>
      <div><label htmlFor="nn" className={label}>{tr("Nombre")}</label><input id="nn" required maxLength={120} value={f.name} onChange={set("name")} className={`w-full ${field}`} /></div>
      <div><label htmlFor="nf" className={label}>{tr("Teléfono")}</label><input id="nf" type="tel" placeholder="+56 9 1234 5678" value={f.phone} onChange={set("phone")} className={`w-full ${field}`} /></div>
      <div><label htmlFor="ne" className={label}>{tr("Correo")}</label><input id="ne" type="email" value={f.email} onChange={set("email")} className={`w-full ${field}`} /></div>
      <div><label htmlFor="no" className={label}>{tr("Celebración")}</label><select id="no" value={f.occasion} onChange={set("occasion")} className={`w-full ${field}`}><option value="">{tr("Ninguna")}</option>{OCCASIONS.map((o) => <option key={o} value={o}>{tr(o)}</option>)}</select></div>
      <div><label htmlFor="nk" className={label}>{tr("Nota")}</label><input id="nk" maxLength={500} value={f.note} onChange={set("note")} className={`w-full ${field}`} /></div>
      <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-4"><button disabled={pending} className={main}>{pending ? tr("Guardando…") : r ? tr("Guardar cambios") : tr("Guardar reserva")}</button><button type="button" onClick={close} className={light}>{tr("Cerrar")}</button><Note r={res} /></div>
    </form>
  );
}

function Row({ r, tables, config, shop, brand, canSeat, showDay, today }: { r: Reserva; tables: Table[]; config: ReservaConfig; shop: ShopHours | null; brand: Brand; canSeat: boolean; showDay: boolean; today: string }) {
  const tr = useT();
  const [open, setOpen] = useState<null | "tables" | "edit" | "cancel">(null);
  const [pick, setPick] = useState(r.tables);
  const [res, setRes] = useState<Res | null>(null);
  const [pending, start] = useTransition();
  const run = (f: () => Promise<Res>, after?: () => void) => start(async () => { const x = await f(); setRes(x.ok ? null : x); if (x.ok) after?.(); });
  const active = r.status === "pending" || r.status === "confirmed";
  const names = tables.filter((t) => r.tables.includes(t.id)).map((t) => t.name);
  const seats = tables.filter((t) => pick.includes(t.id)).reduce((n, t) => n + t.seats, 0);
  const wa = r.phone.replace(/\D/g, "");
  const text = r.status === "cancelled" ? `Hola ${r.name}, tu reserva en ${brand.name} para el ${longDay(r.day)} a las ${toHHMM(r.minute)} quedó cancelada.`
    : r.status === "pending" ? `Hola ${r.name}, recibimos tu reserva en ${brand.name} para el ${longDay(r.day)} a las ${toHHMM(r.minute)}, ${people(r.party)}.`
    : `Hola ${r.name}, te esperamos en ${brand.name} el ${longDay(r.day)} a las ${toHHMM(r.minute)}, ${people(r.party)}. Tu reserva: ${brand.link}/${r.token}`;
  return (
    <li className={`rounded-2xl border bg-card p-4 ${r.isNew && active ? "border-brand" : "border-stone-200"}`}>
      <div className="flex flex-wrap items-start gap-x-5 gap-y-3">
        <div className="w-20 shrink-0"><p className="figures text-2xl leading-none text-brand">{toHHMM(r.minute)}</p>{showDay && <p className="mt-1 text-xs text-stone-600">{longDay(r.day, tr.locale)}</p>}</div>
        <div className="min-w-0 flex-1 basis-56">
          <p className="flex flex-wrap items-center gap-2 text-lg font-semibold text-stone-900">{r.name}<span className="text-base text-stone-600">{tr(people(r.party))}</span></p>
          <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-stone-600">
            {r.phone && <a href={`tel:${r.phone}`} className="hover:text-brand hover:underline">{r.phone}</a>}
            {wa && <a href={`https://wa.me/${wa}?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener" className="font-semibold text-brand underline">{tr("WhatsApp")}</a>}
            {r.email && <span className="break-all">{r.email}</span>}
            <span>{r.source === "web" ? tr("Por la web") : tr("Anotada por el equipo")}, {r.code}</span>
          </p>
          {(r.occasion || r.note) && <p className="mt-2 text-sm text-stone-900">{[r.occasion, r.note].filter(Boolean).join(". ")}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {r.isNew && active && <span className="rounded-full bg-stone-900 px-3 py-1 text-xs font-bold text-page">{tr("Nueva")}</span>}
          <span className={`rounded-full px-3 py-1 text-xs font-bold ${TONE[r.status]}`}>{r.cancelledBy === "cliente" ? tr("Canceló el cliente") : tr(STATUS_LABEL[r.status])}</span>
          {names.length > 0 && <span className="rounded-full border border-stone-300 px-3 py-1 text-xs font-bold text-stone-900">{tr("Mesa {0}", names.join(", "))}</span>}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {r.status === "pending" && <button disabled={pending} onClick={() => run(() => markReserva(r.id, "confirmed"))} className={main}>{tr("Confirmar")}</button>}
        {active && canSeat && r.day === today && names.length > 0 && <button disabled={pending} onClick={() => run(() => seatReserva(r.id))} className={r.status === "pending" ? light : main}>{tr("Llegaron, abrir mesa")}</button>}
        {active && <button onClick={() => { setPick(r.tables); setOpen(open === "tables" ? null : "tables"); }} aria-expanded={open === "tables"} className={light}>{names.length ? tr("Cambiar mesa") : tr("Elegir mesa")}</button>}
        {active && <button onClick={() => setOpen(open === "edit" ? null : "edit")} aria-expanded={open === "edit"} className={light}>{tr("Editar")}</button>}
        {active && r.day <= today && <button disabled={pending} onClick={() => run(() => markReserva(r.id, "noshow"))} className={light}>{tr("No llegó")}</button>}
        {active && <button onClick={() => setOpen(open === "cancel" ? null : "cancel")} aria-expanded={open === "cancel"} className="px-3 py-2.5 text-sm font-semibold text-red-700">{tr("Cancelar reserva")}</button>}
        {r.status === "seated" && r.tabId && <Link prefetch={false} href={`/cuenta/${r.tabId}`} className={light}>{tr("Ver cuenta")}</Link>}
        {(r.status === "noshow" || r.status === "cancelled") && r.day >= today && <button disabled={pending} onClick={() => run(() => markReserva(r.id, "confirmed"))} className={light}>{tr("Volver a activar")}</button>}
        <Note r={res} />
      </div>
      {open === "cancel" && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-900"><span className="mr-auto">{tr("¿Cancelar la reserva de {0}?", r.name)}</span>
          <button disabled={pending} onClick={() => run(() => markReserva(r.id, "cancelled"), () => setOpen(null))} className="rounded-xl bg-red-600 px-4 py-2.5 font-bold text-white">{tr("Sí, cancelar")}</button><button onClick={() => setOpen(null)} className={light}>{tr("No")}</button></div>
      )}
      {open === "tables" && (
        <div className="mt-3 space-y-3 rounded-xl border border-stone-200 p-3">
          <div className="flex flex-wrap gap-2">
            {tables.map((t) => {
              const on = pick.includes(t.id);
              return <button key={t.id} type="button" aria-pressed={on} onClick={() => setPick(on ? pick.filter((x) => x !== t.id) : [...pick, t.id])}
                className={`min-w-16 rounded-xl border px-3 py-2 text-left ${on ? "border-brand bg-brand text-black" : "border-stone-300 text-stone-900"}`}><span className="figures block text-lg leading-tight">{t.name}</span><span className="block text-xs opacity-80">{tr("{0} pers.{1}", t.seats, t.busy && r.day === today ? tr(", ocupada") : "")}</span></button>;
            })}
          </div>
          <div className="flex flex-wrap items-center gap-3"><button disabled={pending} onClick={() => run(() => assignTables(r.id, pick), () => setOpen(null))} className={main}>{tr("Guardar mesa")}</button>
            <span className={`text-sm ${pick.length && seats < r.party ? "text-amber-800" : "text-stone-600"}`}>{pick.length ? tr("{0} asientos para {1}", seats, tr(people(r.party))) : tr("Puedes juntar varias mesas")}</span></div>
        </div>
      )}
      {open === "edit" && <div className="mt-3"><ReservaForm r={r} day={r.day} today={today} config={config} shop={shop} close={() => setOpen(null)} /></div>}
    </li>
  );
}
