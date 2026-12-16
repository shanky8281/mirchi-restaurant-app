"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { saveUberSettings, testUberConnection, simulateUberOrder, disconnectUber, refreshMerchantStores, activateUberStore, previewUberMenu, sendMenuToUber, checkUberMenu, saveUberMenuSettings, type Result } from "../actions";
import type { MerchantStore } from "@/lib/uber";

type Props = {
  webhookUrl: string; clientId: string; hasSecret: boolean; storeId: string; autoAccept: boolean; env: "sandbox" | "production"; signingKey: string;
  lastWebhook: { at: string; type: string } | null; lastError: { at: string; message: string } | null; lastRejected: { at: string; type: string; reason: string } | null;
  hours: string[]; priceScale: string; menuLast: { at: string; ok: boolean; message: string } | null;
  stores: MerchantStore[]; merchantLinked: boolean; notice: { text: string; error?: boolean } | null;
};

export function UberSetup(p: Props) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(p.notice);
  const [copied, setCopied] = useState(false);
  const [signingKey, setSigningKey] = useState(p.signingKey);
  const [keyCopied, setKeyCopied] = useState(false);
  const [photos, setPhotos] = useState(true);
  const [onlyWeb, setOnlyWeb] = useState(false);
  const generateKey = () => {
    const bytes = crypto.getRandomValues(new Uint8Array(24));
    setSigningKey(Array.from(bytes, (x) => x.toString(16).padStart(2, "0")).join(""));
  };
  const act = (fn: () => Promise<Result>) => start(async () => {
    const r = await fn();
    setMsg(r.ok ? { text: r.message ?? "Listo" } : { text: r.error, error: true });
  });
  const connected = !!(p.clientId && p.hasSecret);
  const field = "w-full rounded-xl border border-stone-300 bg-white px-3.5 py-3 text-base text-stone-900 placeholder:text-stone-400 focus:border-red-500 focus:outline-none";
  const when = (iso: string) => new Date(iso).toLocaleString("es-CL", { timeZone: "America/Santiago", dateStyle: "short", timeStyle: "short" });

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/pedidos" className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50">← Delivery</Link>
        <h1 className="text-2xl font-bold text-stone-900">Uber Eats</h1>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${connected ? "bg-emerald-100 text-emerald-800" : "bg-stone-200 text-stone-700"}`}>{connected ? "Configurado" : "Sin conectar"}</span>
      </div>

      {msg && <p className={`rounded-xl border p-3 text-sm ${msg.error ? "border-red-200 bg-red-50 text-red-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}>{msg.text}</p>}

      <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <h2 className="font-semibold text-stone-900">Cómo conectar</h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-stone-700">
          <li>Uber debe aprobar el acceso a su API de pedidos para tu local. Pídelo en el <a className="font-semibold text-red-600 underline" href="https://developer.uber.com/dashboard" target="_blank" rel="noreferrer">panel de desarrolladores de Uber</a> o a tu ejecutivo de Uber Eats.</li>
          <li>Cuando lo aprueben, Uber te entrega un <b>Client ID</b> y un <b>Client Secret</b>. Pégalos abajo.</li>
          <li>En el mismo panel de Uber, configura este enlace como <b>Webhook</b> de pedidos:
            <div className="mt-2 flex gap-2">
              <code className="min-w-0 flex-1 truncate rounded-lg bg-stone-100 px-3 py-2 text-xs text-stone-800">{p.webhookUrl}</code>
              <button type="button" onClick={() => { navigator.clipboard?.writeText(p.webhookUrl); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
                className="rounded-lg border border-stone-300 px-3 text-xs font-semibold text-stone-700">{copied ? "Copiado ✓" : "Copiar"}</button>
            </div>
          </li>
          <li>En <b>Authentication Type</b> elige <b>Basic HMAC</b>. En <b>Signing Key</b> pega la clave de firma de abajo (créala con “Generar clave”) y guarda aquí también.</li>
          <li>Prueba la conexión. Los pedidos nuevos aparecerán solos en <b>Pendientes</b>, con sonido.</li>
        </ol>
      </section>

      <form action={(fd) => act(() => saveUberSettings(fd))} className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <h2 className="font-semibold text-stone-900">Datos de Uber</h2>
        <fieldset>
          <legend className="mb-1.5 text-sm font-semibold text-stone-700">Tipo de aplicación en Uber</legend>
          <div className="grid grid-cols-2 gap-2">
            {([["sandbox", "Testing (pruebas)"], ["production", "Production (real)"]] as const).map(([v, label]) => (
              <label key={v} className="flex cursor-pointer items-center gap-2 rounded-xl border border-stone-300 px-3 py-3 text-sm font-semibold text-stone-800 has-[:checked]:border-red-600 has-[:checked]:bg-red-50">
                <input type="radio" name="env" value={v} defaultChecked={p.env === v} className="accent-red-600" />{label}
              </label>
            ))}
          </div>
          <p className="mt-1 text-xs text-stone-500">Debe coincidir con lo que elegiste al crear la aplicación en Uber.</p>
        </fieldset>
        <label className="block"><span className="mb-1.5 block text-sm font-semibold text-stone-700">Client ID</span>
          <input name="clientId" defaultValue={p.clientId} autoComplete="off" className={field} /></label>
        <label className="block"><span className="mb-1.5 block text-sm font-semibold text-stone-700">Client Secret</span>
          <input name="clientSecret" type="password" autoComplete="new-password" placeholder={p.hasSecret ? "Guardado (déjalo vacío para mantenerlo)" : ""} className={field} /></label>
        <label className="block"><span className="mb-1.5 block text-sm font-semibold text-stone-700">Store ID de Uber <span className="font-normal text-stone-400">(opcional)</span></span>
          <input name="storeId" defaultValue={p.storeId} autoComplete="off" className={field} /></label>
        <div>
          <span className="mb-1.5 block text-sm font-semibold text-stone-700">Signing Key del webhook <span className="font-normal text-stone-400">(la misma que pones en Uber)</span></span>
          <div className="flex gap-2">
            <input name="signingKey" value={signingKey} onChange={(e) => setSigningKey(e.target.value)} autoComplete="off" className={`${field} font-mono text-sm`} />
            <button type="button" onClick={generateKey} className="shrink-0 rounded-xl border border-stone-300 px-3 text-sm font-semibold text-stone-700">Generar clave</button>
            <button type="button" disabled={!signingKey} onClick={() => { navigator.clipboard?.writeText(signingKey); setKeyCopied(true); setTimeout(() => setKeyCopied(false), 1500); }}
              className="shrink-0 rounded-xl border border-stone-300 px-3 text-sm font-semibold text-stone-700 disabled:opacity-40">{keyCopied ? "Copiada ✓" : "Copiar"}</button>
          </div>
          {signingKey !== p.signingKey && <p className="mt-1 text-xs font-semibold text-amber-700">Recuerda pulsar Guardar.</p>}
        </div>
        <label className="flex items-start gap-3 rounded-xl border border-stone-200 p-3">
          <input type="checkbox" name="autoAccept" defaultChecked={p.autoAccept} className="mt-1 h-5 w-5 accent-red-600" />
          <span className="text-sm text-stone-700"><b className="text-stone-900">Aceptar pedidos automáticamente</b><br />Van directo a cocina sin que nadie toque “Aceptar”. Si no, tienes 11 minutos y medio para aceptarlos antes de que Uber los cancele.</span>
        </label>
        <div className="flex flex-wrap gap-2">
          <button disabled={pending} className="rounded-xl bg-red-600 px-5 py-3 font-semibold text-white disabled:opacity-60">Guardar</button>
          <button type="button" disabled={pending || !connected} onClick={() => act(testUberConnection)} className="rounded-xl border border-stone-300 px-5 py-3 font-semibold text-stone-700 disabled:opacity-40">Probar conexión</button>
          {connected && <button type="button" disabled={pending} onClick={() => act(disconnectUber)} className="ml-auto rounded-xl px-4 py-3 text-sm font-semibold text-red-600">Desconectar</button>}
        </div>
      </form>

      <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <h2 className="font-semibold text-stone-900">Vincular tu local de Uber Eats</h2>
        <p className="mt-1 text-sm text-stone-600">Inicia sesión con la cuenta de Uber Eats Manager del local y elige en qué local activar la integración. Antes, en el panel de Uber agrega como <b>Redirect URI</b>:</p>
        <code className="mt-2 block truncate rounded-lg bg-stone-100 px-3 py-2 text-xs text-stone-800">{p.webhookUrl.replace("/webhook", "/callback")}</code>
        <div className="mt-3 flex flex-wrap gap-2">
          <a href="/api/uber/connect" className={`rounded-xl px-5 py-3 font-semibold text-white ${connected ? "bg-black" : "pointer-events-none bg-stone-300"}`}>
            {p.merchantLinked ? "Volver a conectar con Uber Eats" : "Conectar con Uber Eats"}
          </a>
          {p.merchantLinked && <button type="button" disabled={pending} onClick={() => act(refreshMerchantStores)} className="rounded-xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700">Actualizar locales</button>}
        </div>
        {p.stores.length > 0 && (
          <ul className="mt-4 divide-y divide-stone-100 rounded-xl border border-stone-200">
            {p.stores.map((s) => (
              <li key={s.store_id} className="flex flex-wrap items-center gap-3 p-3">
                <span className="min-w-0 flex-1">
                  <b className="block text-stone-900">{s.name}</b>
                  <span className="block truncate text-xs text-stone-500">{s.address || s.store_id}</span>
                </span>
                {p.storeId === s.store_id
                  ? <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">Activo</span>
                  : <button type="button" disabled={pending} onClick={() => act(() => activateUberStore(s.store_id))} className="rounded-lg bg-red-600 px-3 py-2 text-sm font-semibold text-white">Activar aquí</button>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <div>
          <h2 className="font-semibold text-stone-900">Menú en Uber Eats</h2>
          <p className="mt-1 text-sm text-stone-600">Envía a Uber tu menú de <b>Delivery</b> tal como está en Menú: platos, categorías, fotos, opciones y precios de Delivery. Reemplaza todo el menú que Uber tenga en este local. Se envían todos los platos con precio de Delivery, también los de categorías ocultas en la web. Las categorías con horario de Delivery se muestran en Uber solo en ese horario.</p>
        </div>
        <form action={(fd) => act(() => saveUberMenuSettings(fd))} className="space-y-3">
          <p className="text-sm font-semibold text-stone-700">Horario de atención en Uber <span className="font-normal text-stone-400">(vacío = cerrado; ej. 12:00-16:00, 19:00-23:00)</span></p>
          <div className="grid gap-2 sm:grid-cols-2">
            {["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"].map((d, i) => (
              <label key={d} className="flex items-center gap-2 text-sm text-stone-700">
                <span className="w-20 shrink-0">{d}</span>
                <input name={`day${i}`} defaultValue={p.hours[i]} className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm" />
              </label>
            ))}
          </div>
          <label className="flex flex-wrap items-center gap-2 text-sm text-stone-700">
            <span>Precios a Uber:</span>
            <select name="scale" defaultValue={p.priceScale} className="rounded-lg border border-stone-300 px-2 py-2 text-sm">
              <option value="">Automático</option>
              <option value="1">En pesos ($4.500 → 4500)</option>
              <option value="100">En centavos ($4.500 → 450000)</option>
            </select>
            <span className="text-xs text-stone-500">Déjalo en Automático salvo que Uber muestre precios 100 veces más altos o más bajos.</span>
          </label>
          <button disabled={pending} className="rounded-xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700">Guardar horario</button>
        </form>
        <label className="flex items-center gap-2 text-sm text-stone-700">
          <input type="checkbox" checked={photos} onChange={(e) => setPhotos(e.target.checked)} className="h-5 w-5 accent-red-600" />Enviar fotos de los platos
        </label>
        <label className="flex items-center gap-2 text-sm text-stone-700">
          <input type="checkbox" checked={onlyWeb} onChange={(e) => setOnlyWeb(e.target.checked)} className="h-5 w-5 accent-red-600" />Solo las categorías visibles en la web
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={pending} onClick={() => act(() => previewUberMenu(photos, onlyWeb))} className="rounded-xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700">Ver qué se enviará</button>
          <button type="button" disabled={pending || !connected || !p.storeId} onClick={() => act(() => sendMenuToUber(photos, onlyWeb))} className="rounded-xl bg-red-600 px-5 py-3 font-semibold text-white disabled:opacity-40">{pending ? "Enviando…" : "Enviar menú a Uber"}</button>
          <button type="button" disabled={pending || !connected || !p.storeId} onClick={() => act(checkUberMenu)} className="rounded-xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700 disabled:opacity-40">Revisar menú en Uber</button>
        </div>
        {!p.storeId && <p className="text-xs text-amber-700">Vincula primero tu local de Uber Eats (arriba).</p>}
        {p.menuLast && <p className={`text-xs ${p.menuLast.ok ? "text-stone-500" : "text-red-600"}`}>Último envío: {when(p.menuLast.at)} · {p.menuLast.ok ? p.menuLast.message : `Error: ${p.menuLast.message}`}</p>}
      </section>

      <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <h2 className="font-semibold text-stone-900">Probar sin Uber</h2>
        <p className="mt-1 text-sm text-stone-600">Crea un pedido de prueba de Uber Eats con platos de tu menú para practicar el flujo. No se envía nada a Uber y no cuenta como venta.</p>
        <button disabled={pending} onClick={() => act(simulateUberOrder)} className="mt-3 rounded-xl bg-stone-900 px-5 py-3 font-semibold text-white disabled:opacity-60">Crear pedido de prueba</button>
        <div className="mt-4 space-y-1 text-xs text-stone-500">
          <p>Último aviso recibido de Uber: {p.lastWebhook ? `${when(p.lastWebhook.at)} (${p.lastWebhook.type})` : "ninguno todavía"}</p>
          {p.lastError && <p className="text-red-600">Último error: {when(p.lastError.at)} · {p.lastError.message}</p>}
          {p.lastRejected && (!p.lastWebhook || p.lastRejected.at > p.lastWebhook.at) && <p className="font-semibold text-red-600">Aviso de Uber rechazado: {when(p.lastRejected.at)} ({p.lastRejected.type}) · {p.lastRejected.reason}</p>}
        </div>
      </section>
    </div>
  );
}
