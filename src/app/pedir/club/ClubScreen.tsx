"use client";

import { useT } from "@/components/Lang";
import Link from "next/link";
import { useCallback, useEffect, useState, useTransition } from "react";
import { QrCode } from "@/components/QrCode";
import { BRANDS } from "@/lib/brands";
import { CLUB, LEVELS, levelLabel, num, pts, type ClubConfig, type ClubMove, type Level } from "@/lib/club-rules";
import { clp } from "@/lib/money";
import { AccountBox } from "../AccountBox";
import { clubView, joinClub, leaveClubSession, loginClub, type ClubView } from "../club-actions";

const field = "w-full border border-stone-300 bg-card px-3.5 py-3 text-base text-stone-900 placeholder:text-stone-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30";
const label = "mb-1.5 block text-sm font-semibold text-stone-700";
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const Panel = ({ title, children }: { title: string; children: React.ReactNode }) => { const tr = useT(); return (
  <section className="border border-stone-200 bg-card p-5"><h2 className="display mb-4 text-2xl text-stone-900">{tr(title)}</h2>{children}</section>
); };

export function ClubScreen() {
  const tr = useT();
  const [view, setView] = useState<ClubView | { error: string } | null>(null);
  const load = useCallback(async () => setView(await clubView().catch(() => ({ error: tr("No hay conexión. Intenta de nuevo.") }))), [tr]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the answer arrives later
  useEffect(() => { void load(); }, [load]);
  if (!view) return <p className="py-10 text-center text-stone-500">{tr("Cargando…")}</p>;
  if ("error" in view) return (
    <div className="py-10 text-center"><p className="text-stone-700">{tr(view.error)}</p><button onClick={load} className="btn btn-main mt-6">{tr("Intentar de nuevo")}</button></div>
  );
  if (!view.config.on && !view.mine) return <p className="py-10 text-center text-stone-700">{tr("{0} abre muy pronto.", CLUB.name)}</p>;
  return view.mine ? <Mine view={view} mine={view.mine} reload={load} /> : <Welcome view={view} reload={load} />;
}

// ───────── Not a member yet ─────────
function Welcome({ view, reload }: { view: ClubView; reload: () => Promise<void> }) {
  const tr = useT();
  const [form, setForm] = useState<"join" | "login">("join");
  const c = view.config;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="display text-5xl text-brand sm:text-6xl">{CLUB.name}</h1>
        <p className="mt-3 text-lg text-stone-700">{tr("Un solo club para Casa Aji y Mirchi. Compra en cualquiera de los dos, en el local o por la web, y junta {0} en la misma cuenta.", CLUB.points)}</p>
      </div>
      <ul className="grid gap-px bg-stone-200 sm:grid-cols-3">
        {[
          { big: num(c.rate * 10), text: tr("{0} por cada $10.000", CLUB.points) },
          ...(c.gift.on ? [{ big: tr("Regalo"), text: tr("{0} al inscribirte", tr(c.gift.name)) }] : []),
          ...(c.birthday ? [{ big: "2×", text: tr("{0} en tu mes de cumpleaños{1}", CLUB.points, c.birthday === "suave" ? "" : tr(", desde el nivel {0}", tr(levelLabel(c.birthday)))) }] : []),
          ...(c.gift.on ? [] : [{ big: tr("Gratis"), text: tr("sin costo") }]),
        ].map((x) => <li key={x.text} className="bg-card p-4"><p className="figures text-2xl text-stone-900">{x.big}</p><p className="mt-1 text-sm text-stone-600">{tr(x.text)}</p></li>)}
      </ul>
      <AccountBox text={tr("Llena tus datos con tu cuenta de Google.")} onChange={reload} />
      <div className="border border-stone-200 bg-card">
        <div role="tablist" className="grid grid-cols-2">
          {([["join", tr("Quiero entrar")], ["login", tr("Ya soy socio")]] as const).map(([k, t]) => (
            <button key={k} role="tab" aria-selected={form === k} onClick={() => setForm(k)} className={`py-3.5 font-bold ${form === k ? "bg-brand text-black" : "text-stone-600 hover:text-stone-900"}`}>{t}</button>
          ))}
        </div>
        <div className="p-5">{form === "join" ? <Join key={view.prefill?.email} prefill={view.prefill} reload={reload} /> : <Login reload={reload} />}</div>
      </div>
      <Levels config={c} />
      <Rewards config={c} />
    </div>
  );
}

function Join({ prefill, reload }: { prefill: ClubView["prefill"]; reload: () => Promise<void> }) {
  const tr = useT();
  const [f, setF] = useState({ name: prefill?.name ?? "", phone: prefill?.phone ?? "", email: prefill?.email ?? "", day: "", month: "", pin: "", marketing: false });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <form className="space-y-4" onSubmit={(e) => {
      e.preventDefault();
      start(async () => {
        const two = (s: string) => s.padStart(2, "0");
        const r = await joinClub({ name: f.name, phone: f.phone, email: f.email, birth: f.day && f.month ? `${two(f.month)}-${two(f.day)}` : null, pin: f.pin, marketing: f.marketing });
        if (r.ok) { await reload(); window.scrollTo(0, 0); } else setError(r.error);
      });
    }}>
      <div><label htmlFor="cname" className={label}>{tr("Nombre")}</label><input id="cname" required autoComplete="name" value={f.name} onChange={set("name")} className={field} /></div>
      <div><label htmlFor="cphone" className={label}>{tr("Teléfono")}</label><input id="cphone" required type="tel" autoComplete="tel" placeholder="+56 9 1234 5678" value={f.phone} onChange={set("phone")} className={field} /></div>
      <fieldset>
        <legend className={label}>{tr("Cumpleaños")}</legend>
        <div className="grid grid-cols-[1fr_2fr] gap-2">
          <select required aria-label={tr("Día")} value={f.day} onChange={set("day")} className={field}><option value="">{tr("Día")}</option>{Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select>
          <select required aria-label={tr("Mes")} value={f.month} onChange={set("month")} className={field}><option value="">{tr("Mes")}</option>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{tr(m)}</option>)}</select>
        </div>
      </fieldset>
      <div><label htmlFor="cemail" className={label}>{tr("Correo")}{" "}<span className="font-normal text-stone-400">{tr("(opcional)")}</span></label><input id="cemail" type="email" autoComplete="email" value={f.email} onChange={set("email")} className={field} /></div>
      <div>
        <label htmlFor="cpin" className={label}>{tr("Crea un PIN de 4 números")}</label>
        <input id="cpin" required inputMode="numeric" autoComplete="new-password" type="password" pattern="\d{4}" maxLength={4} title={tr("4 números")} value={f.pin} onChange={(e) => setF({ ...f, pin: e.target.value.replace(/\D/g, "") })} className={`${field} max-w-40 tracking-[0.5em]`} />
        <p className="mt-1.5 text-xs text-stone-500">{tr("Lo usarás para entrar desde otro teléfono o computador.")}</p>
      </div>
      <label className="flex items-start gap-3 text-sm text-stone-700"><input type="checkbox" checked={f.marketing} onChange={(e) => setF({ ...f, marketing: e.target.checked })} className="mt-0.5 h-5 w-5 accent-brand" />{tr("Quiero recibir promociones de Casa Aji y Mirchi.")}</label>
      {error && <p role="alert" className="bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{tr(error)}</p>}
      <button disabled={pending} className="btn btn-main w-full disabled:opacity-60">{pending ? tr("Un segundo…") : tr("Entrar a {0}", CLUB.name)}</button>
      <p className="text-center text-xs text-stone-500">{tr("Usamos tus datos solo para el club.")}{" "}<Link href="/privacidad" className="underline">{tr("Política de privacidad")}</Link></p>
    </form>
  );
}

function Login({ reload }: { reload: () => Promise<void> }) {
  const tr = useT();
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await loginClub(phone, pin); if (r.ok) { await reload(); window.scrollTo(0, 0); } else setError(r.error); }); }}>
      <div><label htmlFor="lphone" className={label}>{tr("Teléfono")}</label><input id="lphone" required type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={field} /></div>
      <div><label htmlFor="lpin" className={label}>{tr("PIN")}</label><input id="lpin" required type="password" inputMode="numeric" autoComplete="current-password" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} className={`${field} max-w-40 tracking-[0.5em]`} /></div>
      {error && <p role="alert" className="bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{tr(error)}</p>}
      <button disabled={pending} className="btn btn-main w-full disabled:opacity-60">{pending ? tr("Un segundo…") : tr("Entrar")}</button>
      <p className="text-center text-sm text-stone-500">{tr("¿Olvidaste tu PIN? Pide uno nuevo en el local.")}</p>
    </form>
  );
}

// ───────── Member ─────────
const KIND: Record<ClubMove["kind"], string> = { earn: "Compra", redeem: "Canje", refund: "Canje devuelto", adjust: "Ajuste" };

function Mine({ view, mine, reload }: { view: ClubView; mine: NonNullable<ClubView["mine"]>; reload: () => Promise<void> }) {
  const tr = useT();
  const { member: m, moves } = mine, c = view.config;
  const [pending, start] = useTransition();
  const next = m.level === "suave" ? { level: "medio" as Level, at: c.medio } : m.level === "medio" ? { level: "picante" as Level, at: c.picante } : null;
  return (
    <div className="space-y-6">
      <section className="bg-brand p-5 text-black sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="display text-2xl">{CLUB.name}</p>
            <p className="mt-4 truncate font-semibold">{m.name}</p>
            <p className="figures mt-1 text-5xl leading-none">{num(m.points)}</p>
            <p className="mt-1 font-semibold">{m.points === 1 ? CLUB.point : CLUB.points}</p>
          </div>
          <div className="shrink-0 bg-white p-2 text-center"><QrCode value={m.code} size={112} /><p className="mt-1 font-mono text-sm font-bold tracking-wider">{m.code}</p></div>
        </div>
        <p className="mt-5 text-sm font-semibold">{tr("Nivel {0}{1}", tr(levelLabel(m.level)), next && tr(", te faltan {0} para {1}", num(next.at - m.earned), tr(levelLabel(next.level))))}</p>
        {next && <div className="mt-2 h-2 bg-black/20"><div className="h-full bg-black" style={{ width: `${Math.min(100, Math.max(2, (m.earned / next.at) * 100))}%` }} /></div>}
      </section>
      <p className="text-stone-700">{tr("En el local, muestra este código o da tu teléfono antes de pagar. En la web, las {0} se suman solas cuando recibes tu pedido.", CLUB.points)}</p>
      {m.gift && <p className="border border-brand bg-brand/10 p-4 font-semibold text-brand">{tr("Tienes un regalo: {0}. Pídelo en el local.", tr(c.gift.name))}</p>}
      <Rewards config={c} points={m.points} />
      <Panel title={tr("Movimientos")}>
        {moves.length ? (
          <ul className="divide-y divide-stone-200">
            {moves.map((v) => (
              <li key={v.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                <span className="min-w-0"><span className="block font-semibold text-stone-900">{v.kind === "redeem" || v.kind === "refund" ? `${tr(KIND[v.kind])}: ${v.note}` : tr("{0} en {1}", tr(KIND[v.kind]), BRANDS[v.brand]?.name ?? v.brand)}</span>
                  <span className="text-stone-500">{new Date(v.at).toLocaleDateString(tr.locale, { timeZone: "America/Santiago", day: "numeric", month: "long" })}{v.kind === "earn" && `, ${clp(v.amount)}`}{(v.kind === "earn" || v.kind === "adjust") && v.note ? `. ${v.note}` : ""}</span></span>
                <span className={`figures shrink-0 text-base ${v.points < 0 ? "text-stone-600" : "text-brand"}`}>{v.points > 0 ? "+" : v.points < 0 ? "−" : ""}{num(Math.abs(v.points))}</span>
              </li>
            ))}
          </ul>
        ) : <p className="text-stone-600">{tr("Tu próxima compra suma tus primeras {0}.", CLUB.points)}</p>}
      </Panel>
      <Levels config={c} level={m.level} />
      <button disabled={pending} onClick={() => start(async () => { await leaveClubSession(); await reload(); })} className="mx-auto block px-4 py-2 text-sm text-stone-500 underline">{tr("Salir del club en este equipo")}</button>
    </div>
  );
}

function Levels({ config: c, level }: { config: ClubConfig; level?: Level }) {
  const tr = useT();
  const from = { suave: 0, medio: c.medio, picante: c.picante };
  return (
    <Panel title={tr("Niveles")}>
      <ol className="space-y-2">
        {LEVELS.map((l) => (
          <li key={l.key} className={`flex items-center justify-between gap-3 border px-4 py-3 ${level === l.key ? "border-brand text-brand" : "border-stone-200 text-stone-900"}`}>
            <span><span className="display block">{tr(l.label)}</span>{c.birthday === l.key && <span className="text-sm text-stone-600">{tr("{0} dobles en tu mes de cumpleaños", CLUB.points)}</span>}</span>
            <span className="text-sm text-stone-600">{from[l.key] ? tr("desde {0}", pts(from[l.key])) : tr("al entrar")}</span>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

function Rewards({ config: c, points }: { config: ClubConfig; points?: number }) {
  const tr = useT();
  return (
    <Panel title={tr("Premios")}>
      {c.rewards.length ? (
        <>
          <ul className="divide-y divide-stone-200">
            {c.rewards.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 py-3"><span className="font-semibold text-stone-900">{tr(r.name)}</span>
                <span className={`shrink-0 text-sm font-bold ${points != null && points >= r.points ? "bg-brand px-2 py-1 text-black" : "text-stone-600"}`}>{pts(r.points)}</span></li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-stone-500">{tr("Los premios se canjean en el local, al pedir la cuenta.")}</p>
        </>
      ) : <p className="text-stone-600">{tr("Muy pronto anunciaremos los premios. Mientras tanto, sigue juntando {0}.", CLUB.points)}</p>}
    </Panel>
  );
}
