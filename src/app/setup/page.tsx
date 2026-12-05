"use client";

import { useActionState } from "react";
import { createTables, importMenu, type SetupState } from "./actions";

function Step({ n, title, text, action, button }: {
  n: number; title: string; text: string; button: string;
  action: (s: SetupState, f: FormData) => Promise<SetupState>;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="rounded-xl bg-white p-5 shadow-sm space-y-3">
      <h2 className="font-semibold">{n}. {title}</h2>
      <p className="text-sm text-stone-600">{text}</p>
      <div className="flex flex-wrap gap-2">
        <input name="key" type="password" required placeholder="Clave de configuración (SETUP_KEY)"
          className="flex-1 min-w-48 rounded border px-3 py-2 text-sm" />
        <button disabled={pending} className="rounded bg-orange-700 px-4 py-2 text-sm text-white disabled:opacity-50">
          {pending ? "Trabajando…" : button}
        </button>
      </div>
      {state && (
        <pre className={`whitespace-pre-wrap rounded p-3 text-xs ${state.ok ? "bg-green-50 text-green-900" : "bg-red-50 text-red-900"}`}>
          {state.log}
        </pre>
      )}
    </form>
  );
}

export default function SetupPage() {
  return (
    <div className="space-y-4 max-w-2xl">
      <h1 className="text-2xl font-bold">Configuración inicial</h1>
      <Step n={1} title="Crear tablas" button="Crear tablas" action={createTables}
        text="Crea las tablas en tu base MySQL. Se puede repetir sin problema." />
      <Step n={2} title="Importar menú desde Justo" button="Importar menú" action={importMenu}
        text="Copia productos, categorías, precios, modificadores, mesas y medios de pago desde Justo. Se puede repetir: actualiza sin duplicar." />
    </div>
  );
}
