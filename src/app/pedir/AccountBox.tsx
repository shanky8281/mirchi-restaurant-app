"use client";

import { useT } from "@/components/Lang";
import { useCallback, useEffect, useState } from "react";
import type { Customer } from "@/lib/customers";
import { CustomerChip, GoogleButton, useGoogleLogin } from "./GoogleLogin";
import { storeAccount } from "./customer-actions";

type State = { googleClientId: string | null; account: Customer | null };

/** "Continuar con Google" outside the checkout (Club and Compras), or who is signed in. Nothing while Google is not set up. */
export function AccountBox({ text, onChange }: { text: string; onChange: () => void }) {
  const tr = useT();
  const [s, setS] = useState<State | null>(null);
  useEffect(() => { let on = true; storeAccount().then((r) => { if (on) setS(r); }).catch(() => {}); return () => { on = false; }; }, []);
  const setAccount = useCallback((account: Customer | null) => { setS((x) => x && { ...x, account }); onChange(); }, [onChange]);
  return s?.googleClientId ? <Box s={s} clientId={s.googleClientId} setAccount={setAccount} text={tr(text)} /> : null;
}

function Box({ s, clientId, setAccount, text }: { s: State; clientId: string; setAccount: (c: Customer | null) => void; text: string }) {
  const tr = useT();
  const login = useGoogleLogin(clientId, s.account, setAccount);
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border border-stone-200 bg-card p-4">
      {s.account
        ? <><CustomerChip customer={s.account} onSignOut={login.signOut} />{s.account.email && <span className="truncate text-sm text-stone-600">{s.account.email}</span>}</>
        : <><p className="text-sm text-stone-700">{tr(text)}</p><GoogleButton clientId={clientId} /></>}
      {login.error && <p role="alert" className="w-full bg-red-50 px-3 py-2 text-sm text-red-700">{tr(login.error)}</p>}
    </div>
  );
}
