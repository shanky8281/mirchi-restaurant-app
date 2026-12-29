"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useT } from "@/components/Lang";
import { shopStatus, switchShop, type ShopView } from "@/app/shop-actions";
import { BRAND, SISTER } from "@/lib/brand";
import type { ShopChannel } from "@/lib/shop-rules";
import { Icon } from "./Icon";

/** ON / OFF of the shop: the web store and every delivery app with one button. */
export function ShopSwitch({ on, canSwitch }: { on: boolean; canSwitch: boolean }) {
  const tr = useT();
  const [open, setOpen] = useState(false);
  const label = on ? tr("{0} está recibiendo pedidos", BRAND.name) : tr("{0} está apagado: no entran pedidos de la web ni de las apps", BRAND.name);
  const face = (
    <>
      <span className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${on ? "bg-emerald-600" : "bg-red-500"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
      </span>
      <span className={on ? "text-emerald-700" : "text-red-700"}>{on ? "ON" : "OFF"}</span>
    </>
  );
  const box = "flex h-10 shrink-0 items-center gap-1.5 text-sm font-bold sm:h-11 sm:gap-2";
  return (
    <>
      {canSwitch
        ? <button type="button" onClick={() => setOpen(true)} aria-label={label} title={label} className={`${box} rounded-xl border border-stone-300 px-1.5 hover:border-brand sm:px-3`}>{face}</button>
        : <span role="img" aria-label={label} title={label} className={box}>{face}</span>}
      {open && <ShopDialog on={on} onClose={() => setOpen(false)} />}
    </>
  );
}

function ShopDialog({ on: shown, onClose }: { on: boolean; onClose: () => void }) {
  const tr = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const [view, setView] = useState<ShopView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => { dialog.current?.showModal(); }, []);
  // While the delivery apps are being told, look every 2 seconds how it goes
  const loaded = view !== null, working = view?.shop.working ?? false;
  useEffect(() => {
    if (loaded && !working) return;
    let alive = true;
    const t = setTimeout(async () => {
      try { const v = await shopStatus(!loaded); if (alive) setView((old) => ({ shop: v.shop, sisterOn: old ? old.sisterOn : v.sisterOn })); }
      catch (e) { if (alive) setError((e as Error).message); }
    }, loaded ? 2000 : 0);
    return () => { alive = false; clearTimeout(t); };
  }, [loaded, working, view]);

  const on = view?.shop.on ?? shown;
  const change = (both: boolean) => start(async () => {
    setError(null);
    try { const r = await switchShop(!on, both); setView(r.view); if (r.error) setError(r.error); }
    catch { setError("No se pudo cambiar. Revisa la conexión e intenta otra vez."); }
  });
  const time = (ms: number) => new Date(ms).toLocaleTimeString(tr.locale, { hour: "2-digit", minute: "2-digit", timeZone: "America/Santiago" });
  const says = (c: ShopChannel) => c.state === "paused" ? tr("Apagado") : c.state === "open" ? tr("Encendido") : c.state === "closed" ? tr("Cerrado por su horario")
    : c.state === "manual" ? tr("No se puede apagar desde aquí: hazlo en su app") : tr(c.message ?? "No respondió");
  const color = (c: ShopChannel) => c.state === "open" ? "text-emerald-700" : c.state === "manual" || c.state === "error" ? "text-amber-700" : "text-stone-600";

  return (
    <dialog ref={dialog} onClose={onClose} onClick={(e) => e.target === dialog.current && dialog.current.close()} aria-labelledby="shop-title"
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-stone-300 bg-card p-0 text-stone-900 backdrop:bg-black/70">
      <div className="p-5">
        <div className="flex items-start justify-between gap-3">
          <h2 id="shop-title" className="text-xl font-bold">{on ? tr("{0} está encendido", BRAND.name) : tr("{0} está apagado", BRAND.name)}</h2>
          <button type="button" onClick={() => dialog.current?.close()} aria-label={tr("Cerrar")} className="-mr-2 -mt-1 grid h-9 w-9 place-items-center rounded-lg text-stone-600 hover:bg-stone-100">✕</button>
        </div>
        <p className="mt-1 text-sm text-stone-700">{on
          ? tr("Al apagarlo dejan de entrar pedidos de la web y de las apps de delivery. Las mesas y los pedidos que ya entraron siguen igual.")
          : tr("No entran pedidos de la web ni de las apps de delivery. Sigue apagado hasta que alguien lo encienda.")}</p>
        {!on && view?.shop.by && view.shop.since && <p className="mt-1 text-xs text-stone-500">{tr("Lo apagó {0} a las {1}", view.shop.by, time(view.shop.since))}</p>}

        {view && (view.shop.channels.length > 0 || view.shop.working || !on) && (
          <ul className="mt-4 divide-y divide-stone-200 rounded-xl border border-stone-200 text-sm" aria-live="polite">
            <li className="flex justify-between gap-3 px-3 py-2.5"><span className="font-semibold">{tr("Tienda web y chatbot")}</span><span className={on ? "text-emerald-700" : "text-stone-600"}>{on ? tr("Encendido") : tr("Apagado")}</span></li>
            {view.shop.channels.map((c) => (
              <li key={c.name} className="flex justify-between gap-3 px-3 py-2.5"><span className="shrink-0 font-semibold">{c.name}</span><span className={`text-right ${color(c)}`}>{says(c)}</span></li>
            ))}
            {view.shop.working && <li className="px-3 py-2.5 text-stone-600">{tr("Avisando a las apps de delivery…")}</li>}
          </ul>
        )}
        {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{tr(error)}</p>}

        <div className="mt-5 grid gap-2">
          <button type="button" disabled={pending} onClick={() => change(false)} className={`flex items-center justify-center gap-2 rounded-xl py-3 font-bold text-white disabled:opacity-60 ${on ? "bg-red-500" : "bg-emerald-600"}`}>
            <Icon name="power" />{on ? tr("Apagar {0}", BRAND.name) : tr("Encender {0}", BRAND.name)}</button>
          {view?.sisterOn === on && <button type="button" disabled={pending} onClick={() => change(true)} className="rounded-xl border border-stone-300 py-3 font-bold text-stone-900 hover:border-brand disabled:opacity-60">
            {on ? tr("Apagar los dos restaurantes") : tr("Encender los dos restaurantes")}</button>}
          {view && view.sisterOn !== null && view.sisterOn !== on && <p className="text-center text-xs text-stone-500">{view.sisterOn ? tr("{0} está encendido.", SISTER.name) : tr("{0} está apagado.", SISTER.name)}</p>}
        </div>
      </div>
    </dialog>
  );
}
