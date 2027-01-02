"use client";

import { LogoWide } from "@/components/Logo";
import { useT } from "@/components/Lang";
import { useActionState, useEffect, useRef, useState, useTransition, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { BRAND } from "@/lib/brand";
import { login, pinLogin } from "./actions";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"];

/** The name inside the pass, only to greet: the server checks the pass itself. */
function passName(pass: string): string | null {
  try {
    const bytes = Uint8Array.from(atob(pass.split(".")[0].replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    return (JSON.parse(new TextDecoder().decode(bytes)) as { name?: string }).name ?? null;
  } catch { return null; }
}

function LoginForm() {
  const tr = useT();
  const [error, action, pending] = useActionState(login, null);
  const params = useSearchParams();
  const next = params.get("next") ?? "/";
  // Coming from the other restaurant's app for the first time (src/lib/switch-app.ts)
  const pass = params.get("pase");
  const visitor = pass ? passName(pass) : null;
  const [pin, setPin] = useState("");
  const [master, setMaster] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  // PIN pad: no Entrar needed. Each digit from the 4th is checked; a correct PIN signs in right away.
  const [pinError, setPinError] = useState<string | null>(null);
  const [checking, startCheck] = useTransition();
  const latest = useRef("");
  const check = (value: string, final = false) => {
    latest.current = value;
    if (master || (value.length < 4 && !final)) return;
    startCheck(async () => {
      const r = await pinLogin(value, next, final, pass); // signs in and moves on when the PIN is right
      if (latest.current !== value) return; // more digits were typed meanwhile
      if ("error" in r) { setPinError(r.error); setPin(""); latest.current = ""; }
    });
  };
  const type = (k: string) => {
    const cur = latest.current;
    const value = k === "⌫" ? cur.slice(0, -1) : cur.length < 8 ? cur + k : cur;
    if (value === cur) return;
    setPin(value);
    if (value) setPinError(null);
    check(value);
  };
  const press = (k: string) => {
    if (pending || !k) return;
    type(k);
  };
  // Physical keyboard works too (computers at the counter)
  useEffect(() => {
    if (master) return;
    const onKey = (e: KeyboardEvent) => {
      if (!/^(\d|Backspace|Enter)$/.test(e.key)) return;
      e.preventDefault(); // or Enter would also press the digit button that has the focus
      if (e.key === "Enter") check(latest.current, true);
      else type(e.key === "Backspace" ? "⌫" : e.key);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [master]); // eslint-disable-line react-hooks/exhaustive-deps -- type/check only read refs and props that stay the same
  return (
    <form ref={form} action={(fd) => { if (master) action(fd); else check(pin, true); }} className="mx-auto mt-6 max-w-sm space-y-4 overflow-hidden rounded-3xl border border-stone-200 bg-card p-8 pt-0 shadow-md">
      <div className="text-center">
        <div className="bg-card -mx-8 mb-6 grid place-items-center border-b border-stone-200 py-8">
        <LogoWide className="h-12 w-auto object-contain" />
        </div>
        <h1 className="text-stone-900">{visitor ? tr("Hola, {0}", visitor) : tr("Hola de nuevo")}</h1>
        <p className="text-sm text-stone-500">{master ? tr("Ingresa la clave maestra") : visitor ? tr("Ingresa tu PIN de {0}. Si tienes el mismo rol en las dos apps, después cambias con un toque.", BRAND.name) : tr("Ingresa tu PIN")}</p>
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
      {(master ? error : pinError) && <p className="text-center text-sm text-red-700">{tr((master ? error : pinError)!)}</p>}
      {master
        ? <button disabled={pending} className="w-full rounded-xl bg-brand py-3 font-bold text-black hover:bg-brand-dark disabled:opacity-50">{tr("Entrar")}</button>
        : <p className="h-5 text-center text-xs text-stone-400" aria-live="polite">{checking && pin.length >= 4 ? "…" : ""}</p>}
      <button type="button" onClick={() => { setMaster(!master); setPin(""); latest.current = ""; setPinError(null); }} className="w-full text-center text-xs text-stone-400 underline">
        {master ? tr("Entrar con PIN") : tr("Usar clave maestra")}
      </button>
    </form>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
