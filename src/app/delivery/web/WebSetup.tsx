"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import type { WebStoreConfig } from "@/lib/webstore";
import type { SiteInfo } from "@/lib/site";
import { SiteEditor } from "./SiteEditor";
import { saveWebStore, setWebOpen, saveMercadoPago, disconnectMercadoPago, saveGetnet, disconnectGetnet, saveWebpay, applyWebpayTest, disconnectWebpay, setGatewayOn, saveGoogleLogin, type Result } from "./actions";

const field = "w-full rounded-xl border border-stone-300 bg-card px-3.5 py-2.5 text-base text-stone-900 placeholder:text-stone-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30";
const label = "mb-1.5 block text-sm font-semibold text-stone-700";

export function WebSetup({ storeUrl, previewUrl, notifyUrl, web, mercadopago, getnet, webpay, site, google }: {
  storeUrl: string; previewUrl: string; notifyUrl: string; web: WebStoreConfig; mercadopago: { hasToken: boolean; account: string | null; test: boolean; notifyUrl: string }; getnet: { on: boolean; login: string; hasSecret: boolean; env: "test" | "production" };
  webpay: { on: boolean; code: string; hasKey: boolean; env: "test" | "production"; isTest: boolean }; site: SiteInfo;
  google: { clientId: string; origins: string[]; customers: number };
}) {
  const [pending, start] = useTransition();
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const ready = !!(getnet.login && getnet.hasSecret);
  const wpReady = !!(webpay.code && webpay.hasKey);
  const mpReady = mercadopago.hasToken;
  // A gateway in test mode takes test cards: customers could "pay" without paying
  const testing = [mpReady && mercadopago.test && "Mercado Pago", wpReady && webpay.on && webpay.env !== "production" && "Webpay", ready && getnet.on && getnet.env !== "production" && "Getnet"].filter(Boolean).join(" y ");
  const notify = (r: Result) => {
    setToast(r.ok ? { text: r.message } : { text: r.error, error: true });
    setTimeout(() => setToast(null), 3000);
  };
  const copy = (t: string) => { navigator.clipboard?.writeText(t); setCopied(t); setTimeout(() => setCopied(null), 1500); };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link href="/pedidos" className="text-sm font-medium text-stone-500 hover:text-stone-900">← Pedidos</Link>
      <h1 className="text-2xl font-bold text-stone-900">Tienda web</h1>

      {/* Open / closed */}
      <section className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 shadow-sm ${web.open ? "border-emerald-200 bg-emerald-50" : "border-red-200 bg-red-50"}`}>
        <div>
          <p className={`font-bold ${web.open ? "text-emerald-800" : "text-red-800"}`}>{web.open ? "● Abierta: recibiendo pedidos" : "● Cerrada: no se reciben pedidos"}</p>
          <p className="text-sm text-stone-600">Tus clientes piden en <a href={storeUrl} target="_blank" className="font-semibold text-brand underline">{storeUrl.replace(/^https?:\/\//, "")}</a></p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => copy(storeUrl)} className="rounded-lg border border-stone-300 bg-card px-3 py-2 text-sm font-medium text-stone-700">{copied === storeUrl ? "✓ Copiado" : "Copiar enlace"}</button>
          <button disabled={pending} onClick={() => start(async () => notify(await setWebOpen(!web.open)))}
            className={`rounded-lg px-4 py-2 text-sm font-bold text-white ${web.open ? "bg-red-500" : "bg-emerald-600"}`}>{web.open ? "Cerrar tienda" : "Abrir tienda"}</button>
        </div>
      </section>

      {/* Store settings */}
      <form action={(fd) => start(async () => notify(await saveWebStore(fd)))} className="space-y-4 rounded-2xl border border-stone-200 bg-card p-5 shadow-sm">
        <h2 className="text-lg font-bold text-stone-900">Cómo reciben los pedidos</h2>
        <input type="hidden" name="open" value={web.open ? "on" : ""} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Check name="pickup" defaultChecked={web.pickup} title="Retiro en local" text="El cliente pasa a buscar su pedido." />
          <Check name="delivery" defaultChecked={web.delivery} title="Delivery" text={mpReady || (ready && getnet.on) || (wpReady && webpay.on) ? "Se paga siempre online." : "Necesita Mercado Pago, Webpay o Getnet (se paga online)."} />
          <Check name="payLocal" defaultChecked={web.payAtPickup} title="Pagar al retirar" text="Para retiro, permitir pagar en el local." />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label htmlFor="fee" className={label}>Costo de despacho</label><Money id="fee" name="deliveryFee" value={web.deliveryFee} /></div>
          <div><label htmlFor="min" className={label}>Pedido mínimo</label><Money id="min" name="minOrder" value={web.minOrder} /></div>
          <div><label htmlFor="etap" className={label}>Tiempo de retiro</label><input id="etap" name="etaPickup" defaultValue={web.etaPickup} className={field} /></div>
          <div><label htmlFor="etad" className={label}>Tiempo de delivery</label><input id="etad" name="etaDelivery" defaultValue={web.etaDelivery} className={field} /></div>
        </div>
        <div><label htmlFor="msg" className={label}>Mensaje en la tienda <span className="font-normal text-stone-400">(opcional)</span></label><input id="msg" name="message" defaultValue={web.message} placeholder="Ej: Despacho solo en Providencia y Ñuñoa" className={field} /></div>
        <p className="text-xs text-stone-500">Los platos y precios son los de la lista <b>Delivery</b> en Menú, con sus horarios.</p>
        <button disabled={pending} className="rounded-xl bg-brand px-5 py-2.5 font-semibold text-black disabled:opacity-60">Guardar</button>
      </form>

      <SiteEditor site={site} previewUrl={previewUrl} notify={notify} />

      {testing && (
        <p className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <b>{testing} en modo prueba.</b> Mientras esté así, un cliente puede elegirlo y su pedido llega como pagado, pero sin dinero real. Apágalo antes de abrir la tienda al público.
        </p>
      )}

      {/* Mercado Pago */}
      <form action={(fd) => start(async () => notify(await saveMercadoPago(fd)))} className="space-y-4 rounded-2xl border border-stone-200 bg-card p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-bold text-stone-900">Pago online con Mercado Pago</h2>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${mpReady ? "bg-emerald-100 text-emerald-800" : "bg-stone-200 text-stone-700"}`}>
            {mpReady ? (mercadopago.test ? "Modo prueba" : "Activo") : "Sin configurar"}
          </span>
          {mercadopago.account && <span className="text-sm text-stone-500">Cuenta: {mercadopago.account}</span>}
        </div>
        <p className="text-sm text-stone-600">El cliente paga con tarjeta o con su saldo de Mercado Pago, y el dinero llega a tu cuenta de Mercado Pago. Si hay varios medios activos, el cliente elige.</p>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-stone-600">
          <li>Entra a <a href="https://www.mercadopago.cl/developers/panel/app" target="_blank" rel="noreferrer" className="font-semibold text-brand underline">Tus integraciones</a> con la cuenta de Mercado Pago del restaurante y crea una aplicación con <b>Checkout Pro</b> (API de Orders). Haz una para cada restaurante.</li>
          <li>En la aplicación, abre <b>Credenciales de producción</b> y actívalas.</li>
          <li>Copia el <b>Access Token</b> (empieza con APP_USR-), pégalo aquí y guarda: comprobamos al momento que funcione. No lo compartas con nadie.</li>
          <li>En la aplicación, abre <b>Webhooks</b>, modo producción, pega la URL de abajo y marca solo el evento <b>Order (Mercado Pago)</b>. Así el pago se confirma aunque el cliente cierre la página.</li>
          <li>Haz un pedido barato en tu tienda y págalo con una tarjeta de verdad. Después puedes devolverlo desde Mercado Pago.</li>
        </ol>
        <div>
          <span className={label}>URL para Webhooks</span>
          <div className="flex gap-2">
            <input readOnly aria-label="URL para Webhooks" value={mercadopago.notifyUrl} className={`${field} bg-stone-50 font-mono text-sm`} onFocus={(e) => e.target.select()} />
            <button type="button" onClick={() => copy(mercadopago.notifyUrl)} className="shrink-0 rounded-xl border border-stone-300 px-3 text-sm font-medium text-stone-700">{copied === mercadopago.notifyUrl ? "✓" : "Copiar"}</button>
          </div>
        </div>
        <div>
          <label htmlFor="mptoken" className={label}>Access Token</label>
          <input id="mptoken" name="token" type="password" autoComplete="new-password" placeholder={mpReady ? "Guardado (pega otro para cambiarlo)" : "APP_USR-…"} className={field} />
        </div>
        <div className="flex flex-wrap gap-2">
          <button disabled={pending} className="rounded-xl bg-brand px-5 py-2.5 font-semibold text-black disabled:opacity-60">Guardar Mercado Pago</button>
          {mpReady && <button type="button" disabled={pending} onClick={() => start(async () => notify(await disconnectMercadoPago()))} className="rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-medium text-stone-700">Desconectar</button>}
        </div>
      </form>

      {/* Webpay (Transbank) */}
      <form action={(fd) => start(async () => notify(await saveWebpay(fd)))} className="space-y-4 rounded-2xl border border-stone-200 bg-card p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-bold text-stone-900">Pago online con Webpay (Transbank)</h2>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${wpReady && webpay.on ? "bg-emerald-100 text-emerald-800" : "bg-stone-200 text-stone-700"}`}>
            {wpReady && !webpay.on ? "Apagado (claves guardadas)" : wpReady ? (webpay.env === "production" ? "Activo (producción)" : webpay.isTest ? "Modo prueba (comercio de prueba)" : "Modo prueba") : "Sin configurar"}
          </span>
        </div>
        <p className="text-sm text-stone-600">Si hay varios medios de pago activos, el cliente elige con cuál pagar.</p>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-stone-600">
          <li>Para probar ahora, toca <b>“Usar comercio de prueba”</b>. No se cobra dinero real.</li>
          <li>Haz un pedido en tu tienda, elige Webpay y paga con la tarjeta de prueba Visa <b>4051 8856 0044 6623</b> (CVV 123, cualquier fecha futura). Si pide RUT y clave: <b>11.111.111-1</b> y <b>123</b>.</li>
          <li>Con tu contrato Webpay Plus, Transbank te da el <b>código de comercio</b> (12 números). Haz el proceso de validación de Transbank para recibir la <b>API Key</b> de producción.</li>
          <li>Pega aquí el código de comercio y la API Key, elige “Producción” y guarda.</li>
        </ol>
        <fieldset>
          <legend className={label}>Ambiente</legend>
          <div className="grid grid-cols-2 gap-2">
            {(["test", "production"] as const).map((e) => (
              <label key={e} className="flex cursor-pointer items-center gap-2 rounded-xl border-2 border-stone-200 px-3 py-2.5 has-[:checked]:border-brand has-[:checked]:bg-brand/10">
                <input type="radio" name="env" value={e} defaultChecked={webpay.env === e} className="accent-brand" />
                <span className="font-medium text-stone-900">{e === "test" ? "Prueba" : "Producción"}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label htmlFor="wcode" className={label}>Código de comercio</label><input id="wcode" name="code" inputMode="numeric" defaultValue={webpay.code} autoComplete="off" placeholder="5970…" className={field} /></div>
          <div>
            <label htmlFor="wkey" className={label}>API Key (Api Key Secret)</label>
            <input id="wkey" name="key" type="password" autoComplete="new-password" placeholder={webpay.hasKey ? "Guardada (déjala vacía para no cambiarla)" : ""} className={field} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button disabled={pending} className="rounded-xl bg-brand px-5 py-2.5 font-semibold text-black disabled:opacity-60">Guardar Webpay</button>
          <button type="button" disabled={pending} onClick={() => start(async () => notify(await applyWebpayTest()))} className="rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-medium text-stone-700">Usar comercio de prueba</button>
          {wpReady && <button type="button" disabled={pending} onClick={() => start(async () => notify(await setGatewayOn("webpay", !webpay.on)))} className="rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-medium text-stone-700">{webpay.on ? "Apagar en la tienda" : "Activar en la tienda"}</button>}
          {wpReady && <button type="button" disabled={pending} onClick={() => start(async () => notify(await disconnectWebpay()))} className="rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-medium text-stone-700">Desconectar</button>}
        </div>
      </form>

      {/* Getnet */}
      <form action={(fd) => start(async () => notify(await saveGetnet(fd)))} className="space-y-4 rounded-2xl border border-stone-200 bg-card p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-bold text-stone-900">Pago online con Getnet</h2>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${ready && getnet.on ? "bg-emerald-100 text-emerald-800" : "bg-stone-200 text-stone-700"}`}>
            {ready && !getnet.on ? "Apagado (claves guardadas)" : ready ? (getnet.env === "production" ? "Activo (producción)" : "Modo prueba") : "Sin configurar"}
          </span>
        </div>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-stone-600">
          <li>En <a href="https://www.getnet.cl/developers" target="_blank" className="font-semibold text-brand underline">getnet.cl/developers</a> copia el <b>login</b> y la <b>clave secreta</b> del ambiente de prueba y pégalos aquí con “Prueba”.</li>
          <li>Haz un pedido en tu tienda y paga con la tarjeta de prueba Visa 4111 1111 1111 1111 (CVV 123, cualquier fecha futura).</li>
          <li>Envía el “Formulario de Validación” a integracionweb@getnet.cl. Como URL de notificación usa la de abajo.</li>
          <li>Cuando Getnet te mande las credenciales de producción, pégalas aquí y elige “Producción”.</li>
        </ol>
        <div>
          <span className={label}>URL de notificación (para el formulario de Getnet)</span>
          <div className="flex gap-2">
            <input readOnly value={notifyUrl} className={`${field} bg-stone-50 font-mono text-sm`} onFocus={(e) => e.target.select()} />
            <button type="button" onClick={() => copy(notifyUrl)} className="shrink-0 rounded-xl border border-stone-300 px-3 text-sm font-medium text-stone-700">{copied === notifyUrl ? "✓" : "Copiar"}</button>
          </div>
        </div>
        <fieldset>
          <legend className={label}>Ambiente</legend>
          <div className="grid grid-cols-2 gap-2">
            {(["test", "production"] as const).map((e) => (
              <label key={e} className="flex cursor-pointer items-center gap-2 rounded-xl border-2 border-stone-200 px-3 py-2.5 has-[:checked]:border-brand has-[:checked]:bg-brand/10">
                <input type="radio" name="env" value={e} defaultChecked={getnet.env === e} className="accent-brand" />
                <span className="font-medium text-stone-900">{e === "test" ? "Prueba" : "Producción"}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label htmlFor="glogin" className={label}>Login</label><input id="glogin" name="login" defaultValue={getnet.login} autoComplete="off" className={field} /></div>
          <div>
            <label htmlFor="gsecret" className={label}>Clave secreta (secretKey)</label>
            <input id="gsecret" name="secret" type="password" autoComplete="new-password" placeholder={getnet.hasSecret ? "Guardada (déjala vacía para no cambiarla)" : ""} className={field} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button disabled={pending} className="rounded-xl bg-brand px-5 py-2.5 font-semibold text-black disabled:opacity-60">Guardar Getnet</button>
          {ready && <button type="button" disabled={pending} onClick={() => start(async () => notify(await setGatewayOn("getnet", !getnet.on)))} className="rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-medium text-stone-700">{getnet.on ? "Apagar en la tienda" : "Activar en la tienda"}</button>}
          {ready && <button type="button" disabled={pending} onClick={() => start(async () => notify(await disconnectGetnet()))} className="rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-medium text-stone-700">Desconectar</button>}
        </div>
      </form>

      {/* Google sign-in for customers */}
      <form action={(fd) => start(async () => notify(await saveGoogleLogin(fd)))} className="space-y-4 rounded-2xl border border-stone-200 bg-card p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-bold text-stone-900">Ingreso de clientes con Google</h2>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${google.clientId ? "bg-emerald-100 text-emerald-800" : "bg-stone-100 text-stone-600"}`}>{google.clientId ? "Activo" : "Apagado"}</span>
        </div>
        <p className="text-sm text-stone-600">Los clientes entran con un clic con su cuenta de Google y quedan conectados en su teléfono o computador. Sus datos se guardan en la base de datos.
          {google.customers > 0 && <> Clientes con cuenta: <b>{google.customers}</b>.</>}</p>
        <div><label htmlFor="gcid" className={label}>Client ID de Google</label>
          <input id="gcid" name="clientId" defaultValue={google.clientId} placeholder="123456789-abc.apps.googleusercontent.com" className={`${field} font-mono text-sm`} /></div>
        <div className="rounded-xl bg-stone-50 p-3 text-sm text-stone-600">
          <p className="mb-2">En Google Cloud, agrega estos <b>Orígenes autorizados de JavaScript</b> al Client ID:</p>
          <ul className="space-y-1">
            {google.origins.map((o) => (
              <li key={o} className="flex items-center gap-2">
                <code className="flex-1 truncate rounded bg-card px-2 py-1 text-xs">{o}</code>
                <button type="button" onClick={() => copy(o)} className="text-xs font-semibold text-brand">{copied === o ? "Copiado" : "Copiar"}</button>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-stone-500">Deja el campo vacío y guarda para apagar el ingreso con Google.</p>
        <button disabled={pending} className="rounded-xl bg-brand px-5 py-2.5 font-semibold text-black disabled:opacity-60">Guardar</button>
      </form>

      {toast && <div role="status" className={`fixed inset-x-4 bottom-6 z-50 mx-auto w-fit rounded-xl px-4 py-3 text-sm font-medium text-white shadow-lg ${toast.error ? "bg-red-500" : "bg-neutral-700"}`}>{toast.text}</div>}
    </div>
  );
}

function Check({ name, defaultChecked, title, text }: { name: string; defaultChecked: boolean; title: string; text: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl border-2 border-stone-200 p-3 has-[:checked]:border-brand has-[:checked]:bg-brand/10">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="mt-1 h-4 w-4 accent-brand" />
      <span><span className="block font-semibold text-stone-900">{title}</span><span className="block text-xs text-stone-500">{text}</span></span>
    </label>
  );
}

function Money({ id, name, value }: { id: string; name: string; value: number }) {
  const [t, setT] = useState(value ? value.toLocaleString("es-CL") : "");
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400">$</span>
      <input id={id} name={name} inputMode="numeric" value={t} placeholder="0"
        onChange={(e) => { const d = e.target.value.replace(/\D/g, ""); setT(d ? Number(d).toLocaleString("es-CL") : ""); }} className={`${field} pl-7`} />
    </div>
  );
}
