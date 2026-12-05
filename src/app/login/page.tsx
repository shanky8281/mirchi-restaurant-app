"use client";

import { useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { login } from "./actions";

function LoginForm() {
  const [error, action, pending] = useActionState(login, null);
  const next = useSearchParams().get("next") ?? "/";
  return (
    <form action={action} className="mx-auto mt-16 max-w-sm space-y-3 rounded-xl bg-white p-6 shadow-sm">
      <h1 className="text-xl font-bold">Ingresar</h1>
      <input type="hidden" name="next" value={next} />
      <input name="password" type="password" required autoFocus placeholder="Contraseña del local" className="w-full rounded border px-3 py-2" />
      {error && <p className="text-sm text-red-700">{error}</p>}
      <button disabled={pending} className="w-full rounded bg-orange-700 py-2 font-semibold text-white">Entrar</button>
    </form>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
