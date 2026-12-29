"use client";

import { useT } from "@/components/Lang";
import { useState } from "react";
import { cleanEmail } from "@/lib/email";
import { GoogleButton } from "./GoogleLogin";

/**
 * Before Getnet or Mercado Pago, which need an email: the customer signs in with Google, or writes it.
 * Whoever shows it listens for the Google answer and continues to the payment.
 */
export function PayLogin({ gateway, googleClientId, initialEmail = "", pending, error, onEmail }: {
  gateway: string; googleClientId: string | null; initialEmail?: string; pending: boolean; error: string | null; onEmail: (email: string) => void;
}) {
  const tr = useT();
  const [email, setEmail] = useState(initialEmail);
  const [bad, setBad] = useState(false);
  const problem = bad ? tr("Escribe un correo válido.") : error;
  return (
    <div className="text-center">
      <p className="display text-3xl leading-tight text-stone-900">{googleClientId ? tr("Ingresa para pagar") : tr("¿Cuál es tu correo?")}</p>
      <p className="mt-1 text-sm text-stone-600">{tr("{0} pide un correo para el pago. Lo llenamos por ti.", gateway)}</p>
      {googleClientId && (
        <>
          <div className="mt-4 flex justify-center"><GoogleButton clientId={googleClientId} /></div>
          <p className="my-4 text-sm text-stone-500">{tr("¿No usas Google? Escribe tu correo.")}</p>
        </>
      )}
      <form noValidate className={googleClientId ? "" : "mt-4"} onSubmit={(e) => { e.preventDefault(); const v = cleanEmail(email); setBad(!v); if (v) onEmail(v); }}>
        <input type="email" autoComplete="email" inputMode="email" aria-label={tr("Correo")} aria-invalid={bad} placeholder={tr("nombre@correo.cl")} value={email} onChange={(e) => setEmail(e.target.value)}
          className="w-full rounded-xl border border-stone-300 bg-card px-3.5 py-3 text-base text-stone-900 placeholder:text-stone-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30" />
        {problem && <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{tr(problem)}</p>}
        <button disabled={pending} className="mt-3 btn btn-main w-full py-4 disabled:opacity-60">{pending ? tr("Abriendo el pago…") : tr("Continuar al pago")}</button>
      </form>
    </div>
  );
}
