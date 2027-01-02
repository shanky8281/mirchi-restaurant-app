"use client";
import { useT } from "@/components/Lang";
import { useState, useTransition } from "react";
import Link from "next/link";
import { saveUberSettings, testUberConnection, simulateUberOrder, disconnectUber, refreshMerchantStores, activateUberStore, removeUberStore, previewUberMenu, sendMenuToUber, checkUberMenu, saveUberMenuSettings, uberStoreStatus, uberPosIntegration, checkUberEndpoints, type Result } from "../actions";
import { dayName } from "@/lib/hours-rules";
import type { MerchantStore } from "@/lib/uber";

type Props = {
  webhookUrl: string; clientId: string; hasSecret: boolean; storeId: string; autoAccept: boolean; env: "sandbox" | "production"; signingKey: string;
  lastWebhook: { at: string; type: string } | null; lastError: { at: string; message: string } | null; lastRejected: { at: string; type: string; reason: string } | null;
  hours: string[]; priceScale: string; menuLast: { at: string; ok: boolean; message: string } | null;
  storeStatus: { at: string; status: string; is_offline_until?: string } | null;
  stores: MerchantStore[]; merchantLinked: boolean; notice: { text: string; error?: boolean } | null;
};

export function UberSetup(p: Props) {
  const tr = useT();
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
    setMsg(r.ok ? { text: r.message ?? tr("Listo") } : { text: r.error, error: true });
  });
  const connected = !!(p.clientId && p.hasSecret);
  const field = "w-full rounded-xl border border-stone-300 bg-card px-3.5 py-3 text-base text-stone-900 placeholder:text-stone-400 focus:border-brand focus:outline-none";
  const when = (iso: string) => new Date(iso).toLocaleString(tr.locale, { timeZone: "America/Santiago", dateStyle: "short", timeStyle: "short" });

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/pedidos" className="rounded-xl border border-stone-300 bg-card px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50">{tr("← Delivery")}</Link>
        <h1 className="text-2xl font-bold text-stone-900">{tr("Uber Eats")}</h1>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${connected ? "bg-emerald-100 text-emerald-800" : "bg-stone-200 text-stone-700"}`}>{connected ? tr("Configurado") : tr("Sin conectar")}</span>
      </div>

      {msg && (
        // Results open in a pop-up, so they are seen wherever the button was pressed
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setMsg(null)}>
          <div onClick={(e) => e.stopPropagation()} className={`max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl border bg-card p-5 shadow-xl ${msg.error || msg.text.includes("✗") ? "border-red-500" : "border-emerald-500"}`}>
            <h3 className={`text-lg font-bold ${msg.error || msg.text.includes("✗") ? "text-red-500" : "text-emerald-500"}`}>{msg.error ? tr("No se pudo") : msg.text.includes("✗") ? tr("Hay algo que revisar") : tr("Resultado")}</h3>
            <p className="mt-3 whitespace-pre-line break-words text-sm text-stone-900">{tr(msg.text)}</p>
            <button type="button" autoFocus onClick={() => setMsg(null)} className="mt-5 w-full rounded-xl bg-brand py-3 font-semibold text-black">{tr("Cerrar")}</button>
          </div>
        </div>
      )}

      <section className="rounded-2xl border border-stone-200 bg-card p-5 shadow-sm">
        <h2 className="font-semibold text-stone-900">{tr("Cómo conectar")}</h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-stone-700">
          <li>{tr("Uber debe aprobar el acceso a su API de pedidos para tu local. Pídelo en el")}{" "}<a className="font-semibold text-brand underline" href="https://developer.uber.com/dashboard" target="_blank" rel="noreferrer">{tr("panel de desarrolladores de Uber")}</a>{" "}{tr("o a tu ejecutivo de Uber Eats.")}</li>
          <li>{tr("Cuando lo aprueben, Uber te entrega un")}{" "}<b>{tr("Client ID")}</b>{" "}{tr("y un")}{" "}<b>{tr("Client Secret")}</b>{tr(". Pégalos abajo.")}</li>
          <li>{tr("En el mismo panel de Uber, configura este enlace como")}{" "}<b>{tr("Webhook")}</b>{" "}{tr("de pedidos:")}
            <div className="mt-2 flex gap-2">
              <code className="min-w-0 flex-1 truncate rounded-lg bg-stone-100 px-3 py-2 text-xs text-stone-800">{p.webhookUrl}</code>
              <button type="button" onClick={() => { navigator.clipboard?.writeText(p.webhookUrl); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
                className="rounded-lg border border-stone-300 px-3 text-xs font-semibold text-stone-700">{copied ? tr("Copiado ✓") : tr("Copiar")}</button>
            </div>
          </li>
          <li>{tr("En")}{" "}<b>{tr("Authentication Type")}</b>{" "}{tr("elige")}{" "}<b>{tr("Basic HMAC")}</b>{tr(". En")}{" "}<b>{tr("Signing Key")}</b>{" "}{tr("pega la clave de firma de abajo (créala con “Generar clave”) y guarda aquí también.")}</li>
          <li>{tr("Prueba la conexión. Los pedidos nuevos aparecerán solos en")}{" "}<b>{tr("Pendientes")}</b>{tr(", con sonido.")}</li>
        </ol>
      </section>

      <form action={(fd) => act(() => saveUberSettings(fd))} className="space-y-4 rounded-2xl border border-stone-200 bg-card p-5 shadow-sm">
        <h2 className="font-semibold text-stone-900">{tr("Datos de Uber")}</h2>
        <fieldset>
          <legend className="mb-1.5 text-sm font-semibold text-stone-700">{tr("Tipo de aplicación en Uber")}</legend>
          <div className="grid grid-cols-2 gap-2">
            {([["sandbox", tr("Testing (pruebas)")], ["production", tr("Production (real)")]] as const).map(([v, label]) => (
              <label key={v} className="flex cursor-pointer items-center gap-2 rounded-xl border border-stone-300 px-3 py-3 text-sm font-semibold text-stone-800 has-[:checked]:border-brand has-[:checked]:bg-brand/10">
                <input type="radio" name="env" value={v} defaultChecked={p.env === v} className="accent-brand" />{tr(label)}
              </label>
            ))}
          </div>
          <p className="mt-1 text-xs text-stone-500">{tr("Debe coincidir con lo que elegiste al crear la aplicación en Uber.")}</p>
        </fieldset>
        <label className="block"><span className="mb-1.5 block text-sm font-semibold text-stone-700">{tr("Client ID")}</span>
          <input name="clientId" defaultValue={p.clientId} autoComplete="off" className={field} /></label>
        <label className="block"><span className="mb-1.5 block text-sm font-semibold text-stone-700">{tr("Client Secret")}</span>
          <input name="clientSecret" type="password" autoComplete="new-password" placeholder={p.hasSecret ? tr("Guardado (déjalo vacío para mantenerlo)") : ""} className={field} /></label>
        <label className="block"><span className="mb-1.5 block text-sm font-semibold text-stone-700">{tr("Store ID de Uber")}{" "}<span className="font-normal text-stone-400">{tr("(opcional)")}</span></span>
          <input name="storeId" defaultValue={p.storeId} autoComplete="off" className={field} /></label>
        <div>
          <span className="mb-1.5 block text-sm font-semibold text-stone-700">{tr("Signing Key del webhook")}{" "}<span className="font-normal text-stone-400">{tr("(la misma que pones en Uber)")}</span></span>
          <div className="flex gap-2">
            <input name="signingKey" value={signingKey} onChange={(e) => setSigningKey(e.target.value)} autoComplete="off" className={`${field} font-mono text-sm`} />
            <button type="button" onClick={generateKey} className="shrink-0 rounded-xl border border-stone-300 px-3 text-sm font-semibold text-stone-700">{tr("Generar clave")}</button>
            <button type="button" disabled={!signingKey} onClick={() => { navigator.clipboard?.writeText(signingKey); setKeyCopied(true); setTimeout(() => setKeyCopied(false), 1500); }}
              className="shrink-0 rounded-xl border border-stone-300 px-3 text-sm font-semibold text-stone-700 disabled:opacity-40">{keyCopied ? tr("Copiada ✓") : tr("Copiar")}</button>
          </div>
          {signingKey !== p.signingKey && <p className="mt-1 text-xs font-semibold text-amber-700">{tr("Recuerda pulsar Guardar.")}</p>}
        </div>
        <label className="flex items-start gap-3 rounded-xl border border-stone-200 p-3">
          <input type="checkbox" name="autoAccept" defaultChecked={p.autoAccept} className="mt-1 h-5 w-5 accent-brand" />
          <span className="text-sm text-stone-700"><b className="text-stone-900">{tr("Aceptar pedidos automáticamente")}</b><br />{tr("Van directo a cocina sin que nadie toque “Aceptar”. Si no, tienes 11 minutos y medio para aceptarlos antes de que Uber los cancele.")}</span>
        </label>
        <div className="flex flex-wrap gap-2">
          <button disabled={pending} className="rounded-xl bg-brand px-5 py-3 font-semibold text-black disabled:opacity-60">{tr("Guardar")}</button>
          <button type="button" disabled={pending || !connected} onClick={() => act(testUberConnection)} className="rounded-xl border border-stone-300 px-5 py-3 font-semibold text-stone-700 disabled:opacity-40">{tr("Probar conexión")}</button>
          {connected && <button type="button" disabled={pending} onClick={() => act(disconnectUber)} className="ml-auto rounded-xl px-4 py-3 text-sm font-semibold text-red-600">{tr("Desconectar")}</button>}
        </div>
      </form>

      <section className="rounded-2xl border border-stone-200 bg-card p-5 shadow-sm">
        <h2 className="font-semibold text-stone-900">{tr("Vincular tu local de Uber Eats")}</h2>
        <p className="mt-1 text-sm text-stone-600">{tr("Inicia sesión con la cuenta de Uber Eats Manager del local y elige en qué local activar la integración. Antes, en el panel de Uber agrega como")}{" "}<b>{tr("Redirect URI")}</b>:</p>
        <code className="mt-2 block truncate rounded-lg bg-stone-100 px-3 py-2 text-xs text-stone-800">{p.webhookUrl.replace("/webhook", "/callback")}</code>
        <div className="mt-3 flex flex-wrap gap-2">
          <a href="/api/uber/connect" className={`rounded-xl px-5 py-3 font-semibold ${connected ? "bg-neutral-700 text-white" : "pointer-events-none bg-stone-300 text-stone-900"}`}>
            {p.merchantLinked ? tr("Volver a conectar con Uber Eats") : tr("Conectar con Uber Eats")}
          </a>
          {p.merchantLinked && <button type="button" disabled={pending} onClick={() => act(refreshMerchantStores)} className="rounded-xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700">{tr("Actualizar locales")}</button>}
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
                  ? <>
                      <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">{tr("Activo")}</span>
                      <button type="button" disabled={pending} onClick={() => { if (confirm(tr("¿Quitar la integración de este local en Uber? Dejarán de llegar pedidos hasta que lo actives de nuevo."))) act(() => removeUberStore(s.store_id)); }} className="rounded-lg px-3 py-2 text-sm font-semibold text-red-600">{tr("Quitar integración")}</button>
                    </>
                  : <button type="button" disabled={pending} onClick={() => act(() => activateUberStore(s.store_id))} className="rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-black">{tr("Activar aquí")}</button>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-4 rounded-2xl border border-stone-200 bg-card p-5 shadow-sm">
        <div>
          <h2 className="font-semibold text-stone-900">{tr("Menú en Uber Eats")}</h2>
          <p className="mt-1 text-sm text-stone-600">{tr("Envía a Uber tu menú de")}{" "}<b>{tr("Delivery")}</b>{" "}{tr("tal como está en Menú: platos, categorías, fotos, opciones y precios de Delivery. Reemplaza todo el menú que Uber tenga en este local. Se envían todos los platos con precio de Delivery, también los de categorías ocultas en la web. Las categorías con horario de Delivery se muestran en Uber solo en ese horario.")}</p>
        </div>
        <form action={(fd) => act(() => saveUberMenuSettings(fd))} className="space-y-3">
          <p className="text-sm font-semibold text-stone-700">{tr("Horario que se envía a Uber")}{" "}<Link href="/horario" className="font-semibold text-brand underline">{tr("Cambiar en Horario")}</Link></p>
          <ul className="grid gap-x-6 gap-y-1 text-sm text-stone-700 sm:grid-cols-2">
            {p.hours.map((h, i) => <li key={i} className="flex gap-2"><span className="w-20 shrink-0">{dayName(i, tr.lang)}</span>{h || tr("Cerrado")}</li>)}
          </ul>
          <label className="flex flex-wrap items-center gap-2 text-sm text-stone-700">
            <span>{tr("Precios a Uber:")}</span>
            <select name="scale" defaultValue={p.priceScale} className="rounded-lg border border-stone-300 px-2 py-2 text-sm">
              <option value="">{tr("Automático")}</option>
              <option value="1">{tr("En pesos ($4.500 → 4500)")}</option>
              <option value="100">{tr("En centavos ($4.500 → 450000)")}</option>
            </select>
            <span className="text-xs text-stone-500">{tr("Déjalo en Automático salvo que Uber muestre precios 100 veces más altos o más bajos.")}</span>
          </label>
          <button disabled={pending} className="rounded-xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700">{tr("Guardar")}</button>
        </form>
        <label className="flex items-center gap-2 text-sm text-stone-700">
          <input type="checkbox" checked={photos} onChange={(e) => setPhotos(e.target.checked)} className="h-5 w-5 accent-brand" />{tr("Enviar fotos de los platos")}
        </label>
        <label className="flex items-center gap-2 text-sm text-stone-700">
          <input type="checkbox" checked={onlyWeb} onChange={(e) => setOnlyWeb(e.target.checked)} className="h-5 w-5 accent-brand" />{tr("Solo las categorías visibles en la web")}
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={pending} onClick={() => act(() => previewUberMenu(photos, onlyWeb))} className="rounded-xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700">{tr("Ver qué se enviará")}</button>
          <button type="button" disabled={pending || !connected || !p.storeId} onClick={() => act(() => sendMenuToUber(photos, onlyWeb))} className="rounded-xl bg-brand px-5 py-3 font-semibold text-black disabled:opacity-40">{pending ? tr("Enviando…") : tr("Enviar menú a Uber")}</button>
          <button type="button" disabled={pending || !connected || !p.storeId} onClick={() => act(checkUberMenu)} className="rounded-xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700 disabled:opacity-40">{tr("Revisar menú en Uber")}</button>
        </div>
        {!p.storeId && <p className="text-xs text-amber-700">{tr("Vincula primero tu local de Uber Eats (arriba).")}</p>}
        {p.menuLast && <p className={`text-xs ${p.menuLast.ok ? "text-stone-500" : "text-red-600"}`}>{tr("Último envío: {0} · {1}", when(p.menuLast.at), p.menuLast.ok ? tr(p.menuLast.message) : tr("Error: {0}", tr(p.menuLast.message)))}</p>}
      </section>

      <section className="space-y-3 rounded-2xl border border-stone-200 bg-card p-5 shadow-sm">
        <h2 className="font-semibold text-stone-900">{tr("Local en Uber Eats")}</h2>
        <p className="text-sm text-stone-600">
          {tr("Estado")}: <b>{p.storeStatus ? (p.storeStatus.status === "ONLINE" ? tr("Abierto") : p.storeStatus.status === "OFFLINE" ? tr("Pausado") : p.storeStatus.status) : tr("sin revisar")}</b>
          {p.storeStatus?.status === "OFFLINE" && p.storeStatus.is_offline_until ? ` · ${tr("hasta")} ${new Date(p.storeStatus.is_offline_until).toLocaleTimeString("es-CL", { timeZone: "America/Santiago", hour: "2-digit", minute: "2-digit" })}` : ""}
          {p.storeStatus ? <span className="text-xs text-stone-400"> ({when(p.storeStatus.at)})</span> : null}
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={pending || !p.storeId} onClick={() => act(() => uberStoreStatus(true))} className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-40">{tr("Abrir")}</button>
          {[30, 60, 180].map((m) => (
            <button key={m} type="button" disabled={pending || !p.storeId} onClick={() => act(() => uberStoreStatus(false, m))} className="rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700 disabled:opacity-40">{tr("Pausar")} {m < 60 ? `${m} min` : `${m / 60} h`}</button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 border-t border-stone-100 pt-3">
          <button type="button" disabled={pending || !connected} onClick={() => act(checkUberEndpoints)} className="rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700 disabled:opacity-40">{tr("Revisar conexión con Uber")}</button>
          {p.merchantLinked && p.storeId && <>
            <button type="button" disabled={pending} onClick={() => act(() => uberPosIntegration(true))} className="rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700">{tr("Activar integración")}</button>
            <button type="button" disabled={pending} onClick={() => act(() => uberPosIntegration(false))} className="rounded-xl px-4 py-2.5 text-sm font-semibold text-red-600">{tr("Desactivar integración")}</button>
          </>}
        </div>
      </section>

      <section className="rounded-2xl border border-stone-200 bg-card p-5 shadow-sm">
        <h2 className="font-semibold text-stone-900">{tr("Probar sin Uber")}</h2>
        <p className="mt-1 text-sm text-stone-600">{tr("Crea un pedido de prueba de Uber Eats con platos de tu menú para practicar el flujo. No se envía nada a Uber y no cuenta como venta.")}</p>
        <button disabled={pending} onClick={() => act(simulateUberOrder)} className="mt-3 rounded-xl bg-stone-900 px-5 py-3 font-semibold text-page disabled:opacity-60">{tr("Crear pedido de prueba")}</button>
        <div className="mt-4 space-y-1 text-xs text-stone-500">
          <p>{tr("Último aviso recibido de Uber: {0}", p.lastWebhook ? `${when(p.lastWebhook.at)} (${p.lastWebhook.type})` : tr("ninguno todavía"))}</p>
          {p.lastError && <p className="text-red-600">{tr("Último error: {0} · {1}", when(p.lastError.at), tr(p.lastError.message))}</p>}
          {p.lastRejected && (!p.lastWebhook || p.lastRejected.at > p.lastWebhook.at) && <p className="font-semibold text-red-600">{tr("Aviso de Uber rechazado: {0} ({1}) · {2}", when(p.lastRejected.at), p.lastRejected.type, tr(p.lastRejected.reason))}</p>}
        </div>
      </section>
    </div>
  );
}
