"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useT } from "@/components/Lang";
import { QrCode } from "@/components/QrCode";
import type { Feedback, GuestInfo } from "@/lib/guest-rules";
import type { Result } from "../actions";
import { saveGuestInfo } from "./actions";

const field = "w-full rounded-xl border border-stone-300 bg-card px-3.5 py-2.5 text-base text-stone-900 placeholder:text-stone-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30";
const label = "mb-1.5 block text-sm font-semibold text-stone-700";
const box = "space-y-4 rounded-2xl border border-stone-200 bg-card p-5 shadow-sm";

/** Staff screen: what the QR page of the tables shows, and the QR code to print. */
export function GuestEditor({ guest, url, feedback }: { guest: GuestInfo; url: string; feedback: Feedback[] }) {
  const tr = useT();
  const [g, setG] = useState(guest);
  const [pending, start] = useTransition();
  const [result, setResult] = useState<Result | null>(null);
  const set = (p: Partial<GuestInfo>) => { setG((x) => ({ ...x, ...p })); setResult(null); };
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link href="/delivery/web" className="text-sm font-medium text-stone-500 hover:text-stone-900">{tr("← Tienda web")}</Link>
      <h1 className="text-2xl font-bold text-stone-900">{tr("QR para las mesas")}</h1>

      <section className={`${box} flex flex-wrap items-center gap-5 space-y-0`}>
        <div className="bg-white p-2"><QrCode value={url} size={140} /></div>
        <div className="min-w-0 flex-1 space-y-3">
          <p className="text-sm text-stone-600">{tr("El cliente lo escanea y ve esta página en su teléfono. Puedes cambiar los datos cuando quieras: el QR impreso sigue sirviendo.")}</p>
          <div className="flex flex-wrap gap-2">
            <a href="/delivery/web/qr/tarjeta" target="_blank" className="rounded-xl bg-brand px-4 py-2.5 font-semibold text-black">{tr("Imprimir tarjetas")}</a>
            <a href={url} target="_blank" className="rounded-xl border border-stone-300 px-4 py-2.5 font-semibold text-stone-700">{tr("Ver página ↗")}</a>
          </div>
        </div>
      </section>

      <form onSubmit={(e) => { e.preventDefault(); start(async () => setResult(await saveGuestInfo(g))); }} className={box}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label htmlFor="wn" className={label}>{tr("Nombre del Wi‑Fi")}</label><input id="wn" value={g.wifiName} maxLength={64} autoComplete="off" onChange={(e) => set({ wifiName: e.target.value })} className={field} /></div>
          <div><label htmlFor="wp" className={label}>{tr("Clave del Wi‑Fi")}</label><input id="wp" value={g.wifiPassword} maxLength={64} autoComplete="off" autoCapitalize="off" spellCheck={false} onChange={(e) => set({ wifiPassword: e.target.value })} className={field} /></div>
        </div>
        <p className="text-xs text-stone-500">{tr("Usa la red de clientes, no la de las cajas: cualquiera con el enlace puede ver la clave.")}</p>
        <div>
          <label htmlFor="ru" className={label}>{tr("Enlace de reseñas de Google")}</label>
          <input id="ru" type="url" value={g.reviewUrl} maxLength={500} onChange={(e) => set({ reviewUrl: e.target.value })} placeholder="https://g.page/r/…/review" className={field} />
          <p className="mt-1 text-xs text-stone-500">{tr("Está en tu Perfil de Empresa de Google, en “Pedir reseñas”. Si lo dejas vacío, se abre tu local en Google Maps.")}</p>
        </div>
        <p className="text-xs text-stone-500">{tr("El Instagram se cambia en Tienda web, en “Tu sitio web”.")}</p>
        <div className="flex flex-wrap items-center gap-3">
          <button disabled={pending} className="rounded-xl bg-brand px-5 py-2.5 font-semibold text-black disabled:opacity-60">{pending ? tr("Guardando…") : tr("Guardar")}</button>
          <span role="status" className={`text-sm font-semibold ${result?.ok ? "text-emerald-700" : "text-red-600"}`}>{result ? tr(result.ok ? result.message : result.error) : ""}</span>
        </div>
      </form>

      <section className={box}>
        <h2 className="text-lg font-bold text-stone-900">{tr("Lo que dicen los clientes")}</h2>
        {feedback.length ? (
          <ul className="divide-y divide-stone-200">
            {feedback.map((f) => (
              <li key={f.id} className="py-3">
                <p className="flex flex-wrap justify-between gap-x-4 text-sm text-stone-500"><span className="text-base font-bold text-stone-900">{tr("{0} de 5", f.rating)}</span><span>{f.table_name && `${tr("Mesa {0}", f.table_name)} · `}{new Date(f.created_at).toLocaleString(tr.locale, { timeZone: "America/Santiago", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span></p>
                {f.comment && <p className="mt-1 whitespace-pre-line break-words text-stone-700">{f.comment}</p>}
              </li>
            ))}
          </ul>
        ) : <p className="text-stone-600">{tr("Todavía no hay mensajes. Aquí llega lo que escriben en “¿Cómo estuvo todo?”.")}</p>}
      </section>
    </div>
  );
}
