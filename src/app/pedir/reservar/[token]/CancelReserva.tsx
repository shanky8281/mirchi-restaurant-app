"use client";

import { useT } from "@/components/Lang";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { cancelReserva } from "../../reserva-actions";

export function CancelReserva({ token, phone }: { token: string; phone: string }) {
  const tr = useT();
  const router = useRouter();
  const [ask, setAsk] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="border-t border-stone-200 pt-6">
      {ask ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="w-full font-semibold text-stone-900">{tr("¿Cancelar esta reserva?")}</p>
          <button disabled={pending} onClick={() => start(async () => { const r = await cancelReserva(token).catch(() => ({ ok: false as const, error: tr("No hay conexión. Intenta de nuevo.") })); if (r.ok) router.refresh(); else setError(r.error); })} className="btn border-red-600 text-red-700 disabled:opacity-60">{pending ? tr("Cancelando…") : tr("Sí, cancelar")}</button>
          <button onClick={() => setAsk(false)} className="btn btn-main">{tr("No, la mantengo")}</button>
        </div>
      ) : (
        <p className="text-stone-700">{tr("¿No puedes venir?")}{" "}<button onClick={() => setAsk(true)} className="font-semibold text-brand underline">{tr("Cancela tu reserva")}</button>{phone && <>{tr(". Para cambiarla, llámanos al")}{" "}<a href={`tel:${phone.replace(/[^\d+]/g, "")}`} className="font-semibold text-brand underline">{phone}</a></>}.</p>
      )}
      {error && <p role="alert" className="mt-3 bg-red-50 px-3 py-2 text-sm text-red-700">{tr(error)}</p>}
    </div>
  );
}
