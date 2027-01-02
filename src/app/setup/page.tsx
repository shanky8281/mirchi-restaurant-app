"use client";

import { useT } from "@/components/Lang";
import { useActionState } from "react";
import { createTables, importMenu, importMenuFile, type SetupState } from "./actions";

function Step({ n, title, text, action, button, file }: {
  n: number; title: string; text: string; button: string; file?: boolean;
  action: (s: SetupState, f: FormData) => Promise<SetupState>;
}) {
  const tr = useT();
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="space-y-3 rounded-2xl border border-stone-200 bg-card p-5 shadow-sm">
      <h2 className="font-semibold text-stone-900">{n}. {tr(title)}</h2>
      <p className="text-sm text-stone-600">{tr(text)}</p>
      {file && <input name="file" type="file" accept="application/json,.json" required className="block w-full text-sm" />}
      <div className="flex flex-wrap gap-2">
        <input name="key" type="password" required placeholder={tr("Clave de configuración (SETUP_KEY)")}
          className="min-w-48 flex-1 rounded-xl border border-stone-300 px-3 py-2.5 text-sm" />
        <button disabled={pending} className="rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-black disabled:opacity-50">
          {pending ? tr("Trabajando…") : tr(button)}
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
  const tr = useT();
  return (
    <div className="space-y-4 max-w-2xl">
      <h1 className="text-2xl font-bold text-stone-900">{tr("Configuración inicial")}</h1>
      <Step n={1} title={tr("Crear tablas")} button={tr("Crear tablas")} action={createTables}
        text={tr("Crea las tablas en tu base MySQL. Se puede repetir sin problema.")} />
      <Step n={2} title={tr("Importar menú desde Justo")} button={tr("Importar menú")} action={importMenu}
        text={tr("Solo la primera vez: copia productos, categorías, precios, opciones, mesas y medios de pago desde Justo. Si el menú ya existe, no hace nada: el menú se edita en la app.")} />
      <Step n={3} title={tr("O copiar el menú de otro local")} button={tr("Cargar menú")} action={importMenuFile} file
        text={tr("Para una app nueva: carga el archivo descargado en la otra app (Menú → Copiar menú). Copia platos, precios, categorías, opciones, horarios, mesas y medios de pago. No copia pedidos ni ventas.")} />
    </div>
  );
}
