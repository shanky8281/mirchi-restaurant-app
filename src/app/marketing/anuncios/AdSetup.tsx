"use client";

import { useT } from "@/components/Lang";
import { useState, useTransition } from "react";
import type { AdIds } from "@/lib/ads";
import { box, btn } from "../ui";
import { saveAdIds } from "./actions";

const input = "mt-1 w-full rounded-xl border border-stone-300 bg-card px-3 py-2.5 font-mono text-sm";
const FIELDS: { key: keyof AdIds; label: string; placeholder: string }[] = [
  { key: "pixel", label: "Meta: ID del píxel", placeholder: "123456789012345" },
  { key: "ga", label: "Google Analytics: ID de medición", placeholder: "G-XXXXXXXXXX" },
  { key: "aw", label: "Google Ads: ID de conversión", placeholder: "AW-123456789" },
  { key: "awLabel", label: "Google Ads: etiqueta de conversión", placeholder: "AbCdEfGh123" },
];

export function AdSetup({ ids, storeUrl, brand }: { ids: AdIds; storeUrl: string; brand: string }) {
  const tr = useT();
  const [v, setV] = useState(ids);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => { const r = await saveAdIds(v); setMsg(r.ok ? { ok: true, text: tr("Guardado.") } : { ok: false, text: r.error }); });
  };
  const links = [
    { name: tr("Instagram y Facebook"), help: tr("Meta escribe solo el nombre de la campaña y del anuncio."), url: `${storeUrl}?utm_source=meta&utm_medium=paid&utm_campaign={{campaign.name}}&utm_content={{ad.name}}` },
    { name: tr("Google"), help: tr("Cambia comida-delivery por el nombre de tu campaña, sin espacios."), url: `${storeUrl}?utm_source=google&utm_medium=cpc&utm_campaign=${brand}-comida-delivery` },
  ];
  const copy = (t: string) => { navigator.clipboard?.writeText(t); setCopied(t); setTimeout(() => setCopied(null), 1500); };
  return (
    <>
      <section className={box}>
        <h2 className="font-semibold text-stone-900">{tr("Enlaces para tus anuncios")}</h2>
        <p className="mt-1 text-sm text-stone-500">{tr("Usa estos enlaces en los anuncios. Así cada pedido queda con su campaña.")}</p>
        <ul className="mt-3 space-y-3">
          {links.map((l) => (
            <li key={l.name}>
              <label className="block text-sm font-medium text-stone-700">{l.name}
                <span className="flex gap-2">
                  <input readOnly value={l.url} onFocus={(e) => e.target.select()} className={input} />
                  <button type="button" onClick={() => copy(l.url)} className={`${btn} mt-1 shrink-0 border border-stone-300 text-stone-700`}>{copied === l.url ? tr("Copiado") : tr("Copiar")}</button>
                </span>
              </label>
              <p className="mt-1 text-xs text-stone-500">{tr(l.help)}</p>
            </li>
          ))}
        </ul>
      </section>
      <form onSubmit={save} className={box}>
        <h2 className="font-semibold text-stone-900">{tr("Conexión con Google y Meta")}</h2>
        <p className="mt-1 text-sm text-stone-500">{tr("Con estos ID, Google y Meta saben qué anuncios traen compras y los muestran a gente parecida. La tienda le pide permiso al cliente antes de usarlos. Déjalos vacíos para apagarlo.")}</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {FIELDS.map((f) => (
            <label key={f.key} className="block text-sm font-medium text-stone-700">{tr(f.label)}
              <input value={v[f.key]} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} placeholder={f.placeholder} autoComplete="off" className={input} />
            </label>
          ))}
        </div>
        <div className="mt-4 flex items-center gap-3">
          <button disabled={pending} className={`${btn} bg-brand text-black`}>{pending ? tr("Guardando…") : tr("Guardar")}</button>
          {msg && <span role="status" className={`text-sm ${msg.ok ? "text-emerald-700" : "text-red-700"}`}>{tr(msg.text)}</span>}
        </div>
      </form>
    </>
  );
}
