"use client";

import { useState } from "react";
import { cleanEmail } from "@/lib/email";
import { GoogleButton } from "./GoogleLogin";

/**
 * Before Getnet: the customer signs in with Google, or writes an email, so Getnet's page does not ask for it.
 * Whoever shows it listens for the Google answer and continues to the payment.
 */
export function PayLogin({ googleClientId, initialEmail = "", pending, error, onEmail }: {
  googleClientId: string | null; initialEmail?: string; pending: boolean; error: string | null; onEmail: (email: string) => void;
}) {
  const [email, setEmail] = useState(initialEmail);
  const [bad, setBad] = useState(false);
  const problem = bad ? "Escribe un correo válido." : error;
  return (
    <div className="text-center">
      <p className="text-lg font-bold text-stone-900">{googleClientId ? "Ingresa para pagar" : "¿Cuál es tu correo?"}</p>
      <p className="mt-1 text-sm text-stone-600">Getnet pide un correo para el pago. Lo llenamos por ti.</p>
      {googleClientId && (
        <>
          <div className="mt-4 flex justify-center"><GoogleButton clientId={googleClientId} /></div>
          <p className="my-4 text-sm text-stone-500">¿No usas Google? Escribe tu correo.</p>
        </>
      )}
      <form noValidate className={googleClientId ? "" : "mt-4"} onSubmit={(e) => { e.preventDefault(); const v = cleanEmail(email); setBad(!v); if (v) onEmail(v); }}>
        <input type="email" autoComplete="email" inputMode="email" aria-label="Correo" aria-invalid={bad} placeholder="nombre@correo.cl" value={email} onChange={(e) => setEmail(e.target.value)}
          className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-3 text-base text-stone-900 placeholder:text-stone-400 focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-100" />
        {problem && <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{problem}</p>}
        <button disabled={pending} className="mt-3 w-full rounded-2xl bg-red-600 py-4 font-bold text-white disabled:opacity-60">{pending ? "Abriendo el pago…" : "Continuar al pago"}</button>
      </form>
    </div>
  );
}
