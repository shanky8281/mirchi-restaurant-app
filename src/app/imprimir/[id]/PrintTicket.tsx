"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { BillView } from "@/components/BillView";
import type { BillData } from "@/lib/bill";

export function PrintTicket({ bill, brand, logo, reviewUrl, footer, address, auto, win, boleta }: {
  bill: BillData; brand: string; logo: string; reviewUrl: string | null; footer: string | null; address: string | null; auto: boolean; win: boolean; boleta: boolean;
}) {
  const printed = useRef(false);
  // Waiting for the SII boleta: show it as soon as LibreDTE gives the folio; if it fails, print our bill instead
  const [waiting, setWaiting] = useState(boleta && !bill.boleta_folio);
  const [boletaError, setBoletaError] = useState<string | null>(null);
  useEffect(() => {
    if (boleta && bill.boleta_folio) { window.location.replace(`/api/boleta/${bill.id}`); return; }
    if (!waiting) return;
    const started = Date.now();
    const t = setInterval(async () => {
      const r = await fetch(`/api/boleta/${bill.id}/status`, { cache: "no-store" }).then((x) => x.json()).catch(() => null);
      if (r?.folio) { clearInterval(t); window.location.replace(`/api/boleta/${bill.id}`); }
      else if (r?.error || Date.now() - started > 70000) { clearInterval(t); setBoletaError(r?.error ?? "La boleta tardó demasiado."); setWaiting(false); }
    }, 1200);
    return () => clearInterval(t);
  }, [boleta, waiting, bill.id, bill.boleta_folio]);
  const go = useCallback(() => {
    if (!auto || printed.current || waiting) return;
    printed.current = true;
    setTimeout(() => {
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
    }, 150);
  }, [auto, bill.id, win, waiting]);
  // Without a QR code there is nothing to wait for
  useEffect(() => { if (!reviewUrl) go(); }, [reviewUrl, go]);
  if (waiting) return <div data-print className="grid min-h-screen place-items-center p-6 text-center text-sm text-stone-700"><p>🧾 Emitiendo la boleta en el SII…<br /><span className="text-stone-500">Se abrirá aquí para imprimir.</span></p></div>;
  return (
    <div data-print className="mx-auto w-[72mm] bg-white p-[2mm]">
      {boletaError && <p className="no-print mb-2 rounded bg-red-50 p-2 text-xs text-red-800">No se emitió la boleta: {boletaError}</p>}
      <style>{`@page { size: 80mm auto; margin: 0 } @media print { body { margin: 0 } .no-print { display: none } }`}</style>
      <BillView bill={bill} brand={brand} logo={logo} reviewUrl={reviewUrl} footer={footer} address={address} printMode onQrReady={go} />
      {(!auto || win) && (
        <div className="no-print mt-4 grid grid-cols-2 gap-2">
          <button onClick={() => window.print()} className="rounded-lg bg-black py-2.5 text-sm font-bold text-white">🖨️ Imprimir</button>
          <button onClick={() => (win ? window.close() : history.back())} className="rounded-lg border border-stone-300 py-2.5 text-sm font-bold text-stone-700">Cerrar</button>
        </div>
      )}
    </div>
  );
}
