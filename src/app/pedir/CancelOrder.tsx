"use client";

import { useT } from "@/components/Lang";
import { useState, useTransition } from "react";
import { cancelUnpaidOrder } from "./actions";

/** "Cancelar pedido" for an online order that was never paid, with a second tap to confirm. `onDone` also runs when it turned out to be paid. */
export function CancelOrder({ token, onDone, className = "" }: { token: string; onDone: () => void; className?: string }) {
  const tr = useT();
  const [ask, setAsk] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const cancel = () => start(async () => {
    setError(null);
    const r = await cancelUnpaidOrder(token).catch(() => ({ ok: false as const, error: "No hay conexión. Intenta de nuevo." }));
    if (!r.ok) setError(r.error);
    setAsk(false);
    onDone();
  });
  return (
    <div className={className}>
      {ask ? (
        <div role="group" aria-label={tr("¿Cancelar este pedido?")}>
          <p className="font-semibold text-stone-900">{tr("¿Cancelar este pedido?")}</p>
          <div className="mt-2 flex flex-wrap justify-center gap-2">
            <button disabled={pending} onClick={cancel} className="btn border-red-600 px-4 text-red-700 disabled:opacity-60">{pending ? tr("Cancelando…") : tr("Sí, cancelar")}</button>
            <button disabled={pending} onClick={() => setAsk(false)} className="btn border-stone-300 px-4 text-stone-800">{tr("No, volver")}</button>
          </div>
        </div>
      ) : (
        <button onClick={() => setAsk(true)} className="btn border-stone-300 px-4 text-stone-800 hover:border-red-600 hover:text-red-700">{tr("Cancelar pedido")}</button>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{tr(error)}</p>}
    </div>
  );
}
