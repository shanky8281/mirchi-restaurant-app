"use client";
import { useCallback, useEffect, useRef } from "react";
import { BillView } from "@/components/BillView";
import type { BillData } from "@/lib/bill";

export function PrintTicket({ bill, brand, logo, reviewUrl, footer, address, auto, win }: {
  bill: BillData; brand: string; logo: string; reviewUrl: string | null; footer: string | null; address: string | null; auto: boolean; win: boolean;
}) {
  const printed = useRef(false);
  const go = useCallback(() => {
    if (!auto || printed.current) return;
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
  }, [auto, bill.id, win]);
  // Without a QR code there is nothing to wait for
  useEffect(() => { if (!reviewUrl) go(); }, [reviewUrl, go]);
  return (
    <div data-print className="mx-auto w-[72mm] bg-white p-[2mm]">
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
