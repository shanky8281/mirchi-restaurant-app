"use client";

import { useT } from "@/components/Lang";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Customer } from "@/lib/customers";
import { retryPayment } from "../../actions";
import { useGoogleLogin } from "../../GoogleLogin";
import { PayLogin } from "../../PayLogin";
import { CancelOrder } from "../../CancelOrder";
import { rememberOrderToken } from "../../browser-store";

/** Orders made in the chat, or opened from a link, also appear in "Pedidos" on this browser. */
export function RememberOrder({ token }: { token: string }) {
  useEffect(() => rememberOrderToken(token), [token]);
  return null;
}

/** Shown while the order is not paid. */
export function CancelUnpaid({ token }: { token: string }) {
  const router = useRouter();
  return <CancelOrder token={token} onDone={() => router.refresh()} className="mt-4 text-center" />;
}

/** Reloads the order status every 10 seconds while the order is in progress. */
export function StatusRefresher({ token }: { token: string }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), 10000);
    return () => clearInterval(t);
  }, [router, token]);
  return null;
}

/** `auto`: opens the payment page by itself when the customer comes from the chat's "Pagar" link (?pagar=1). */
export function RetryPayment({ token, label, auto = false, login }: {
  token: string; label: string; auto?: boolean; /** The gateway needs an email and we have none yet: ask the customer to sign in first. */ login: { googleClientId: string | null; gateway: string } | null;
}) {
  const tr = useT();
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const pay = (email?: string) => start(async () => {
    setError(null);
    const r = await retryPayment(token, email);
    if (r.ok) window.location.href = r.payUrl; else setError(r.error);
  });
  const begin = () => { if (login) setAsking(true); else pay(); };
  useEffect(() => {
    if (!auto || new URLSearchParams(window.location.search).get("pagar") !== "1") return;
    window.history.replaceState(null, "", window.location.pathname); // coming back from the gateway must not open it again
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address (?pagar=1) is only known in the browser
    begin();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the page opens
  }, []);
  if (asking) return <div className="mt-4 rounded-2xl bg-card p-4"><SignInToPay gateway={login?.gateway ?? ""} clientId={login?.googleClientId ?? null} pending={pending} error={error} onEmail={pay} /></div>;
  return (
    <>
      <button disabled={pending} onClick={begin} className="mt-3 rounded-xl bg-brand px-5 py-3 font-semibold text-black disabled:opacity-60">
        {pending ? tr("Abriendo el pago…") : tr(label)}
      </button>
      {error && <p className="mt-2 text-sm text-red-700">{tr(error)}</p>}
    </>
  );
}

function SignInToPay({ gateway, clientId, pending, error, onEmail }: { gateway: string; clientId: string | null; pending: boolean; error: string | null; onEmail: (email?: string) => void }) {
  const [account, setAccount] = useState<Customer | null>(null);
  const google = useGoogleLogin(clientId, account, setAccount);
  const email = account?.email;
  useEffect(() => {
    if (email) onEmail(email);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when Google answers
  }, [email]);
  return <PayLogin gateway={gateway} googleClientId={account ? null : clientId} pending={pending} error={error ?? google.error} onEmail={onEmail} />;
}

/**
 * Right after paying (Getnet sends the customer back with ?pago=1), shows a big "approved / rejected" screen for
 * 3 seconds, then the normal order status page.
 */
export function PaymentResult({ status, total }: { status: string | null; total: string }) {
  const tr = useT();
  const [show, setShow] = useState(false);
  const done = status === "approved" || status === "rejected" || status === "failed";
  useEffect(() => {
    if (!done || new URLSearchParams(window.location.search).get("pago") !== "1") return;
    // Only the browser knows the address it came back with, so the screen can only be turned on after mounting
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setShow(true);
    const t = setTimeout(() => {
      setShow(false);
      window.history.replaceState(null, "", window.location.pathname);
    }, 3000);
    return () => clearTimeout(t);
  }, [done]);
  if (!show) return null;
  const ok = status === "approved";
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-card px-6 text-center" role="status" aria-live="polite">
      <div className={`grid h-24 w-24 place-items-center rounded-full text-5xl font-bold text-white ${ok ? "bg-emerald-500" : "bg-red-500"}`}>{ok ? "✓" : "✕"}</div>
      <p className={`mt-6 display text-3xl leading-tight ${ok ? "text-emerald-700" : "text-red-700"}`}>{ok ? tr("Pago aprobado") : tr("Pago rechazado")}</p>
      <p className="mt-2 text-lg text-stone-700">{ok ? tr("Total pagado {0}", total) : tr("Tu pedido no se envió al local.")}</p>
      <p className="mt-8 text-sm text-stone-500">{tr("Te llevamos a tu pedido…")}</p>
    </div>
  );
}
