"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "@/components/Lang";
import { PrintedBill, type BoletaSii } from "@/components/PrintedBill";
import type { BillData } from "@/lib/bill";
import { escposImage } from "@/lib/escpos";

export function PrintTicket({ bill, brand, logo, reviewUrl, footer, address, website, auto, win, raw, boleta, sii }: {
  bill: BillData; brand: string; logo: string; reviewUrl: string | null; footer: string | null; address: string | null; website: string; auto: boolean; win: boolean; raw: boolean; boleta: boolean; sii: BoletaSii | null;
}) {
  const tr = useT();
  const printed = useRef(false), paper = useRef<HTMLDivElement>(null);
  // Waiting for the SII boleta: reload with it as soon as it has its folio; if it fails, print our bill instead
  const [waiting, setWaiting] = useState(boleta); // with ?boleta=1 this page never prints itself: it reloads with the boleta
  const [boletaError, setBoletaError] = useState<string | null>(null);
  const withBoleta = useCallback(() => window.location.replace(`/imprimir/${bill.id}?auto=${auto ? 1 : 0}&win=${win ? 1 : 0}`), [bill.id, auto, win]);
  useEffect(() => {
    if (boleta && bill.boleta_folio) { withBoleta(); return; }
    if (!waiting) return;
    const started = Date.now();
    const t = setInterval(async () => {
      const r = await fetch(`/api/boleta/${bill.id}/status`, { cache: "no-store" }).then((x) => x.json()).catch(() => null);
      if (r?.folio) { clearInterval(t); withBoleta(); }
      else if (r?.error || Date.now() - started > 70000) { clearInterval(t); setBoletaError(r?.error ?? "La boleta tardó demasiado."); setWaiting(false); }
    }, 1200);
    return () => clearInterval(t);
  }, [boleta, waiting, bill.id, bill.boleta_folio, withBoleta]);
  const go = useCallback(() => {
    if (!auto || printed.current || waiting) return;
    printed.current = true;
    // The letters and the logo must be there before printing, or the printer gets a substitute font
    const logoReady = Promise.all([...document.images].map((i) => i.decode().catch(() => {})));
    const ready = Promise.race([Promise.all([document.fonts.ready, logoReady]), new Promise((r) => setTimeout(r, 5000))]);
    void ready.then(() => setTimeout(() => {
      if (raw) {
        // For QZ Tray: the page that opened this frame sends the finished ticket to the printer
        const answer = (r: { ticket?: string; error?: string }) => window.parent?.postMessage({ printed: bill.id, ...r }, window.location.origin);
        escposImage(paper.current!).then((ticket) => answer({ ticket }), (e) => answer({ error: String(e) }));
        return;
      }
      if (win) {
        // Own window (opened by a tap): close it when the print dialog is done
        window.addEventListener("afterprint", () => setTimeout(() => window.close(), 300), { once: true });
        window.print();
        return;
      }
      const done = () => window.parent?.postMessage({ printed: bill.id }, window.location.origin);
      window.addEventListener("afterprint", done, { once: true });
      window.print();
      setTimeout(done, 500); // some browsers don't fire afterprint in frames
    }, 150));
  }, [auto, bill.id, win, raw, waiting]);
  useEffect(() => { go(); }, [go]);
  if (waiting) return <div data-print className="grid min-h-screen place-items-center p-6 text-center text-sm text-stone-700"><p>🧾 {tr("Emitiendo la boleta en el SII…")}<br /><span className="text-stone-500">{tr("Se abrirá aquí para imprimir.")}</span></p></div>;
  return (
    <div ref={paper} data-print className="mx-auto w-full max-w-[72mm] bg-white px-[1mm] py-[2mm]">
      {boletaError && <p className="no-print mb-2 rounded bg-red-50 p-2 text-xs text-red-800">{tr("No se emitió la boleta: {0}", tr(boletaError))}</p>}
      <style>{`@page { margin: 0 } @media print { body { margin: 0 } .no-print { display: none } } @media print and (min-width: 50mm) and (max-width: 62mm) { [data-print] { max-width: 48mm } }`}</style>
      <PrintedBill bill={bill} brand={brand} logo={logo} reviewUrl={reviewUrl} footer={footer} address={address} website={website} sii={sii} />
      {(!auto || win) && (
        <div className="no-print mt-4 grid grid-cols-2 gap-2">
          <button onClick={() => window.print()} className="rounded-lg bg-black py-2.5 text-sm font-bold text-white">🖨️ {tr("Imprimir")}</button>
          <button onClick={() => (win ? window.close() : history.back())} className="rounded-lg border border-stone-300 py-2.5 text-sm font-bold text-stone-700">{tr("Cerrar")}</button>
        </div>
      )}
    </div>
  );
}
