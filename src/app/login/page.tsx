"use client";

import { useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { login } from "./actions";
import { BRAND } from "@/lib/brand";

function LoginForm() {
  const [error, action, pending] = useActionState(login, null);
  const next = useSearchParams().get("next") ?? "/";
  return (
    <form action={action} className="mx-auto mt-16 max-w-sm space-y-4 rounded-3xl border border-stone-200 bg-white p-8 shadow-sm">
      <div className="text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={BRAND.logo} alt={BRAND.name} className="mx-auto h-32 w-32 rounded-3xl bg-black object-contain" />
        <h1 className="mt-3 text-xl font-bold text-stone-900">{BRAND.name}</h1>
        <p className="text-sm text-stone-500">Ingresa la contraseña del local</p>
      </div>
      <input type="hidden" name="next" value={next} />
      <input name="password" type="password" required autoFocus placeholder="Contraseña" className="w-full rounded-xl border border-stone-300 px-4 py-3" />
      {error && <p className="text-sm text-red-700">{error}</p>}
      <button disabled={pending} className="w-full rounded-xl bg-red-600 py-3 font-bold text-white hover:bg-red-700">Entrar</button>
    </form>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
