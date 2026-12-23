"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { disconnectJusto, readJustoNow, saveJustoSettings, switchJusto, testJustoConnection, type Result } from "../actions";

type Props = {
  restaurant: string; on: boolean; hasUserKey: boolean; hasAppToken: boolean; storeId: string; closeInJusto: boolean;
  lastOk: number | null; error: { at: number; message: string } | null;
};

export function JustoSetup(p: Props) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const act = (fn: () => Promise<Result>) => start(async () => {
    const r = await fn();
    setMsg(r.ok ? { text: r.message ?? "Listo" } : { text: r.error, error: true });
  });
  const ready = p.hasUserKey || p.hasAppToken;
  const field = "w-full rounded-xl border border-stone-300 bg-card px-3.5 py-3 text-base text-stone-900 placeholder:text-stone-400 focus:border-brand focus:outline-none";
  const second = "rounded-xl border border-stone-300 bg-card px-4 py-2.5 text-sm font-semibold text-stone-700 disabled:opacity-50";
  const when = (ms: number) => new Date(ms).toLocaleString("es-CL", { timeZone: "America/Santiago", dateStyle: "short", timeStyle: "medium" });

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/pedidos" className="rounded-xl border border-stone-300 bg-card px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50">← Delivery</Link>
        <h1 className="text-2xl font-bold text-stone-900">Pedidos desde Justo</h1>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${p.on ? "bg-emerald-100 text-emerald-800" : "bg-stone-200 text-stone-700"}`}>{p.on ? "Activado" : "Desactivado"}</span>
      </div>

      {msg && <p role="status" className={`rounded-xl border p-3 text-sm ${msg.error ? "border-red-200 bg-red-50 text-red-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}>{msg.text}</p>}

      <section className="rounded-2xl border border-stone-200 bg-card p-5 shadow-sm">
        <h2 className="font-semibold text-stone-900">Cómo conectar</h2>
        <p className="mt-2 text-sm text-stone-700">Uber Eats, Rappi y PedidosYa siguen enviando los pedidos a tu cuenta de Justo, y esta app los trae. Aquí llegan solo los de <b>{p.restaurant}</b>. Úsalo hasta que tengas las credenciales propias de cada app.</p>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-stone-700">
          <li>En Justo entra a <b>Configuración → MCP</b> y crea una <b>clave personal</b>.</li>
          <li>Pégala abajo y pulsa <b>Guardar</b>. Después pulsa <b>Probar conexión</b>.</li>
          <li>Pulsa <b>Activar</b>. Llegan los pedidos hechos desde ese momento.</li>
        </ol>
        <p className="mt-3 rounded-xl bg-stone-50 p-3 text-sm text-stone-700">Los pedidos llegan mientras haya una pantalla de esta app abierta: Delivery, o cualquier otra con el sonido activado. La boleta de estos pedidos la emite Justo, no esta app.</p>
      </section>

      <form action={(fd) => act(() => saveJustoSettings(fd))} className="space-y-4 rounded-2xl border border-stone-200 bg-card p-5 shadow-sm">
        <h2 className="font-semibold text-stone-900">Datos de Justo</h2>
        <label className="block"><span className="mb-1.5 block text-sm font-semibold text-stone-700">Clave personal</span>
          <input name="userKey" type="password" autoComplete="new-password" placeholder={p.hasUserKey ? "Guardada (déjala vacía para mantenerla)" : "jpk_…"} className={field} />
          <span className="mt-1 block text-xs text-stone-500">Sirve para traer los pedidos cada 2 minutos, a toda hora, y para aceptarlos, rechazarlos y marcarlos listos.</span></label>
        <label className="flex items-start gap-3 rounded-xl border border-stone-200 p-3">
          <input type="checkbox" name="closeInJusto" defaultChecked={p.closeInJusto} className="mt-1 h-5 w-5 accent-brand" />
          <span className="text-sm text-stone-700"><b className="text-stone-900">Cerrar también la cuenta en Justo</b><br />Al pulsar “Entregado al repartidor”, Justo cierra la cuenta y emite su boleta. Si no lo marcas, ciérrala en Justo como hasta ahora.</span>
        </label>
        <label className="block"><span className="mb-1.5 block text-sm font-semibold text-stone-700">Token de aplicación (pedidos en segundos)</span>
          <input name="appToken" type="password" autoComplete="new-password" placeholder={p.hasAppToken ? "Guardado (déjalo vacío para mantenerlo)" : ""} className={field} />
          <span className="mt-1 block text-xs text-stone-500">Se crea en developers.getjusto.com, con permiso para ver las cuentas. Con él los pedidos llegan en unos 5 a 10 segundos; sin él, en hasta 2 minutos. Usa el mismo en las dos apps. La clave personal sigue haciendo falta para aceptar y marcar listo.</span></label>
        <details className="rounded-xl border border-stone-200 p-3 text-sm">
          <summary className="cursor-pointer font-semibold text-stone-700">Opciones avanzadas</summary>
          <label className="mt-3 block"><span className="mb-1.5 block text-stone-700">ID del local en Justo</span>
            <input name="storeId" defaultValue={p.storeId} autoComplete="off" className={`${field} font-mono text-sm`} /></label>
        </details>
        <button disabled={pending} className="w-full rounded-xl bg-brand py-3 font-semibold text-black disabled:opacity-60">Guardar</button>
      </form>

      <section className="space-y-3 rounded-2xl border border-stone-200 bg-card p-5 shadow-sm">
        <h2 className="font-semibold text-stone-900">Estado</h2>
        <p className="text-sm text-stone-700">Última lectura correcta: {p.lastOk ? when(p.lastOk) : "todavía ninguna"}</p>
        {p.error && <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{when(p.error.at)}: {p.error.message}</p>}
        <div className="flex flex-wrap gap-2">
          <button disabled={pending || !ready} onClick={() => act(testJustoConnection)} className={second}>Probar conexión</button>
          {p.on && <button disabled={pending} onClick={() => act(readJustoNow)} className={second}>Buscar pedidos ahora</button>}
          <button disabled={pending || !ready} onClick={() => act(() => switchJusto(!p.on))} className={p.on ? second : "rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"}>{p.on ? "Desactivar" : "Activar"}</button>
          {ready && <button disabled={pending} onClick={() => { if (confirm("¿Borrar las claves de Justo de esta app?")) act(disconnectJusto); }} className={second}>Borrar claves</button>}
        </div>
      </section>
    </div>
  );
}
