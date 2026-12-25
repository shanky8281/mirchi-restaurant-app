"use client";
import { useT } from "@/components/Lang";
import { useEffect, useState } from "react";
import Link from "next/link";
import { BillView } from "./BillView";
import { printTab, printBoleta } from "./print";
import { getBill } from "@/app/dashboard-actions";
import type { BillData } from "@/lib/bill";

/** Popup with the full cuenta (dashboard and Cuentas list). */
export function BillDialog({ id, brand, logo, reviewUrl, footer, address, onClose }: {
  id: string; brand: string; logo?: string; reviewUrl: string | null; footer: string | null; address: string | null; onClose: () => void;
}) {
  const tr = useT();
  const [bill, setBill] = useState<BillData | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    getBill(id).then((b) => { if (alive) setBill(b); }).catch(() => alive && setBill(null));
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    document.body.style.overflow = "hidden";
    return () => { alive = false; window.removeEventListener("keydown", esc); document.body.style.overflow = ""; };
  }, [id, onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" className="flex max-h-[95dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-card shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between border-b border-stone-100 px-4 py-3">
          <h2 className="font-bold text-stone-900">{tr("Detalle de la cuenta")}</h2>
          <button onClick={onClose} aria-label={tr("Cerrar")} className="grid h-9 w-9 place-items-center rounded-full bg-stone-100 text-stone-600">✕</button>
        </div>
        <div className="paper flex-1 overflow-y-auto px-5 py-4">
          {bill === undefined && <p className="py-10 text-center text-stone-500">{tr("Cargando…")}</p>}
          {bill === null && <p className="py-10 text-center text-stone-500">{tr("No se encontró la cuenta.")}</p>}
          {bill && <BillView bill={bill} brand={brand} logo={logo} reviewUrl={reviewUrl} footer={footer} address={address} />}
        </div>
        {bill && (
          <div className="grid grid-cols-2 gap-2 border-t border-stone-100 p-3">
            <Link prefetch={false} href={`/cuenta/${bill.id}`} className="rounded-xl bg-stone-900 py-3 text-center font-semibold text-page">{bill.status === "open" ? tr("Abrir cuenta") : tr("Ver cuenta")}</Link>
            <button onClick={() => printTab(bill.id)} className="rounded-xl border border-stone-300 py-3 font-semibold text-stone-800">{tr("🖨️ Imprimir")}</button>
            {bill.boleta_folio ? <button onClick={() => printBoleta(bill.id)} className="col-span-2 rounded-xl border border-emerald-300 bg-emerald-50 py-2.5 font-semibold text-emerald-800">{tr("🧾 Boleta SII N° {0}", bill.boleta_folio)}</button> : null}
          </div>
        )}
      </div>
    </div>
  );
}
