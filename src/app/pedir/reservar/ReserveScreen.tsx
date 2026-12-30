"use client";

import { useT } from "@/components/Lang";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import { OCCASIONS, longDay, people, shortDay, type Slot } from "@/lib/reserva-rules";
import { toHHMM } from "@/lib/schedule";
import { AccountBox } from "../AccountBox";
import { myReservaTokens, rememberReserva } from "../browser-store";
import { makeReserva, myReservas, reservaDays, reservaTimes, type ReservaDays } from "../reserva-actions";

const field = "w-full border border-stone-300 bg-card px-3.5 py-3 text-base text-stone-900 placeholder:text-stone-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30";
const label = "mb-1.5 block text-sm font-semibold text-stone-700";
const chip = (on: boolean) => `border font-semibold transition-colors ${on ? "border-brand bg-brand text-black" : "border-stone-300 bg-card text-stone-900 hover:border-brand"}`;

export function ReserveScreen({ data: first, phone }: { data: ReservaDays; phone: string }) {
  const tr = useT();
  const router = useRouter();
  const [data, setData] = useState(first);
  const [party, setParty] = useState(2);
  const [day, setDay] = useState(first.days.find((d) => d.open)?.day ?? "");
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [minute, setMinute] = useState<number | null>(null);
  const [f, setF] = useState({ name: first.prefill?.name ?? "", phone: first.prefill?.phone ?? "", email: first.prefill?.email ?? "", occasion: "", note: "" });
  const [error, setError] = useState<string | null>(null);
  const [mine, setMine] = useState<Awaited<ReturnType<typeof myReservas>>>([]);
  const [pending, start] = useTransition();

  useEffect(() => { const t = myReservaTokens(); if (t.length) myReservas(t).then(setMine).catch(() => {}); }, []);
  const loadTimes = useCallback(async () => {
    if (!day) return;
    try { const s = await reservaTimes(day, party); setSlots(s); setMinute((m) => (s.some((x) => x.minute === m && x.free) ? m : null)); }
    catch { setSlots([]); setError(tr("No hay conexión. Intenta de nuevo.")); }
  }, [day, party, tr]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the answer arrives later
  useEffect(() => { void loadTimes(); }, [loadTimes]);
  // Signed in with Google: fills in what is still empty
  const account = useCallback(async () => {
    const d = await reservaDays().catch(() => null);
    if (!d) return;
    setData(d);
    if (d.prefill) setF((x) => ({ ...x, name: x.name || d.prefill!.name, phone: x.phone || d.prefill!.phone, email: x.email || d.prefill!.email }));
  }, []);

  const call = phone && <a href={`tel:${phone.replace(/[^\d+]/g, "")}`} className="font-semibold text-brand underline">{phone}</a>;
  if (!data.on || !data.days.some((d) => d.open)) return <p className="text-lg text-stone-700">{tr("Por ahora no tomamos reservas por la web.")}{" "}{call && <>{tr("Llámanos al")}{" "}{call}.</>}</p>;
  const big = party > 8;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  return (
    <div className="space-y-9">
      {mine.map((r) => (
        <Link key={r.token} href={`/pedir/reservar/${r.token}`} className="flex items-center justify-between gap-3 border border-brand bg-brand/10 p-4 text-brand">
          <span className="font-semibold">{tr("Tu reserva: {0}, {1}, {2}", longDay(r.day, tr.locale), toHHMM(r.minute), tr(people(r.party)))}</span><span className="shrink-0 underline">{tr("Ver")}</span>
        </Link>
      ))}
      {data.before && <p className="whitespace-pre-line text-stone-700">{data.before}</p>}

      <section aria-labelledby="r-party">
        <h2 id="r-party" className="mb-3 text-lg font-semibold text-stone-900">{tr("¿Cuántos vienen?")}</h2>
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: Math.min(8, data.maxParty) }, (_, i) => i + 1).map((n) => (
            <button key={n} type="button" aria-pressed={party === n} aria-label={tr(people(n))} onClick={() => setParty(n)} className={`h-12 w-12 ${chip(party === n)}`}>{n}</button>
          ))}
          {data.maxParty > 8 && (
            <select aria-label={tr("Más personas")} value={big ? party : ""} onChange={(e) => e.target.value && setParty(Number(e.target.value))} className={`h-12 px-3 ${chip(big)}`}>
              <option value="">{tr("Más")}</option>{Array.from({ length: data.maxParty - 8 }, (_, i) => i + 9).map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          )}
        </div>
        {data.maxParty < 200 && call && <p className="mt-3 text-sm text-stone-600">{tr("¿Son más de {0}? Llámanos al", data.maxParty)}{" "}{call}.</p>}
      </section>

      <section aria-labelledby="r-day">
        <h2 id="r-day" className="mb-3 text-lg font-semibold text-stone-900">{tr("¿Qué día?")}</h2>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2">
          {data.days.map(({ day: d, open }) => {
            const s = shortDay(d, tr.locale);
            return (
              <button key={d} type="button" disabled={!open} aria-pressed={day === d} aria-label={open ? longDay(d, tr.locale) : tr("{0}, cerrado", longDay(d, tr.locale))} onClick={() => { setDay(d); setSlots(null); }}
                className={`flex w-16 shrink-0 flex-col items-center py-2.5 leading-tight ${chip(day === d)} disabled:border-stone-200 disabled:text-stone-400 disabled:line-through`}>
                <span className="text-xs">{s.weekday}</span><span className="text-xl font-bold">{s.day}</span><span className="text-xs">{s.month}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="r-time">
        <h2 id="r-time" className="mb-3 text-lg font-semibold text-stone-900">{tr("¿A qué hora?")}</h2>
        {!slots ? <p className="text-stone-500">{tr("Buscando mesas…")}</p> : slots.some((s) => s.free) ? (
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
            {slots.map((s) => <button key={s.minute} type="button" disabled={!s.free} aria-pressed={minute === s.minute} onClick={() => { setMinute(s.minute); setError(null); }}
              className={`h-12 ${chip(minute === s.minute)} disabled:border-stone-200 disabled:text-stone-400 disabled:line-through`}>{toHHMM(s.minute)}</button>)}
          </div>
        ) : <p className="text-stone-700">{tr("No quedan mesas para {0} ese día. Prueba con otro.", tr(people(party)))}</p>}
      </section>

      {minute != null && (
        <form className="space-y-4 border-t border-stone-200 pt-8" onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await makeReserva({ day, minute, party, ...f }).catch(() => ({ ok: false as const, error: tr("No hay conexión. Intenta de nuevo.") }));
            if (r.ok) { rememberReserva(r.token); router.push(`/pedir/reservar/${r.token}`); } else { setError(r.error); await loadTimes(); }
          });
        }}>
          <p className="text-xl font-semibold text-brand">{longDay(day, tr.locale)}, {toHHMM(minute)}, {tr(people(party))}</p>
          <AccountBox text={tr("Llena tus datos con tu cuenta de Google.")} onChange={account} />
          <div><label htmlFor="rname" className={label}>{tr("Nombre")}</label><input id="rname" required maxLength={120} autoComplete="name" value={f.name} onChange={set("name")} className={field} /></div>
          <div><label htmlFor="rphone" className={label}>{tr("Teléfono")}</label><input id="rphone" required type="tel" autoComplete="tel" placeholder="+56 9 1234 5678" value={f.phone} onChange={set("phone")} className={field} /></div>
          <div><label htmlFor="remail" className={label}>{tr("Correo")}{" "}<span className="font-normal text-stone-500">{tr("(opcional)")}</span></label><input id="remail" type="email" autoComplete="email" value={f.email} onChange={set("email")} className={field} /></div>
          <div><label htmlFor="rocc" className={label}>{tr("¿Celebran algo?")}{" "}<span className="font-normal text-stone-500">{tr("(opcional)")}</span></label><select id="rocc" value={f.occasion} onChange={set("occasion")} className={field}><option value="">{tr("No")}</option>{OCCASIONS.map((o) => <option key={o} value={o}>{tr(o)}</option>)}</select></div>
          <div><label htmlFor="rnote" className={label}>{tr("¿Algo que debamos saber?")}{" "}<span className="font-normal text-stone-500">{tr("(opcional)")}</span></label><textarea id="rnote" rows={2} maxLength={500} placeholder={tr("Ej: silla para bebé, alergias")} value={f.note} onChange={set("note")} className={field} /></div>
          {data.confirmFrom > 0 && party >= data.confirmFrom && <p className="text-sm text-stone-600">{tr("El restaurante debe confirmar esta reserva. Te avisaremos.")}</p>}
          <button disabled={pending} className="btn btn-main w-full disabled:opacity-60">{pending ? tr("Reservando…") : tr("Reservar mesa")}</button>
          <p className="text-center text-xs text-stone-500">{tr("Usamos tus datos solo para tu reserva.")}{" "}<Link href="/privacidad" className="underline">{tr("Política de privacidad")}</Link></p>
        </form>
      )}
      {error && <p role="alert" className="bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{tr(error)}</p>}
    </div>
  );
}
