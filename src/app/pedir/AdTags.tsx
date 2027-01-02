"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useT } from "@/components/Lang";
import { usePathname } from "next/navigation";
import { CLICK_PARAMS, publicPath } from "@/lib/ad-source";
import { adChoice, adEvent, connectTags, onAdChoice, rememberSource, setAdChoice, type AdChoice } from "./ad-events";

const useAdChoice = () => useSyncExternalStore<AdChoice | "server">(onAdChoice, adChoice, () => "server");

/** Remembers where the visitor came from and, only if they accept, loads the Google and Meta tags. `on` = some tag is set up. */
export function AdTags({ on }: { on: boolean }) {
  const choice = useAdChoice();
  const pathname = usePathname();
  const first = useRef(true);
  // The tags' page is opened with the click marks of the ad that brought the visitor (read once, before moving around the store)
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    rememberSource();
    const from = new URLSearchParams(window.location.search), keep = new URLSearchParams();
    for (const k of CLICK_PARAMS) { const v = from.get(k); if (v) keep.set(k, v.slice(0, 500)); }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address is only known in the browser
    setSrc(`/pedir/medir${keep.size ? `?${keep}` : ""}`);
  }, []);

  useEffect(() => {
    if (!on) return;
    let referrer = "";
    try { const r = new URL(document.referrer); if (first.current && r.origin !== window.location.origin) referrer = r.origin; } catch { /* none */ }
    first.current = false;
    adEvent({ name: "page", path: publicPath(pathname), referrer });
  }, [on, pathname]);

  if (!on) return null;
  return (
    <>
      {choice === null && <Ask />}
      {choice === "yes" && src && <TagsFrame src={src} />}
    </>
  );
}

/**
 * The tags run in a hidden page of our own site, never in the store itself: they send the address of the page they are in,
 * and an order's address opens the customer's name, phone and street.
 */
function TagsFrame({ src }: { src: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const ready = (m: MessageEvent) => {
      const w = frame.current?.contentWindow;
      if (!w || m.source !== w || m.origin !== window.location.origin || m.data !== "ads-ready") return;
      connectTags((e) => w.postMessage({ ads: e }, window.location.origin));
    };
    window.addEventListener("message", ready);
    // The page may have been ready before we listened
    frame.current?.contentWindow?.postMessage("ads-ready?", window.location.origin);
    return () => { window.removeEventListener("message", ready); connectTags(null); };
  }, []);
  return <iframe ref={frame} src={src} title="Ads" aria-hidden tabIndex={-1} referrerPolicy="no-referrer" className="hidden" />;
}

function Ask() {
  const tr = useT();
  return (
    <section aria-label="Cookies" className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-b border-stone-200 bg-card px-4 py-3">
      <p className="max-w-xl text-sm text-stone-700">{tr("¿Nos dejas usar cookies de Google y Meta para saber si nuestros anuncios funcionan?")}{" "}<Link href="/privacidad" className="underline">{tr("Más información")}</Link></p>
      <span className="flex gap-2"><Buttons /></span>
    </section>
  );
}

function Buttons({ current = null }: { current?: AdChoice }) {
  const tr = useT();
  const look = "min-h-11 rounded-xl border px-4 text-sm font-semibold";
  return (
    <>
      <button type="button" aria-pressed={current === "no"} onClick={() => setAdChoice("no")} className={`${look} ${current === "no" ? "border-brand text-brand" : "border-stone-300 text-stone-800"}`}>{tr("No, gracias")}</button>
      <button type="button" aria-pressed={current === "yes"} onClick={() => setAdChoice("yes")} className={`${look} ${current === "yes" ? "border-brand text-brand" : "border-stone-300 text-stone-800"}`}>{tr("Aceptar")}</button>
    </>
  );
}

/** On the privacy page: change the choice at any time. */
export function AdChoiceBox() {
  const tr = useT();
  const choice = useAdChoice();
  return <div className="flex flex-wrap items-center gap-2"><span>{tr("Cookies de anuncios:")}</span><Buttons current={choice === "server" ? null : choice} /></div>;
}

/** On the order's page, once the order is paid (or sent to be paid at the restaurant). */
export function TrackPurchase({ id, value }: { id: string; value: number }) {
  useEffect(() => { adEvent({ name: "purchase", id, value }); }, [id, value]);
  return null;
}
