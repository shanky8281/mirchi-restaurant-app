"use client";
import { useCallback, useEffect, useRef } from "react";
import { BillView } from "@/components/BillView";
import type { BillData } from "@/lib/bill";

export function PrintTicket({ bill, brand, reviewUrl, footer, address, auto }: {
  bill: BillData; brand: string; reviewUrl: string | null; footer: string | null; address: string | null; auto: boolean;
}) {
  const printed = useRef(false);
  const go = useCallback(() => {
    if (!auto || printed.current) return;
    printed.current = true;
    setTimeout(() => {
      const done = () => window.parent?.postMessage({ printed: bill.id }, window.location.origin);
      window.addEventListener("afterprint", done, { once: true });
      window.print();
      setTimeout(done, 500); // some browsers don't fire afterprint in frames
    }, 150);
  }, [auto, bill.id]);
  // Without a QR code there is nothing to wait for
  useEffect(() => { if (!reviewUrl) go(); }, [reviewUrl, go]);
  return (
    <div data-print className="mx-auto w-[72mm] bg-white p-[2mm]">
      <style>{`@page { size: 80mm auto; margin: 0 } @media print { body { margin: 0 } .no-print { display: none } }`}</style>
      <BillView bill={bill} brand={brand} reviewUrl={reviewUrl} footer={footer} address={address} printMode onQrReady={go} />
      {!auto && <button onClick={() => window.print()} className="no-print mt-4 w-full rounded-lg bg-black py-2 text-sm font-bold text-white">Imprimir</button>}
    </div>
  );
}
