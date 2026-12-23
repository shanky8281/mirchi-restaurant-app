"use client";

import { useT } from "@/components/Lang";
import { useActionState, useEffect, useRef, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { login } from "./actions";
import { BRAND } from "@/lib/brand";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"];

function LoginForm() {
  const tr = useT();
  const [error, action, pending] = useActionState(login, null);
  const next = useSearchParams().get("next") ?? "/";
  const [pin, setPin] = useState("");
  const [master, setMaster] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const press = (k: string) => {
    if (pending) return;
    if (k === "⌫") return setPin((p) => p.slice(0, -1));
    if (k && pin.length < 8) setPin(pin + k);
  };
  // Physical keyboard works too (computers at the counter)
  useEffect(() => {
    if (master) return;
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) setPin((p) => (p.length < 8 ? p + e.key : p));
      else if (e.key === "Backspace") setPin((p) => p.slice(0, -1));
      else if (e.key === "Enter") form.current?.requestSubmit();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [master]);
  return (
    <form ref={form} action={(fd) => { action(fd); setPin(""); }} className="mx-auto mt-6 max-w-sm space-y-4 overflow-hidden rounded-3xl border border-stone-200 bg-card p-8 pt-0 shadow-md">
      <div className="text-center">
        <div className="bg-card -mx-8 mb-6 grid place-items-center border-b border-stone-200 py-8">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={BRAND.logoWide} alt={BRAND.name} className="h-12 w-auto object-contain" />
        </div>
        <h1 className="text-stone-900">{tr("Hola de nuevo")}</h1>
        <p className="text-sm text-stone-500">{master ? tr("Ingresa la clave maestra") : tr("Ingresa tu PIN")}</p>
      </div>
      <input type="hidden" name="next" value={next} />
      {master ? (
        <input name="pin" type="password" required autoFocus placeholder={tr("Clave maestra")} className="w-full rounded-xl border border-stone-300 px-4 py-3" />
      ) : (
        <>
          <input type="hidden" name="pin" value={pin} />
          <div className="flex h-12 items-center justify-center gap-3" aria-label={tr("PIN")}>
            {Array.from({ length: Math.max(4, pin.length) }, (_, i) => (
              <span key={i} className={`h-4 w-4 rounded-full ${i < pin.length ? "bg-brand" : "border-2 border-stone-300"}`} />
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2">
            {KEYS.map((k, i) => k ? (
              <button key={i} type="button" onClick={() => press(k)}
                className="rounded-2xl border border-stone-200 bg-stone-50 py-4 text-2xl font-medium text-stone-800 hover:border-brand active:bg-stone-200">{k}</button>
            ) : <span key={i} />)}
          </div>
        </>
      )}
      {error && <p className="text-center text-sm text-red-700">{tr(error)}</p>}
      <button disabled={pending || (!master && pin.length < 4)} className="w-full rounded-xl bg-brand py-3 font-bold text-black hover:bg-brand-dark disabled:opacity-50">{tr("Entrar")}</button>
      <button type="button" onClick={() => { setMaster(!master); setPin(""); }} className="w-full text-center text-xs text-stone-400 underline">
        {master ? tr("Entrar con PIN") : tr("Usar clave maestra")}
      </button>
    </form>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
