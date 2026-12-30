"use client";

import { useState, useTransition } from "react";
import { useT } from "@/components/Lang";
import { Row, ROW } from "./Row";
import { sendFeedback } from "./actions";

/** A tap copies the password and shows it, with the network's name, to choose it in the phone's settings. */
export function WifiRow({ name, password }: { name: string; password: string }) {
  const tr = useT();
  const [state, setState] = useState<"" | "ok" | "no">("");
  const tap = async () => {
    if (!password) return setState("ok");
    try { await navigator.clipboard.writeText(password); setState("ok"); } catch { setState("no"); }
  };
  return (
    <div className="rounded-[16px] bg-white">
      <button type="button" onClick={tap} className={ROW}><Row icon="wifi" title={tr("Wi‑Fi")} action={!password ? tr("Ver red") : state === "ok" ? tr("✓ Clave copiada") : tr("Copiar clave")} strong={state === "ok"} /></button>
      <div role="status">
        {state && (
          <div className="px-4 pb-4 pt-1">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-lg">
              <dt className="text-[#5f5d5a]">{tr("Red")}</dt><dd className="break-all font-bold">{name}</dd>
              <dt className="text-[#5f5d5a]">{tr("Clave")}</dt><dd className="select-all break-all font-bold">{password || tr("Sin clave")}</dd>
            </dl>
            <p className="mt-2 text-[15px] text-[#5f5d5a]">{!password ? tr("Elige esta red en los ajustes de Wi‑Fi de tu teléfono.") : state === "ok" ? tr("Elige la red en los ajustes de Wi‑Fi de tu teléfono y pega la clave.") : tr("Mantén presionada la clave para copiarla.")}</p>
          </div>
        )}
      </div>
    </div>
  );
}

/** Private message to the restaurant. The Google review button is always there too, whatever the guest answers. */
export function FeedbackRow({ table }: { table: string | null }) {
  const tr = useT();
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const send = () => start(async () => {
    const r = await sendFeedback(rating, comment, table).catch(() => ({ error: "No hay conexión. Intenta de nuevo." }));
    if (r.error) setError(r.error); else setSent(true);
  });
  return (
    <div className="rounded-[16px] bg-white">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={ROW}><Row icon="chat" title={tr("¿Cómo estuvo todo?")} action={sent ? tr("✓ Enviado") : tr("Cuéntanos")} strong={sent} /></button>
      {open && (sent ? <p role="status" className="px-4 pb-5 pt-1 text-lg">{tr("Gracias. Tu mensaje le llega directo al restaurante.")}</p> : (
        <form onSubmit={(e) => { e.preventDefault(); send(); }} className="px-4 pb-4 pt-1">
          <fieldset>
            <legend className="sr-only">{tr("Tu nota")}</legend>
            <div className="flex justify-between">
              {[1, 2, 3, 4, 5].map((n) => (
                <label key={n} className="relative grid h-12 w-12 cursor-pointer place-items-center rounded-full has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[#0b6b4a]">
                  <input type="radio" name="rating" value={n} checked={rating === n} onChange={() => { setRating(n); setError(""); }} aria-label={tr("{0} de 5", n)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
                  <svg viewBox="0 0 24 24" aria-hidden className={`h-9 w-9 ${n <= rating ? "fill-[#0b6b4a] stroke-[#0b6b4a]" : "fill-none stroke-[#8b8883]"}`} strokeWidth="1.5" strokeLinejoin="round"><path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9-4.3-4.1 5.9-.8L12 3.5Z" /></svg>
                </label>
              ))}
            </div>
          </fieldset>
          <label htmlFor="fc" className="mt-3 block text-[15px] font-medium">{tr("¿Algo que quieras contarnos?")}</label>
          <textarea id="fc" rows={3} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} className="mt-1.5 w-full rounded-[12px] border border-[#8b8883] bg-white px-3 py-2.5 text-base text-[#1b1b1a]" />
          {error && <p role="alert" className="mt-2 font-medium text-[#b91c1c]">{tr(error)}</p>}
          <button disabled={!rating || pending} className="mt-3 min-h-12 w-full rounded-[12px] bg-[#24352d] px-4 text-lg font-bold text-white disabled:opacity-50">{pending ? tr("Enviando…") : tr("Enviar")}</button>
        </form>
      ))}
    </div>
  );
}
