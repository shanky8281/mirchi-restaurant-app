"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { saveRappiSettings, testRappiConnection, registerRappiWebhooksAction, pullRappiOrdersAction, disconnectRappi, simulateRappiOrder, type Result } from "../actions";

type Props = {
  webhookUrl: string; clientId: string; hasSecret: boolean; storeId: string; autoAccept: boolean; env: "development" | "production";
  domain: string; webhookSecret: string; registered: string[];
  lastWebhook: { at: string; type: string } | null; lastError: { at: string; message: string } | null; lastRejected: { at: string; type: string; reason: string } | null;
};

export function RappiSetup(p: Props) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [copied, setCopied] = useState(false);
  const act = (fn: () => Promise<Result>) => start(async () => {
    const r = await fn();
    setMsg(r.ok ? { text: r.message ?? "Listo" } : { text: r.error, error: true });
  });
  const connected = !!(p.clientId && p.hasSecret);
  const field = "w-full rounded-xl border border-stone-300 bg-white px-3.5 py-3 text-base text-stone-900 placeholder:text-stone-400 focus:border-[#ff441f] focus:outline-none";
  const when = (iso: string) => new Date(iso).toLocaleString("es-CL", { timeZone: "America/Santiago", dateStyle: "short", timeStyle: "short" });
  const orange = "bg-[#ff441f] text-white";

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/pedidos" className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50">← Delivery</Link>
        <h1 className="text-2xl font-bold text-[#ff441f]">Rappi</h1>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${connected ? "bg-emerald-100 text-emerald-800" : "bg-stone-200 text-stone-700"}`}>{connected ? "Configurado" : "Sin conectar"}</span>
      </div>

      {msg && <p className={`rounded-xl border p-3 text-sm ${msg.error ? "border-red-200 bg-red-50 text-red-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}>{msg.text}</p>}

      <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <h2 className="font-semibold text-stone-900">Cómo conectar</h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-stone-700">
          <li>Pide a tu ejecutivo de Rappi acceso a la <b>Rappi Partners API</b> (“integración directa” con tu propio sistema). Rappi asigna un <b>Technical Account Manager</b>.</li>
          <li>El TAM te entrega un <b>client_id</b> y un <b>client_secret</b>, primero de <b>Desarrollo</b> (pruebas) y después de <b>Producción</b>. Pégalos abajo y pulsa <b>Probar conexión</b>.</li>
          <li>Escribe el <b>Store ID</b> de Rappi de tu local y pulsa <b>Registrar webhooks</b>. La app le pide a Rappi que envíe aquí los pedidos nuevos y las cancelaciones:
            <div className="mt-2 flex gap-2">
              <code className="min-w-0 flex-1 truncate rounded-lg bg-stone-100 px-3 py-2 text-xs text-stone-800">{p.webhookUrl}</code>
              <button type="button" onClick={() => { navigator.clipboard?.writeText(p.webhookUrl); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
                className="rounded-lg border border-stone-300 px-3 text-xs font-semibold text-stone-700">{copied ? "Copiado ✓" : "Copiar"}</button>
            </div>
          </li>
          <li>Los pedidos llegan solos a <b>Pendientes</b>, con sonido. Tienes <b>6 minutos</b> para aceptarlos, o Rappi los cancela.</li>
        </ol>
        <div className="mt-4 flex flex-wrap gap-2">
          <a href="https://dev-portal.rappi.com/en/" target="_blank" rel="noreferrer" className={`rounded-xl px-4 py-2.5 text-sm font-semibold ${orange}`}>Portal de desarrolladores de Rappi ↗</a>
          <a href="https://dev-portal.rappi.com/en/managing-user-orders/" target="_blank" rel="noreferrer" className="rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700">Guía de pedidos de Rappi ↗</a>
        </div>
        <p className="mt-4 rounded-xl bg-stone-50 p-3 text-sm text-stone-700"><b>Mientras tanto:</b> ingresa los pedidos de Rappi en Delivery con <b>+ Nuevo pedido</b> y elige “Rappi” como origen. Al entregarlos se registran con el medio de pago “Rappi” si existe.</p>
      </section>

      <form action={(fd) => act(() => saveRappiSettings(fd))} className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <h2 className="font-semibold text-stone-900">Datos de Rappi</h2>
        <fieldset>
          <legend className="mb-1.5 text-sm font-semibold text-stone-700">Ambiente</legend>
          <div className="grid grid-cols-2 gap-2">
            {([["development", "Desarrollo (pruebas)"], ["production", "Producción (real)"]] as const).map(([v, label]) => (
              <label key={v} className="flex cursor-pointer items-center gap-2 rounded-xl border border-stone-300 px-3 py-3 text-sm font-semibold text-stone-800 has-[:checked]:border-[#ff441f] has-[:checked]:bg-orange-50">
                <input type="radio" name="env" value={v} defaultChecked={p.env === v} className="accent-[#ff441f]" />{label}
              </label>
            ))}
          </div>
          <p className="mt-1 text-xs text-stone-500">Las credenciales de Desarrollo no sirven en Producción, y al revés.</p>
        </fieldset>
        <label className="block"><span className="mb-1.5 block text-sm font-semibold text-stone-700">client_id</span>
          <input name="clientId" defaultValue={p.clientId} autoComplete="off" className={field} /></label>
        <label className="block"><span className="mb-1.5 block text-sm font-semibold text-stone-700">client_secret</span>
          <input name="clientSecret" type="password" autoComplete="new-password" placeholder={p.hasSecret ? "Guardado (déjalo vacío para mantenerlo)" : ""} className={field} /></label>
        <label className="block"><span className="mb-1.5 block text-sm font-semibold text-stone-700">Store ID de Rappi</span>
          <input name="storeId" defaultValue={p.storeId} autoComplete="off" className={field} /></label>
        <details className="rounded-xl border border-stone-200 p-3 text-sm">
          <summary className="cursor-pointer font-semibold text-stone-700">Opciones avanzadas</summary>
          <label className="mt-3 block"><span className="mb-1.5 block text-stone-700">Dominio de la API <span className="text-stone-400">(vacío = {p.env === "production" ? "https://api.rappi.cl" : "https://api.dev.rappi.com"})</span></span>
            <input name="domain" defaultValue={p.domain} placeholder="Solo si tu TAM te da otro" autoComplete="off" className={field} /></label>
          <label className="mt-3 block"><span className="mb-1.5 block text-stone-700">Secreto del webhook <span className="text-stone-400">(solo si el TAM registró el webhook por ti)</span></span>
            <input name="webhookSecret" defaultValue={p.webhookSecret} autoComplete="off" className={`${field} font-mono text-sm`} /></label>
        </details>
        <label className="flex items-start gap-3 rounded-xl border border-stone-200 p-3">
          <input type="checkbox" name="autoAccept" defaultChecked={p.autoAccept} className="mt-1 h-5 w-5 accent-[#ff441f]" />
          <span className="text-sm text-stone-700"><b className="text-stone-900">Aceptar pedidos automáticamente</b><br />Van directo a cocina sin que nadie toque “Aceptar”. Si no, tienes 6 minutos antes de que Rappi los cancele.</span>
        </label>
        <div className="flex flex-wrap gap-2">
          <button disabled={pending} className={`rounded-xl px-5 py-3 font-semibold disabled:opacity-60 ${orange}`}>Guardar</button>
          <button type="button" disabled={pending || !connected} onClick={() => act(testRappiConnection)} className="rounded-xl border border-stone-300 px-5 py-3 font-semibold text-stone-700 disabled:opacity-40">Probar conexión</button>
          {connected && <button type="button" disabled={pending} onClick={() => act(disconnectRappi)} className="ml-auto rounded-xl px-4 py-3 text-sm font-semibold text-red-600">Desconectar</button>}
        </div>
      </form>

      <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <h2 className="font-semibold text-stone-900">Recibir pedidos</h2>
        <p className="mt-1 text-sm text-stone-600">Webhooks registrados: {p.registered.length ? p.registered.join(", ") : p.webhookSecret ? "registrados por Rappi (secreto guardado)" : "ninguno todavía"}.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" disabled={pending || !connected} onClick={() => act(registerRappiWebhooksAction)} className={`rounded-xl px-5 py-3 font-semibold disabled:opacity-40 ${orange}`}>Registrar webhooks</button>
          <button type="button" disabled={pending || !connected} onClick={() => act(pullRappiOrdersAction)} className="rounded-xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700 disabled:opacity-40">Buscar pedidos ahora</button>
        </div>
        <p className="mt-2 text-xs text-stone-500">“Buscar pedidos ahora” sirve si un pedido no llegó solo (por ejemplo, si el hosting bloqueó el aviso de Rappi).</p>
      </section>

      <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <h2 className="font-semibold text-stone-900">Probar sin Rappi</h2>
        <p className="mt-1 text-sm text-stone-600">Crea un pedido de prueba de Rappi con platos de tu menú para practicar el flujo. No se envía nada a Rappi y no cuenta como venta.</p>
        <button disabled={pending} onClick={() => act(simulateRappiOrder)} className="mt-3 rounded-xl bg-stone-900 px-5 py-3 font-semibold text-white disabled:opacity-60">Crear pedido de prueba</button>
        <div className="mt-4 space-y-1 text-xs text-stone-500">
          <p>Último aviso recibido de Rappi: {p.lastWebhook ? `${when(p.lastWebhook.at)} (${p.lastWebhook.type})` : "ninguno todavía"}</p>
          {p.lastError && <p className="text-red-600">Último error: {when(p.lastError.at)} · {p.lastError.message}</p>}
          {p.lastRejected && (!p.lastWebhook || p.lastRejected.at > p.lastWebhook.at) && <p className="font-semibold text-red-600">Aviso de Rappi rechazado: {when(p.lastRejected.at)} ({p.lastRejected.type}) · {p.lastRejected.reason}</p>}
        </div>
      </section>
    </div>
  );
}
