"use client";

import { useT } from "@/components/Lang";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { ClubList } from "@/lib/club";
import { CLUB, LEVELS, levelLabel, num, type ClubConfig, type ClubRow, type Division } from "@/lib/club-rules";
import { clp } from "@/lib/money";
import { adjustMember, newMemberPin, saveClubRules, type Res } from "./actions";

const DIVISIONS: { key: Division | null; label: string }[] = [{ key: null, label: "Todos" }, { key: "casaji", label: "Solo Casa Aji" }, { key: "mirchi", label: "Solo Mirchi" }, { key: "both", label: "Los dos" }];
const DIVISION: Record<Division, string> = { casaji: "Casa Aji", mirchi: "Mirchi", both: "Los dos" };
const date = (loc: string, s: string | null) => (s ? new Date(s).toLocaleDateString(loc, { timeZone: "America/Santiago", day: "numeric", month: "short", year: "numeric" }) : "—");
const field = "rounded-xl border border-stone-300 bg-card px-3 py-2.5 text-sm";

export function ClubAdmin({ data, search, division, canEditRules, canAdjust }: { data: ClubList; search: string; division: Division | null; canEditRules: boolean; canAdjust: boolean }) {
  const tr = useT();
  const router = useRouter();
  const [q, setQ] = useState(search);
  const [open, setOpen] = useState<string | null>(null);
  const [rules, setRules] = useState(false);
  const go = (text: string, d: Division | null) => { const p = new URLSearchParams(); if (text.trim()) p.set("q", text.trim()); if (d) p.set("de", d); router.push(`/clientes/club${p.size ? `?${p}` : ""}`); };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {DIVISIONS.map((d) => (
          <button key={d.label} onClick={() => go(q, d.key)} aria-pressed={division === d.key}
            className={`rounded-full border px-4 py-2 text-sm font-semibold ${division === d.key ? "border-brand bg-brand text-black" : "border-stone-200 bg-card text-stone-700"}`}>{tr(d.label)} <span className="opacity-60">{data.counts[d.key ?? "all"]}</span></button>
        ))}
        {canEditRules && <button onClick={() => setRules((v) => !v)} aria-expanded={rules} className="ml-auto rounded-xl border border-stone-300 bg-card px-4 py-2.5 text-sm font-semibold text-stone-700">{tr("Reglas y premios")}</button>}
      </div>
      {rules && <Rules config={data.config} />}
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); go(q, division); }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Buscar socio por nombre, teléfono o código")} className={`w-full max-w-md ${field}`} />
        <button className="rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-semibold text-black hover:bg-stone-800">{tr("Buscar")}</button>
      </form>
      <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-stone-200 bg-stone-50 text-xs uppercase text-stone-500">
            <tr><th className="px-3 py-2">{tr("Socio")}</th><th className="px-3 py-2">{tr("Compra en")}</th><th className="px-3 py-2">{tr("Nivel")}</th><th className="px-3 py-2 text-right">{CLUB.points}</th><th className="px-3 py-2 text-right">{tr("Casa Aji")}</th><th className="px-3 py-2 text-right">{tr("Mirchi")}</th><th className="px-3 py-2">{tr("Última compra")}</th><th className="px-3 py-2">{tr("Socio desde")}</th><th /></tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {data.rows.map((m) => <Member key={m.id} m={m} open={open === m.id} toggle={() => setOpen(open === m.id ? null : m.id)} canAdjust={canAdjust} />)}
            {!data.rows.length && <tr><td colSpan={9} className="px-3 py-8 text-center text-stone-500">{search || division ? tr("Ningún socio coincide.") : tr("Todavía no hay socios. Se inscriben en la web o al pagar en el local.")}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const Note = ({ r }: { r: Res | null }) => { const tr = useT(); return r && <p role="status" className={`rounded-lg px-3 py-2 text-sm ${r.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"}`}>{r.ok ? tr(r.message) : tr(r.error)}</p>; };

function Member({ m, open, toggle, canAdjust }: { m: ClubRow; open: boolean; toggle: () => void; canAdjust: boolean }) {
  const tr = useT();
  const [points, setPoints] = useState("");
  const [note, setNote] = useState("");
  const [res, setRes] = useState<Res | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <tr className="align-top">
        <td className="px-3 py-2"><span className="block font-medium text-stone-900">{m.name}</span><a href={`tel:+${m.phone}`} className="text-stone-500 hover:underline">+{m.phone}</a>{m.email && <span className="block break-all text-stone-500">{m.email}</span>}</td>
        <td className="px-3 py-2 text-stone-700">{tr(DIVISION[m.division])}</td>
        <td className="px-3 py-2 text-stone-700">{tr(levelLabel(m.level))}</td>
        <td className="px-3 py-2 text-right font-bold tabular-nums text-brand">{num(m.points)}</td>
        <td className="px-3 py-2 text-right tabular-nums">{m.spent.casaji ? clp(m.spent.casaji) : "—"}</td>
        <td className="px-3 py-2 text-right tabular-nums">{m.spent.mirchi ? clp(m.spent.mirchi) : "—"}</td>
        <td className="whitespace-nowrap px-3 py-2 text-stone-600">{date(tr.locale, m.lastAt)}</td>
        <td className="whitespace-nowrap px-3 py-2 text-stone-600">{date(tr.locale, m.since)}</td>
        <td className="px-3 py-2 text-right"><button onClick={toggle} aria-expanded={open} className="rounded-lg border border-stone-300 px-3 py-1.5 font-semibold text-stone-700">{tr("Editar")}</button></td>
      </tr>
      {open && (
        <tr><td colSpan={9} className="space-y-3 bg-stone-50 px-3 py-4">
          <div className="flex flex-wrap items-center gap-2">
            {canAdjust && <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await adjustMember(m.id, Number(points), note); setRes(r); if (r.ok) { setPoints(""); setNote(""); } }); }}>
              <input required type="number" step="1" placeholder="+100 o -50" aria-label={tr("Sumar o restar {0}", CLUB.points)} value={points} onChange={(e) => setPoints(e.target.value)} className={`w-32 ${field}`} />
              <input required placeholder={tr("Motivo")} aria-label={tr("Motivo")} value={note} onChange={(e) => setNote(e.target.value)} className={field} />
              <button disabled={pending} className="rounded-xl bg-brand px-4 py-2.5 text-sm font-bold text-black disabled:opacity-60">{tr("Ajustar {0}", CLUB.points)}</button>
            </form>}
            <button disabled={pending} onClick={() => start(async () => setRes(await newMemberPin(m.id)))} className="rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700">{tr("Dar un PIN nuevo")}</button>
          </div>
          <Note r={res} />
        </td></tr>
      )}
    </>
  );
}

function Rules({ config }: { config: ClubConfig }) {
  const tr = useT();
  const [c, setC] = useState(config);
  const [res, setRes] = useState<Res | null>(null);
  const [pending, start] = useTransition();
  const n = (v: string) => Number(v.replace(/\D/g, "")) || 0;
  const label = "mb-1 block text-sm font-semibold text-stone-700";
  const reward = (i: number, x: Partial<ClubConfig["rewards"][number]>) => setC({ ...c, rewards: c.rewards.map((r, k) => (k === i ? { ...r, ...x } : r)) });
  return (
    <form className="space-y-5 rounded-2xl border border-stone-200 bg-card p-5" onSubmit={(e) => { e.preventDefault(); start(async () => setRes(await saveClubRules(c))); }}>
      <p className="text-sm text-stone-600">{tr("Estas reglas valen para Casa Aji y Mirchi.")}</p>
      <label className="flex items-center gap-3 font-semibold text-stone-900"><input type="checkbox" checked={c.on} onChange={(e) => setC({ ...c, on: e.target.checked })} className="h-5 w-5" />{tr("Abierto: se pueden inscribir en la web")}</label>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div><label className={label} htmlFor="r1">{tr("{0} por cada $1.000", CLUB.points)}</label><input id="r1" inputMode="numeric" value={c.rate || ""} onChange={(e) => setC({ ...c, rate: n(e.target.value) })} className={`w-full ${field}`} /></div>
        <div><label className={label} htmlFor="r2">{tr("Nivel Medio desde")}</label><input id="r2" inputMode="numeric" value={c.medio || ""} onChange={(e) => setC({ ...c, medio: n(e.target.value) })} className={`w-full ${field}`} /></div>
        <div><label className={label} htmlFor="r3">{tr("Nivel {0} desde", tr(levelLabel("picante")))}</label><input id="r3" inputMode="numeric" value={c.picante || ""} onChange={(e) => setC({ ...c, picante: n(e.target.value) })} className={`w-full ${field}`} /></div>
        <div><label className={label} htmlFor="r4">{tr("Dobles en el cumpleaños")}</label><select id="r4" value={c.birthday ?? ""} onChange={(e) => setC({ ...c, birthday: (e.target.value || null) as ClubConfig["birthday"] })} className={`w-full ${field}`}><option value="">{tr("Nunca")}</option>{LEVELS.map((l) => <option key={l.key} value={l.key}>{tr("Desde {0}", tr(l.label))}</option>)}</select></div>
      </div>
      <fieldset className="space-y-2">
        <legend className="mb-2 font-semibold text-stone-900">{tr("Regalo de bienvenida")}</legend>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-sm text-stone-700"><input type="checkbox" checked={c.gift.on} onChange={(e) => setC({ ...c, gift: { ...c.gift, on: e.target.checked } })} className="h-5 w-5" />{tr("Activado")}</label>
          <input aria-label={tr("Nombre del regalo")} value={c.gift.name} onChange={(e) => setC({ ...c, gift: { ...c.gift, name: e.target.value } })} className={field} />
          <label className="flex items-center gap-2 text-sm text-stone-600">{tr("Descuenta $")}<input inputMode="numeric" aria-label={tr("Valor del regalo")} value={c.gift.value || ""} onChange={(e) => setC({ ...c, gift: { ...c.gift, value: n(e.target.value) } })} className={`w-28 ${field}`} /></label>
        </div>
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="mb-2 font-semibold text-stone-900">{tr("Premios")}</legend>
        <p className="text-sm text-stone-500">{tr("Al canjear, el valor se descuenta de la cuenta.")}</p>
        {c.rewards.map((r, i) => (
          <div key={r.id} className="flex flex-wrap items-center gap-2">
            <input required aria-label={tr("Premio")} placeholder={tr("Ej: Naan gratis")} value={r.name} onChange={(e) => reward(i, { name: e.target.value })} className={field} />
            <label className="flex items-center gap-2 text-sm text-stone-600"><input required inputMode="numeric" aria-label={tr("Cuesta en {0}", CLUB.points)} value={r.points || ""} onChange={(e) => reward(i, { points: n(e.target.value) })} className={`w-24 ${field}`} />{CLUB.points}</label>
            <label className="flex items-center gap-2 text-sm text-stone-600">{tr("Descuenta $")}<input required inputMode="numeric" aria-label={tr("Valor del premio")} value={r.value || ""} onChange={(e) => reward(i, { value: n(e.target.value) })} className={`w-28 ${field}`} /></label>
            <button type="button" onClick={() => setC({ ...c, rewards: c.rewards.filter((x) => x !== r) })} className="px-2 py-2 text-sm text-red-600">{tr("Eliminar")}</button>
          </div>
        ))}
        <button type="button" onClick={() => setC({ ...c, rewards: [...c.rewards, { id: `r${Date.now()}`, name: "", points: 0, value: 0 }] })} className="rounded-xl border border-dashed border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700">{tr("+ Agregar premio")}</button>
      </fieldset>
      <div className="flex flex-wrap items-center gap-3"><button disabled={pending} className="rounded-xl bg-brand px-5 py-2.5 font-bold text-black disabled:opacity-60">{pending ? tr("Guardando…") : tr("Guardar reglas")}</button><Note r={res} /></div>
    </form>
  );
}
