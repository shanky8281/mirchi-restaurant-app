"use client";

import { useT } from "@/components/Lang";
import { useState, useTransition } from "react";
import Link from "next/link";
import type { DirectConfig } from "@/lib/uber-direct";
import { saveDirect, testQuote, disconnectDirect, type Result } from "./actions";

const field = "w-full rounded-xl border border-stone-300 bg-card px-3.5 py-2.5 text-base text-stone-900 placeholder:text-stone-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30";
const label = "mb-1.5 block text-sm font-semibold text-stone-700";

type Cfg = Omit<DirectConfig, "clientSecret" | "signingKey"> & { hasSecret: boolean; hasSigningKey: boolean };

export function DirectSetup({ cfg, webhookUrl, webOnline, lastWebhook, storeAddress }: {
  cfg: Cfg; webhookUrl: string; webOnline: boolean; lastWebhook: { at: string; kind: string; ok: boolean } | null; storeAddress: string;
}) {
  const tr = useT();
  const [pending, start] = useTransition();
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null);
  const [copied, setCopied] = useState(false);
  const [test, setTest] = useState({ street: "", comuna: "" });
  const [testResult, setTestResult] = useState<{ text: string; error?: boolean } | null>(null);
  const connected = !!(cfg.clientId && cfg.hasSecret && cfg.customerId);
  const ready = connected && !!(cfg.pickupStreet && cfg.pickupComuna && cfg.pickupPhone);
  const notify = (r: Result) => {
    setToast(r.ok ? { text: r.message } : { text: r.error, error: true });
    setTimeout(() => setToast(null), 4000);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link href="/pedidos" className="text-sm font-medium text-stone-500 hover:text-stone-900">{tr("← Pedidos")}</Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold text-stone-900">{tr("Uber Direct")}</h1>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${cfg.enabled && ready ? "bg-emerald-100 text-emerald-800" : ready ? "bg-amber-100 text-amber-900" : "bg-stone-200 text-stone-700"}`}>
          {cfg.enabled && ready ? tr("Activo en la tienda web") : ready ? tr("Configurado, no activado") : tr("Sin configurar")}
        </span>
      </div>
      <p className="text-sm text-stone-600">
        {tr("Un repartidor de Uber lleva los pedidos con delivery de tu tienda web. El cliente ve el costo del despacho según su dirección, y al")}{" "}<b>{tr("aceptar")}</b>{" "}{tr("el pedido en Pedidos la app pide el Uber automáticamente.")}
      </p>
      {!webOnline && <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{tr("El delivery web se paga online: necesitas Mercado Pago, Webpay o Getnet configurado en Tienda web.")}</p>}

      <section className="space-y-2 rounded-2xl border border-stone-200 bg-card p-5 text-sm text-stone-600 shadow-sm">
        <h2 className="text-lg font-bold text-stone-900">{tr("Cómo conectarlo")}</h2>
        <ol className="list-decimal space-y-1 pl-5">
          <li>{tr("Entra a")}{" "}<a href="https://direct.uber.com" target="_blank" className="font-semibold text-brand underline">{tr("direct.uber.com")}</a>{tr(", deja el panel en")}{" "}<b>{tr("modo prueba")}</b>{" "}{tr("(Test mode) y abre la pestaña")}{" "}<b>{tr("Developer")}</b>.</li>
          <li>{tr("Copia el")}{" "}<b>{tr("Customer ID")}</b>{tr(", el")}{" "}<b>{tr("Client ID")}</b>{" "}{tr("y el")}{" "}<b>{tr("Client Secret")}</b>{" "}{tr("y pégalos abajo.")}</li>
          <li>{tr("En Developer → Webhooks agrega la dirección de abajo y copia su")}{" "}<b>{tr("Signing Key")}</b>{" "}{tr("aquí.")}</li>
          <li>{tr("Completa la dirección del local, guarda y usa “Probar cotización”.")}</li>
          <li>{tr("Activa “Usar Uber Direct” y haz un pedido web con delivery. Con el repartidor simulado, Uber mueve el pedido solo hasta “Entregado”.")}</li>
          <li>{tr("Para producción: en Uber agrega los datos de facturación, cambia el panel a producción y pega aquí las credenciales nuevas (sin repartidor simulado).")}</li>
        </ol>
        <div>
          <span className={label}>{tr("Webhook (la misma dirección que Uber Eats)")}</span>
          <div className="flex gap-2">
            <input readOnly value={webhookUrl} className={`${field} bg-stone-50 font-mono text-sm`} onFocus={(e) => e.target.select()} />
            <button type="button" onClick={() => { navigator.clipboard?.writeText(webhookUrl); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
              className="shrink-0 rounded-xl border border-stone-300 px-3 text-sm font-medium text-stone-700">{copied ? "✓" : tr("Copiar")}</button>
          </div>
          <p className="mt-1 text-xs text-stone-500">
            {lastWebhook ? <>{tr("Último aviso de Uber: {0} ({1}) {2}", new Date(lastWebhook.at).toLocaleString(tr.locale), lastWebhook.kind, lastWebhook.ok ? "✓" : tr("✗ firma no válida: revisa la Signing Key"))}</> : tr("Todavía no llega ningún aviso de Uber Direct.")}
            {" "}{tr("Si los avisos no llegan, la app igual consulta a Uber cada 30 segundos mientras Pedidos está abierto.")}
          </p>
        </div>
      </section>

      <form action={(fd) => start(async () => notify(await saveDirect(fd)))} className="space-y-4 rounded-2xl border border-stone-200 bg-card p-5 shadow-sm">
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border-2 border-stone-200 p-3 has-[:checked]:border-brand has-[:checked]:bg-brand/10">
          <input type="checkbox" name="enabled" defaultChecked={cfg.enabled} className="mt-1 h-4 w-4 accent-brand" />
          <span><span className="block font-semibold text-stone-900">{tr("Usar Uber Direct para el delivery web")}</span>
            <span className="block text-xs text-stone-500">{tr("Apagado: el delivery web usa el costo fijo de Tienda web y lo llevas tú.")}</span></span>
        </label>

        <h2 className="pt-2 text-lg font-bold text-stone-900">{tr("Credenciales")}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label htmlFor="cid" className={label}>{tr("Customer ID")}</label><input id="cid" name="customerId" defaultValue={cfg.customerId} autoComplete="off" className={field} /></div>
          <div><label htmlFor="clid" className={label}>{tr("Client ID")}</label><input id="clid" name="clientId" defaultValue={cfg.clientId} autoComplete="off" className={field} /></div>
          <div><label htmlFor="csec" className={label}>{tr("Client Secret")}</label>
            <input id="csec" name="clientSecret" type="password" autoComplete="new-password" placeholder={cfg.hasSecret ? tr("Guardado (déjalo vacío para no cambiarlo)") : ""} className={field} /></div>
          <div><label htmlFor="skey" className={label}>{tr("Webhook Signing Key")}</label>
            <input id="skey" name="signingKey" type="password" autoComplete="new-password" placeholder={cfg.hasSigningKey ? tr("Guardada (déjala vacía para no cambiarla)") : ""} className={field} /></div>
        </div>
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border-2 border-stone-200 p-3 has-[:checked]:border-amber-500 has-[:checked]:bg-amber-50">
          <input type="checkbox" name="robo" defaultChecked={cfg.robo} className="mt-1 h-4 w-4 accent-amber-500" />
          <span><span className="block font-semibold text-stone-900">{tr("Repartidor simulado (solo pruebas)")}</span>
            <span className="block text-xs text-stone-500">{tr("Uber simula el repartidor paso a paso. Apágalo con las credenciales de producción.")}</span></span>
        </label>

        <h2 className="pt-2 text-lg font-bold text-stone-900">{tr("Dónde retira el repartidor")}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label htmlFor="pn" className={label}>{tr("Nombre del local")}</label><input id="pn" name="pickupName" defaultValue={cfg.pickupName} className={field} /></div>
          <div><label htmlFor="pp" className={label}>{tr("Teléfono del local")}</label><input id="pp" name="pickupPhone" type="tel" defaultValue={cfg.pickupPhone} placeholder="+56 9 1234 5678" className={field} /></div>
          <div className="sm:col-span-2"><label htmlFor="ps" className={label}>{tr("Calle y número")}</label>
            <input id="ps" name="pickupStreet" defaultValue={cfg.pickupStreet} placeholder={storeAddress || tr("Av. Ejemplo 1234")} className={field} /></div>
          <div><label htmlFor="pc" className={label}>{tr("Comuna")}</label><input id="pc" name="pickupComuna" defaultValue={cfg.pickupComuna} className={field} /></div>
          <div><label htmlFor="pr" className={label}>{tr("Región")}</label><input id="pr" name="pickupRegion" defaultValue={cfg.pickupRegion} className={field} /></div>
          <div><label htmlFor="plat" className={label}>{tr("Latitud")}{" "}<span className="font-normal text-stone-400">{tr("(opcional)")}</span></label><input id="plat" name="pickupLat" defaultValue={cfg.pickupLat ?? ""} placeholder="-33.4372" className={field} /></div>
          <div><label htmlFor="plng" className={label}>{tr("Longitud")}{" "}<span className="font-normal text-stone-400">{tr("(opcional)")}</span></label><input id="plng" name="pickupLng" defaultValue={cfg.pickupLng ?? ""} placeholder="-70.6506" className={field} /></div>
          <div className="sm:col-span-2"><label htmlFor="pno" className={label}>{tr("Indicaciones para el repartidor")}{" "}<span className="font-normal text-stone-400">{tr("(opcional)")}</span></label>
            <input id="pno" name="pickupNotes" defaultValue={cfg.pickupNotes} placeholder={tr("Ej: entrar por la puerta lateral")} className={field} /></div>
        </div>

        <h2 className="pt-2 text-lg font-bold text-stone-900">{tr("Tiempos y cobro")}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label htmlFor="prep" className={label}>{tr("Minutos de preparación")}</label>
            <input id="prep" name="prepMinutes" type="number" min={0} max={120} defaultValue={cfg.prepMinutes} className={field} />
            <p className="mt-1 text-xs text-stone-500">{tr("El Uber llega a retirar unos minutos después de aceptar.")}</p></div>
          <div><label htmlFor="fm" className={label}>{tr("Costo de despacho para el cliente")}</label>
            <select id="fm" name="feeMode" defaultValue={cfg.feeMode} className={field}>
              <option value="uber">{tr("Lo que cobra Uber (según la dirección)")}</option>
              <option value="fixed">{tr("Costo fijo de Tienda web")}</option>
            </select></div>
          <div><label htmlFor="fs" className={label}>{tr("Montos de Uber")}</label>
            <select id="fs" name="feeScale" defaultValue={cfg.feeScale} className={field}>
              <option value="auto">{tr("Detectar solo")}</option>
              <option value="1">{tr("Uber envía pesos")}</option>
              <option value="100">{tr("Uber envía pesos × 100")}</option>
            </select>
            <p className="mt-1 text-xs text-stone-500">{tr("Usa “Probar cotización” para ver si el precio en pesos se ve bien.")}</p></div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button disabled={pending} className="rounded-xl bg-brand px-5 py-2.5 font-semibold text-black disabled:opacity-60">{tr("Guardar")}</button>
          {connected && <button type="button" disabled={pending} onClick={() => { if (confirm(tr("¿Desconectar Uber Direct?"))) start(async () => notify(await disconnectDirect())); }}
            className="rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-medium text-stone-700">{tr("Desconectar")}</button>}
        </div>
      </form>

      <section className="space-y-3 rounded-2xl border border-stone-200 bg-card p-5 shadow-sm">
        <h2 className="text-lg font-bold text-stone-900">{tr("Probar cotización")}</h2>
        <p className="text-sm text-stone-600">{tr("Pregunta a Uber cuánto cuesta un despacho a una dirección. No pide ningún repartidor.")}</p>
        <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
          <input value={test.street} onChange={(e) => setTest({ ...test, street: e.target.value })} placeholder={tr("Calle y número")} className={field} />
          <input value={test.comuna} onChange={(e) => setTest({ ...test, comuna: e.target.value })} placeholder={tr("Comuna")} className={field} />
        </div>
        <button disabled={pending || !ready || !test.street || !test.comuna}
          onClick={() => start(async () => { const r = await testQuote(test.street, test.comuna); setTestResult(r.ok ? { text: r.message } : { text: r.error, error: true }); })}
          className="rounded-xl bg-neutral-700 px-5 py-2.5 font-semibold text-white disabled:opacity-50">{pending ? tr("Consultando…") : tr("Probar cotización")}</button>
        {testResult && <p role="status" className={`rounded-xl px-3 py-2 text-sm ${testResult.error ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-800"}`}>{tr(testResult.text)}</p>}
      </section>

      {toast && <div role="status" className={`fixed inset-x-4 bottom-6 z-50 mx-auto w-fit max-w-md rounded-xl px-4 py-3 text-sm font-medium text-white shadow-lg ${toast.error ? "bg-red-500" : "bg-neutral-700"}`}>{tr(toast.text)}</div>}
    </div>
  );
}
