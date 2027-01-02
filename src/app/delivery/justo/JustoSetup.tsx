"use client";
import { useT } from "@/components/Lang";
import { useState, useTransition } from "react";
import Link from "next/link";
import { disconnectJusto, readJustoNow, saveJustoSettings, switchJusto, testJustoConnection, type Result } from "../actions";

type Props = {
  restaurant: string; on: boolean; hasUserKey: boolean; hasAppToken: boolean; storeId: string; closeInJusto: boolean; skip: string[];
  used: number | null; lastOk: number | null; error: { at: number; message: string } | null;
};

export function JustoSetup(p: Props) {
  const tr = useT();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const act = (fn: () => Promise<Result>) => start(async () => {
    const r = await fn();
    setMsg(r.ok ? { text: r.message ?? tr("Listo") } : { text: r.error, error: true });
  });
  const ready = p.hasUserKey || p.hasAppToken;
  const field = "w-full rounded-xl border border-stone-300 bg-card px-3.5 py-3 text-base text-stone-900 placeholder:text-stone-400 focus:border-brand focus:outline-none";
  const second = "rounded-xl border border-stone-300 bg-card px-4 py-2.5 text-sm font-semibold text-stone-700 disabled:opacity-50";
  const when = (ms: number) => new Date(ms).toLocaleString(tr.locale, { timeZone: "America/Santiago", dateStyle: "short", timeStyle: "medium" });

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/pedidos" className="rounded-xl border border-stone-300 bg-card px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50">{tr("← Delivery")}</Link>
        <h1 className="text-2xl font-bold text-stone-900">{tr("Pedidos desde Justo")}</h1>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${p.on ? "bg-emerald-100 text-emerald-800" : "bg-stone-200 text-stone-700"}`}>{p.on ? tr("Activado") : tr("Desactivado")}</span>
      </div>

      {msg && <p role="status" className={`rounded-xl border p-3 text-sm ${msg.error ? "border-red-200 bg-red-50 text-red-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}>{tr(msg.text)}</p>}

      <section className="rounded-2xl border border-stone-200 bg-card p-5 shadow-sm">
        <h2 className="font-semibold text-stone-900">{tr("Cómo conectar")}</h2>
        <p className="mt-2 text-sm text-stone-700">{tr("Uber Eats, Rappi y PedidosYa siguen enviando los pedidos a tu cuenta de Justo, y esta app los trae. Aquí llegan solo los de")}{" "}<b>{p.restaurant}</b>{tr(". Úsalo hasta que tengas las credenciales propias de cada app.")}</p>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-stone-700">
          <li>{tr("En Justo entra a")}{" "}<b>{tr("Configuración → MCP")}</b>{" "}{tr("y crea una")}{" "}<b>{tr("clave personal")}</b>.</li>
          <li>{tr("Pégala abajo y pulsa")}{" "}<b>{tr("Guardar")}</b>{tr(". Después pulsa")}{" "}<b>{tr("Probar conexión")}</b>.</li>
          <li>{tr("Pulsa")}{" "}<b>{tr("Activar")}</b>{tr(". Llegan los pedidos hechos desde ese momento.")}</li>
        </ol>
        <p className="mt-3 rounded-xl bg-stone-50 p-3 text-sm text-stone-700">{tr("Los pedidos llegan mientras haya una pantalla de esta app abierta: Delivery, o cualquier otra con el sonido activado. La boleta de estos pedidos la emite Justo, no esta app.")}</p>
      </section>

      <form action={(fd) => act(() => saveJustoSettings(fd))} className="space-y-4 rounded-2xl border border-stone-200 bg-card p-5 shadow-sm">
        <h2 className="font-semibold text-stone-900">{tr("Datos de Justo")}</h2>
        <label className="block"><span className="mb-1.5 block text-sm font-semibold text-stone-700">{tr("Clave personal")}</span>
          <input name="userKey" type="password" autoComplete="new-password" placeholder={p.hasUserKey ? tr("Guardada (déjala vacía para mantenerla)") : tr("jpk_…")} className={field} />
          <span className="mt-1 block text-xs text-stone-500">{tr("Sirve para traer los pedidos y para aceptarlos, rechazarlos y marcarlos listos. Justo limita su uso por semana: los busca cada 30 segundos en almuerzo y cena y cada 1 a 2 minutos el resto del día, y va más lento si la cuota no alcanza para toda la semana.")}</span></label>
        <fieldset className="rounded-xl border border-stone-200 p-3">
          <legend className="px-1 text-sm font-semibold text-stone-900">{tr("Traer de Justo los pedidos de")}</legend>
          <div className="flex flex-wrap gap-4">
            {([["ubereats", "Uber Eats"], ["rappi", "Rappi"], ["pedidosya", "PedidosYa"]] as const).map(([ch, label]) => (
              <label key={ch} className="flex items-center gap-2 text-sm text-stone-700">
                <input type="checkbox" name={`from_${ch}`} defaultChecked={!p.skip.includes(ch)} className="h-5 w-5 accent-brand" />{label}
              </label>
            ))}
          </div>
          <span className="mt-1 block text-xs text-stone-500">{tr("Desmarca una app cuando sus pedidos ya lleguen por su propia integración (por ejemplo Uber Eats conectado en Delivery → Uber Eats), para que no aparezcan dos veces.")}</span>
        </fieldset>
        <label className="flex items-start gap-3 rounded-xl border border-stone-200 p-3">
          <input type="checkbox" name="closeInJusto" defaultChecked={p.closeInJusto} className="mt-1 h-5 w-5 accent-brand" />
          <span className="text-sm text-stone-700"><b className="text-stone-900">{tr("Cerrar también la cuenta en Justo")}</b><br />{tr("Al pulsar “Entregado al repartidor”, Justo cierra la cuenta y emite su boleta. Si no lo marcas, ciérrala en Justo como hasta ahora.")}</span>
        </label>
        <label className="block"><span className="mb-1.5 block text-sm font-semibold text-stone-700">{tr("Token de aplicación (pedidos en segundos)")}</span>
          <input name="appToken" type="password" autoComplete="new-password" placeholder={p.hasAppToken ? tr("Guardado (déjalo vacío para mantenerlo)") : ""} className={field} />
          <span className="mt-1 block text-xs text-stone-500">{tr("Se crea en developers.getjusto.com, con permiso para ver las cuentas. Con él los pedidos llegan en unos 5 a 10 segundos; sin él, en hasta 2 minutos. Usa el mismo en las dos apps. La clave personal sigue haciendo falta para aceptar y marcar listo.")}</span></label>
        <details className="rounded-xl border border-stone-200 p-3 text-sm">
          <summary className="cursor-pointer font-semibold text-stone-700">{tr("Opciones avanzadas")}</summary>
          <label className="mt-3 block"><span className="mb-1.5 block text-stone-700">{tr("ID del local en Justo")}</span>
            <input name="storeId" defaultValue={p.storeId} autoComplete="off" className={`${field} font-mono text-sm`} /></label>
        </details>
        <button disabled={pending} className="w-full rounded-xl bg-brand py-3 font-semibold text-black disabled:opacity-60">{tr("Guardar")}</button>
      </form>

      <section className="space-y-3 rounded-2xl border border-stone-200 bg-card p-5 shadow-sm">
        <h2 className="font-semibold text-stone-900">{tr("Estado")}</h2>
        <p className="text-sm text-stone-700">{tr("Última lectura correcta: {0}", p.lastOk ? when(p.lastOk) : tr("todavía ninguna"))}</p>
        {p.used !== null && <p className="text-sm text-stone-700">{tr("Cuota semanal de Justo usada: {0}%. Se renueva el domingo a las 00:00.", p.used)}</p>}
        {p.error && <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{when(p.error.at)}: {tr(p.error.message)}</p>}
        <div className="flex flex-wrap gap-2">
          <button disabled={pending || !ready} onClick={() => act(testJustoConnection)} className={second}>{tr("Probar conexión")}</button>
          {p.on && <button disabled={pending} onClick={() => act(readJustoNow)} className={second}>{tr("Buscar pedidos ahora")}</button>}
          <button disabled={pending || !ready} onClick={() => act(() => switchJusto(!p.on))} className={p.on ? second : "rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"}>{p.on ? tr("Desactivar") : tr("Activar")}</button>
          {ready && <button disabled={pending} onClick={() => { if (confirm(tr("¿Borrar las claves de Justo de esta app?"))) act(disconnectJusto); }} className={second}>{tr("Borrar claves")}</button>}
        </div>
      </section>
    </div>
  );
}
