"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { retryPayment } from "../../actions";

/** Reloads the order status every 10 seconds while the order is in progress. */
export function StatusRefresher({ token }: { token: string }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), 10000);
    return () => clearInterval(t);
  }, [router, token]);
  return null;
}

export function RetryPayment({ token, label }: { token: string; label: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button disabled={pending} onClick={() => start(async () => {
        setError(null);
        const r = await retryPayment(token);
        if (r.ok) window.location.href = r.payUrl; else setError(r.error);
      })} className="mt-3 rounded-xl bg-red-600 px-5 py-3 font-semibold text-white disabled:opacity-60">
        {pending ? "Abriendo el pago…" : label}
      </button>
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
    </>
  );
}
