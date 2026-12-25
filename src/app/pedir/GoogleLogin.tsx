"use client";

import { useT } from "@/components/Lang";
import { useEffect, useRef, useState } from "react";
import type { Customer } from "@/lib/customers";
import { signInWithGoogle, signOutCustomer } from "./customer-actions";

/* Google Identity Services ("Continuar con Google" + One Tap). https://developers.google.com/identity/gsi/web */
type Gsi = {
  initialize: (o: Record<string, unknown>) => void;
  renderButton: (el: HTMLElement, o: Record<string, unknown>) => void;
  prompt: () => void;
  cancel: () => void;
  disableAutoSelect: () => void;
};
const gsi = () => (window as unknown as { google?: { accounts?: { id?: Gsi } } }).google?.accounts?.id;

let loading: Promise<Gsi> | null = null;
let initializedFor: string | null = null;
/** The page's current handler for a Google answer (the GSI library keeps only the first callback). */
let onCredential: (credential: string) => void = () => {};

function loadGsi(clientId: string): Promise<Gsi> {
  loading ??= new Promise<Gsi>((ok, fail) => {
    if (gsi()) return ok(gsi()!);
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => (gsi() ? ok(gsi()!) : fail(new Error("gsi")));
    s.onerror = () => { loading = null; fail(new Error("gsi")); };
    document.head.appendChild(s);
  });
  return loading.then((g) => {
    if (initializedFor !== clientId) {
      g.initialize({
        client_id: clientId,
        callback: (r: { credential?: string }) => { if (r.credential) onCredential(r.credential); },
        auto_select: true, // a customer who signed in before is signed in again without clicking
        cancel_on_tap_outside: true,
        context: "signin",
        itp_support: true,
        use_fedcm_for_prompt: true,
      });
      initializedFor = clientId;
    }
    return g;
  });
}

/**
 * Keeps the customer signed in: listens for Google's answer and, when nobody is signed in on this browser,
 * shows Google's One Tap (returning customers are signed in automatically). Renders nothing itself.
 */
export function useGoogleLogin(clientId: string | null, customer: Customer | null, setCustomer: (c: Customer | null) => void) {
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    onCredential = async (credential) => {
      setError(null);
      const r = await signInWithGoogle(credential);
      if (r.ok) setCustomer(r.customer);
      else setError(r.error);
    };
  }, [setCustomer]);
  const signedIn = !!customer;
  useEffect(() => {
    if (!clientId || signedIn) return;
    let stop = false;
    loadGsi(clientId).then((g) => { if (!stop) g.prompt(); }).catch(() => {});
    return () => { stop = true; gsi()?.cancel(); };
  }, [clientId, signedIn]);
  const signOut = async () => {
    // Don't sign them straight back in (the Google script may not be loaded yet when they were signed in by cookie)
    if (clientId) await loadGsi(clientId).then((g) => g.disableAutoSelect()).catch(() => {});
    await signOutCustomer();
    setCustomer(null);
  };
  return { error, signOut };
}

/** Google's own "Continuar con Google" button. */
export function GoogleButton({ clientId, size = "large", text = "continue_with" }: { clientId: string; size?: "large" | "medium"; text?: "continue_with" | "signin" }) {
  const { lang } = useT();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let stop = false;
    loadGsi(clientId).then((g) => {
      if (stop || !box.current) return;
      g.renderButton(box.current, { type: "standard", theme: "outline", shape: "rectangular", size, text, locale: lang, logo_alignment: "left" });
    }).catch(() => {});
    return () => { stop = true; };
  }, [clientId, size, text, lang]);
  // Google draws the button in a frame made for light pages: without "light" here, the browser paints a pale box around it on our black pages
  return <div ref={box} className="min-h-10 scheme-light" />;
}

/** Signed-in customer chip (photo + first name + Salir). */
export function CustomerChip({ customer, onSignOut, dark = false }: { customer: Customer; onSignOut: () => void; dark?: boolean }) {
  const tr = useT();
  const first = customer.name.split(" ")[0] || customer.email?.split("@")[0] || tr("Cliente");
  return (
    <div className={`flex items-center gap-2 rounded-full py-1 pl-1 pr-3 text-sm ${dark ? "bg-stone-100 text-stone-900" : "bg-stone-100 text-stone-800"}`}>
      {customer.picture
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={customer.picture} alt="" referrerPolicy="no-referrer" className="h-7 w-7 rounded-full object-cover" />
        : <span className="grid h-7 w-7 place-items-center rounded-full bg-brand font-bold text-black">{first[0]?.toUpperCase()}</span>}
      <span className={`max-w-32 truncate font-semibold ${dark ? "hidden sm:inline" : ""}`}>{tr("Hola, {0}", first)}</span>
      <button type="button" onClick={onSignOut} className={`text-xs underline ${dark ? "text-stone-700" : "text-stone-500"}`}>{tr("Salir")}</button>
    </div>
  );
}
