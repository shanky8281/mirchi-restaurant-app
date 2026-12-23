"use client";

import { useT } from "@/components/Lang";
import { useEffect, useState, useTransition } from "react";
import { Icon } from "@/components/Icon";
import { CLUB, levelLabel, pts, type ClubConfig, type ClubMember } from "@/lib/club-rules";
import { clp } from "@/lib/money";
import { addMemberToTab, joinFromTab, redeemOnTab, removeMemberFromTab, tabMember } from "./club-actions";

const field = "w-full rounded-lg border border-stone-300 px-3 py-2.5 text-sm";

/** The club on a bill: who the member is, and the prizes they can use. Points are added by themselves when it closes. */
export function ClubBox({ tabId, memberId, name, used, canRedeem }: { tabId: string; memberId: string | null; name: string | null; /** Prizes on this bill: changes after each one, to read the balance again. */ used: number; canRedeem: boolean }) {
  const tr = useT();
  const [text, setText] = useState("");
  const [form, setForm] = useState<null | { name: string; phone: string; birth: string; marketing: boolean }>(null);
  const [info, setInfo] = useState<{ member: ClubMember; config: ClubConfig } | null>(null);
  const [pin, setPin] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => {
    if (!memberId) return;
    let on = true;
    tabMember(tabId).then((r) => { if (on) { if (r.ok) setInfo(r); else setError(r.error); } }).catch(() => {});
    return () => { on = false; };
  }, [tabId, memberId, used]);
  const run = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>, done?: () => void) => start(async () => {
    setError(null);
    const r = await fn().catch(() => ({ ok: false as const, error: tr("No hay conexión.") }));
    if (r.ok) done?.(); else setError(r.error);
  });
  const m = memberId && info?.member.id === memberId ? info.member : null;
  const prizes = m && info ? [...(m.gift ? [{ id: "gift", points: 0, ...info.config.gift }] : []), ...info.config.rewards] : [];

  return (
    <div className="space-y-2 border-t border-stone-100 px-4 py-3 text-sm">
      {memberId ? (
        <>
          <div className="flex items-center justify-between gap-2">
            <p className="min-w-0"><span className="flex items-center gap-2 font-semibold text-brand"><Icon name="star" className="h-4 w-4" />{CLUB.name}</span>
              <span className="block truncate text-stone-900">{name}{m && <span className="text-stone-600"> · {tr(levelLabel(m.level))} · {pts(m.points)}</span>}</span></p>
            <button disabled={pending} onClick={() => run(() => removeMemberFromTab(tabId))} className="shrink-0 text-xs text-stone-500 underline">{tr("quitar")}</button>
          </div>
          {pin && <p className="rounded-lg bg-brand/10 p-3 text-stone-900">{tr("Dile su PIN para entrar en la web:")}{" "}<b className="font-mono text-lg text-brand">{pin}</b></p>}
          {canRedeem && prizes.length > 0 && (
            <ul className="space-y-1.5">
              {prizes.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-2"><span className="min-w-0 truncate text-stone-700">{r.name} (−{clp(r.value)})</span>
                  <button disabled={pending || !m || m.points < r.points} onClick={() => run(() => redeemOnTab(tabId, r.id))}
                    className="shrink-0 rounded-lg bg-brand px-3 py-1.5 text-xs font-bold text-black disabled:bg-stone-200 disabled:text-stone-500">{r.points ? tr("Canjear {0}", pts(r.points)) : tr("Usar regalo")}</button></li>
              ))}
            </ul>
          )}
        </>
      ) : form ? (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); run(async () => {
          const d = /^(\d{1,2})[/-](\d{1,2})$/.exec(form.birth.trim());
          if (form.birth.trim() && !d) return { ok: false, error: tr("El cumpleaños va como día/mes, por ejemplo 5/11.") };
          const r = await joinFromTab(tabId, { name: form.name, phone: form.phone, birth: d ? `${d[2].padStart(2, "0")}-${d[1].padStart(2, "0")}` : null, marketing: form.marketing });
          if (r.ok) setPin(r.pin);
          return r;
        }, () => setForm(null)); }}>
          <p className="font-semibold text-brand">{tr("Nuevo socio de {0}", CLUB.name)}</p>
          <input required aria-label={tr("Nombre")} placeholder={tr("Nombre")} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={field} />
          <div className="grid grid-cols-2 gap-2">
            <input required type="tel" aria-label={tr("Teléfono")} placeholder={tr("Teléfono")} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={field} />
            <input aria-label={tr("Cumpleaños, día y mes")} placeholder={tr("Cumple: día/mes")} value={form.birth} onChange={(e) => setForm({ ...form, birth: e.target.value })} className={field} />
          </div>
          <label className="flex items-center gap-2 text-stone-700"><input type="checkbox" checked={form.marketing} onChange={(e) => setForm({ ...form, marketing: e.target.checked })} className="h-4 w-4" />{tr("Acepta recibir promociones")}</label>
          <div className="flex gap-2">
            <button type="button" onClick={() => setForm(null)} className="rounded-lg border border-stone-300 px-3 py-2 text-stone-700">{tr("Cancelar")}</button>
            <button disabled={pending} className="flex-1 rounded-lg bg-brand py-2 font-bold text-black disabled:opacity-60">{tr("Inscribir")}</button>
          </div>
        </form>
      ) : (
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) run(() => addMemberToTab(tabId, text), () => setText("")); }}>
          <input aria-label={tr("Socio de {0}: teléfono o código", CLUB.name)} placeholder={tr("{0}: teléfono o código", CLUB.name)} value={text} onChange={(e) => setText(e.target.value)} className={`${field} min-w-0`} />
          <button disabled={pending || !text.trim()} className="shrink-0 rounded-lg bg-stone-200 px-3 font-semibold text-stone-900 disabled:opacity-50">{tr("Agregar")}</button>
          <button type="button" onClick={() => { setError(null); setForm({ name: "", phone: /\d{8}/.test(text) ? text : "", birth: "", marketing: false }); }} className="shrink-0 rounded-lg border border-stone-300 px-3 font-semibold text-stone-700">{tr("Inscribir")}</button>
        </form>
      )}
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-red-800">{tr(error)}</p>}
    </div>
  );
}
