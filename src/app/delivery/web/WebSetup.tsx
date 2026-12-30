"use client";

import { useT } from "@/components/Lang";
import { useState, useTransition } from "react";
import Link from "next/link";
import type { WebStoreConfig } from "@/lib/webstore";
import type { SiteInfo } from "@/lib/site";
import { SiteEditor } from "./SiteEditor";
import { saveWebStore, setWebOpen, saveMercadoPago, disconnectMercadoPago, saveGetnet, disconnectGetnet, saveWebpay, applyWebpayTest, disconnectWebpay, setGatewayOn, saveCardKeys, disconnectCards, saveGoogleLogin, type Result } from "./actions";

const field = "w-full rounded-xl border border-stone-300 bg-card px-3.5 py-2.5 text-base text-stone-900 placeholder:text-stone-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30";
const label = "mb-1.5 block text-sm font-semibold text-stone-700";

export function WebSetup({ storeUrl, previewUrl, notifyUrl, web, mercadopago, getnet, click, webpay, site, google }: {
  storeUrl: string; previewUrl: string; notifyUrl: string; web: WebStoreConfig; mercadopago: { on: boolean; hasToken: boolean; account: string | null; test: boolean; notifyUrl: string }; getnet: { on: boolean; login: string; hasSecret: boolean; env: "test" | "production" };
  /** Getnet Click: saved cards. */ click: { on: boolean; login: string; hasSecret: boolean; env: "test" | "production"; offer: { amount: number; min: number; once: boolean } };
  webpay: { on: boolean; code: string; hasKey: boolean; env: "test" | "production"; isTest: boolean }; site: SiteInfo;
  google: { clientId: string; origins: string[]; customers: number };
}) {
  const tr = useT();
  const [pending, start] = useTransition();
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const ready = !!(getnet.login && getnet.hasSecret);
  const wpReady = !!(webpay.code && webpay.hasKey);
  const clickReady = !!(click.login && click.hasSecret);
  const mpReady = mercadopago.hasToken;
  // A gateway in test mode takes test cards: customers could "pay" without paying
  const testing = [mpReady && mercadopago.on && mercadopago.test && tr("Mercado Pago"), wpReady && webpay.on && webpay.env !== "production" && tr("Webpay"), ready && getnet.on && getnet.env !== "production" && tr("Getnet"), clickReady && click.on && click.env !== "production" && tr("Getnet Click")].filter(Boolean).join(` ${tr("y")} `);
  const notify = (r: Result) => {
    setToast(r.ok ? { text: r.message } : { text: r.error, error: true });
    setTimeout(() => setToast(null), 3000);
  };
  const copy = (t: string) => { navigator.clipboard?.writeText(t); setCopied(t); setTimeout(() => setCopied(null), 1500); };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link href="/pedidos" className="text-sm font-medium text-stone-500 hover:text-stone-900">{tr("← Pedidos")}</Link>
      <h1 className="text-2xl font-bold text-stone-900">{tr("Tienda web")}</h1>

      {/* Open / closed */}
      <section className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 shadow-sm ${web.switchOn ? "border-emerald-200 bg-emerald-50" : "border-red-200 bg-red-50"}`}>
        <div>
          <p className={`font-bold ${web.switchOn ? "text-emerald-800" : "text-red-800"}`}>{web.switchOn ? tr("● Abierta: recibiendo pedidos") : tr("● Cerrada: no se reciben pedidos")}</p>
          {!web.shopOn ? <p className="text-sm font-semibold text-red-800">{tr("Ahora cerrada: el local está apagado con el botón de arriba.")}</p> : web.switchOn && !web.open && <p className="text-sm font-semibold text-amber-800">{tr("Ahora cerrada por el horario del local.")}{" "}<Link href="/horario" className="underline">{tr("Ver Horario")}</Link></p>}
          <p className="text-sm text-stone-600">{tr("Tus clientes piden en")}{" "}<a href={storeUrl} target="_blank" className="font-semibold text-brand underline">{storeUrl.replace(/^https?:\/\//, "")}</a></p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => copy(storeUrl)} className="rounded-lg border border-stone-300 bg-card px-3 py-2 text-sm font-medium text-stone-700">{copied === storeUrl ? tr("✓ Copiado") : tr("Copiar enlace")}</button>
          <button disabled={pending} onClick={() => start(async () => notify(await setWebOpen(!web.switchOn)))}
            className={`rounded-lg px-4 py-2 text-sm font-bold text-white ${web.switchOn ? "bg-red-500" : "bg-emerald-600"}`}>{web.switchOn ? tr("Cerrar tienda") : tr("Abrir tienda")}</button>
        </div>
      </section>

      {/* Store settings */}
      <form action={(fd) => start(async () => notify(await saveWebStore(fd)))} className="space-y-4 rounded-2xl border border-stone-200 bg-card p-5 shadow-sm">
        <h2 className="text-lg font-bold text-stone-900">{tr("Cómo reciben los pedidos")}</h2>
        <input type="hidden" name="open" value={web.switchOn ? "on" : ""} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Check name="pickup" defaultChecked={web.pickup} title={tr("Retiro en local")} text={tr("El cliente pasa a buscar su pedido.")} />
          <Check name="delivery" defaultChecked={web.delivery} title={tr("Delivery")} text={(mpReady && mercadopago.on) || (ready && getnet.on) || (wpReady && webpay.on) ? tr("Se paga siempre online.") : tr("Necesita Mercado Pago, Webpay o Getnet (se paga online).")} />
          <Check name="payLocal" defaultChecked={web.payAtPickup} title={tr("Pagar en el local al retirar")} text={tr("Solo para quien viene a buscar su pedido. El delivery siempre se paga online.")} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label htmlFor="fee" className={label}>{tr("Costo de despacho")}</label><Money id="fee" name="deliveryFee" value={web.deliveryFee} /></div>
          <div><label htmlFor="min" className={label}>{tr("Pedido mínimo")}</label><Money id="min" name="minOrder" value={web.minOrder} /></div>
          <div><label htmlFor="etap" className={label}>{tr("Tiempo de retiro")}</label><input id="etap" name="etaPickup" defaultValue={web.etaPickup} className={field} /></div>
          <div><label htmlFor="etad" className={label}>{tr("Tiempo de delivery")}</label><input id="etad" name="etaDelivery" defaultValue={web.etaDelivery} className={field} /></div>
        </div>
        <div><label htmlFor="msg" className={label}>{tr("Mensaje en la tienda")}{" "}<span className="font-normal text-stone-400">{tr("(opcional)")}</span></label><input id="msg" name="message" defaultValue={web.message} placeholder={tr("Ej: Despacho solo en Providencia y Ñuñoa")} className={field} /></div>
        <p className="text-xs text-stone-500">{tr("Los platos y precios son los de la lista")}{" "}<b>{tr("Delivery")}</b>{" "}{tr("en Menú, con sus horarios.")}</p>
        <button disabled={pending} className="rounded-xl bg-brand px-5 py-2.5 font-semibold text-black disabled:opacity-60">{tr("Guardar")}</button>
      </form>

      <Link href="/delivery/web/qr" className="flex items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-card p-5 shadow-sm hover:border-brand">
        <span><b className="block text-lg text-stone-900">{tr("QR para las mesas")}</b><span className="text-sm text-stone-600">{tr("Carta, Wi‑Fi, Club Pica, opiniones, reseñas e Instagram en el teléfono del cliente.")}</span></span>
        <span aria-hidden className="text-2xl text-stone-400">›</span>
      </Link>

      <SiteEditor site={site} previewUrl={previewUrl} notify={notify} />

      {testing && (
        <p className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <b>{tr("{0} en modo prueba.", testing)}</b>{" "}{tr("Mientras esté así, un cliente puede elegirlo y su pedido llega como pagado, pero sin dinero real. Apágalo antes de abrir la tienda al público.")}
        </p>
      )}

      {/* Mercado Pago */}
      <form action={(fd) => start(async () => notify(await saveMercadoPago(fd)))} className="space-y-4 rounded-2xl border border-stone-200 bg-card p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-bold text-stone-900">{tr("Pago online con Mercado Pago")}</h2>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${mpReady && mercadopago.on ? "bg-emerald-100 text-emerald-800" : "bg-stone-200 text-stone-700"}`}>
            {mpReady && !mercadopago.on ? tr("Apagado (claves guardadas)") : mpReady ? (mercadopago.test ? tr("Modo prueba") : tr("Activo")) : tr("Sin configurar")}
          </span>
          {mercadopago.account && <span className="text-sm text-stone-500">{tr("Cuenta: {0}", mercadopago.account)}</span>}
        </div>
        <p className="text-sm text-stone-600">{tr("El cliente paga con tarjeta o con su saldo de Mercado Pago, y el dinero llega a tu cuenta de Mercado Pago. Si hay varios medios activos, el cliente elige.")}</p>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-stone-600">
          <li>{tr("Entra a")}{" "}<a href="https://www.mercadopago.cl/developers/panel/app" target="_blank" rel="noreferrer" className="font-semibold text-brand underline">{tr("Tus integraciones")}</a>{" "}{tr("con la cuenta de Mercado Pago del restaurante y crea una aplicación con")}{" "}<b>{tr("Checkout Pro")}</b>{" "}{tr("(API de Orders). Haz una para cada restaurante.")}</li>
          <li>{tr("En la aplicación, abre")}{" "}<b>{tr("Credenciales de producción")}</b>{" "}{tr("y actívalas.")}</li>
          <li>{tr("Copia el")}{" "}<b>{tr("Access Token")}</b>{" "}{tr("(empieza con APP_USR-), pégalo aquí y guarda: comprobamos al momento que funcione. No lo compartas con nadie.")}</li>
          <li>{tr("En la aplicación, abre")}{" "}<b>{tr("Webhooks")}</b>{tr(", modo producción, pega la URL de abajo y marca solo el evento")}{" "}<b>{tr("Order (Mercado Pago)")}</b>{tr(". Así el pago se confirma aunque el cliente cierre la página.")}</li>
          <li>{tr("Haz un pedido barato en tu tienda y págalo con una tarjeta de verdad. Después puedes devolverlo desde Mercado Pago.")}</li>
        </ol>
        <div>
          <span className={label}>{tr("URL para Webhooks")}</span>
          <div className="flex gap-2">
            <input readOnly aria-label={tr("URL para Webhooks")} value={mercadopago.notifyUrl} className={`${field} bg-stone-50 font-mono text-sm`} onFocus={(e) => e.target.select()} />
            <button type="button" onClick={() => copy(mercadopago.notifyUrl)} className="shrink-0 rounded-xl border border-stone-300 px-3 text-sm font-medium text-stone-700">{copied === mercadopago.notifyUrl ? "✓" : tr("Copiar")}</button>
          </div>
        </div>
        <div>
          <label htmlFor="mptoken" className={label}>{tr("Access Token")}</label>
          <input id="mptoken" name="token" type="password" autoComplete="new-password" placeholder={mpReady ? tr("Guardado (pega otro para cambiarlo)") : tr("APP_USR-…")} className={field} />
        </div>
        <div className="flex flex-wrap gap-2">
          <button disabled={pending} className="rounded-xl bg-brand px-5 py-2.5 font-semibold text-black disabled:opacity-60">{tr("Guardar Mercado Pago")}</button>
          {mpReady && <SwitchButton on={mercadopago.on} disabled={pending} onClick={() => start(async () => notify(await setGatewayOn("mercadopago", !mercadopago.on)))} />}
          {mpReady && <button type="button" disabled={pending} onClick={() => start(async () => notify(await disconnectMercadoPago()))} className="rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-medium text-stone-700">{tr("Desconectar")}</button>}
        </div>
      </form>

      {/* Webpay (Transbank) */}
      <form action={(fd) => start(async () => notify(await saveWebpay(fd)))} className="space-y-4 rounded-2xl border border-stone-200 bg-card p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-bold text-stone-900">{tr("Pago online con Webpay (Transbank)")}</h2>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${wpReady && webpay.on ? "bg-emerald-100 text-emerald-800" : "bg-stone-200 text-stone-700"}`}>
            {wpReady && !webpay.on ? tr("Apagado (claves guardadas)") : wpReady ? (webpay.env === "production" ? tr("Activo (producción)") : webpay.isTest ? tr("Modo prueba (comercio de prueba)") : tr("Modo prueba")) : tr("Sin configurar")}
          </span>
        </div>
        <p className="text-sm text-stone-600">{tr("Si hay varios medios de pago activos, el cliente elige con cuál pagar.")}</p>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-stone-600">
          <li>{tr("Para probar ahora, toca")}{" "}<b>{tr("“Usar comercio de prueba”")}</b>{tr(". No se cobra dinero real.")}</li>
          <li>{tr("Haz un pedido en tu tienda, elige Webpay y paga con la tarjeta de prueba Visa")}{" "}<b>4051 8856 0044 6623</b>{" "}{tr("(CVV 123, cualquier fecha futura). Si pide RUT y clave:")}{" "}<b>11.111.111-1</b> y <b>123</b>.</li>
          <li>{tr("Con tu contrato Webpay Plus, Transbank te da el")}{" "}<b>{tr("código de comercio")}</b>{" "}{tr("(12 números). Haz el proceso de validación de Transbank para recibir la")}{" "}<b>{tr("API Key")}</b>{" "}{tr("de producción.")}</li>
          <li>{tr("Pega aquí el código de comercio y la API Key, elige “Producción” y guarda.")}</li>
        </ol>
        <fieldset>
          <legend className={label}>{tr("Ambiente")}</legend>
          <div className="grid grid-cols-2 gap-2">
            {(["test", "production"] as const).map((e) => (
              <label key={e} className="flex cursor-pointer items-center gap-2 rounded-xl border-2 border-stone-200 px-3 py-2.5 has-[:checked]:border-brand has-[:checked]:bg-brand/10">
                <input type="radio" name="env" value={e} defaultChecked={webpay.env === e} className="accent-brand" />
                <span className="font-medium text-stone-900">{e === "test" ? tr("Prueba") : tr("Producción")}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label htmlFor="wcode" className={label}>{tr("Código de comercio")}</label><input id="wcode" name="code" inputMode="numeric" defaultValue={webpay.code} autoComplete="off" placeholder="5970…" className={field} /></div>
          <div>
            <label htmlFor="wkey" className={label}>{tr("API Key (Api Key Secret)")}</label>
            <input id="wkey" name="key" type="password" autoComplete="new-password" placeholder={webpay.hasKey ? tr("Guardada (déjala vacía para no cambiarla)") : ""} className={field} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button disabled={pending} className="rounded-xl bg-brand px-5 py-2.5 font-semibold text-black disabled:opacity-60">{tr("Guardar Webpay")}</button>
          <button type="button" disabled={pending} onClick={() => start(async () => notify(await applyWebpayTest()))} className="rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-medium text-stone-700">{tr("Usar comercio de prueba")}</button>
          {wpReady && <SwitchButton on={webpay.on} disabled={pending} onClick={() => start(async () => notify(await setGatewayOn("webpay", !webpay.on)))} />}
          {wpReady && <button type="button" disabled={pending} onClick={() => start(async () => notify(await disconnectWebpay()))} className="rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-medium text-stone-700">{tr("Desconectar")}</button>}
        </div>
      </form>

      {/* Getnet */}
      <form action={(fd) => start(async () => notify(await saveGetnet(fd)))} className="space-y-4 rounded-2xl border border-stone-200 bg-card p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-bold text-stone-900">{tr("Pago online con Getnet")}</h2>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${ready && getnet.on ? "bg-emerald-100 text-emerald-800" : "bg-stone-200 text-stone-700"}`}>
            {ready && !getnet.on ? tr("Apagado (claves guardadas)") : ready ? (getnet.env === "production" ? tr("Activo (producción)") : tr("Modo prueba")) : tr("Sin configurar")}
          </span>
        </div>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-stone-600">
          <li>{tr("En")}{" "}<a href="https://www.getnet.cl/developers" target="_blank" className="font-semibold text-brand underline">{tr("getnet.cl/developers")}</a>{" "}{tr("copia el")}{" "}<b>{tr("login")}</b>{" "}{tr("y la")}{" "}<b>{tr("clave secreta")}</b>{" "}{tr("del ambiente de prueba y pégalos aquí con “Prueba”.")}</li>
          <li>{tr("Haz un pedido en tu tienda y paga con la tarjeta de prueba Visa 4111 1111 1111 1111 (CVV 123, cualquier fecha futura).")}</li>
          <li>{tr("Envía el “Formulario de Validación” a integracionweb@getnet.cl. Como URL de notificación usa la de abajo.")}</li>
          <li>{tr("Cuando Getnet te mande las credenciales de producción, pégalas aquí y elige “Producción”.")}</li>
        </ol>
        <div>
          <span className={label}>{tr("URL de notificación (para el formulario de Getnet)")}</span>
          <div className="flex gap-2">
            <input readOnly value={notifyUrl} className={`${field} bg-stone-50 font-mono text-sm`} onFocus={(e) => e.target.select()} />
            <button type="button" onClick={() => copy(notifyUrl)} className="shrink-0 rounded-xl border border-stone-300 px-3 text-sm font-medium text-stone-700">{copied === notifyUrl ? "✓" : tr("Copiar")}</button>
          </div>
        </div>
        <fieldset>
          <legend className={label}>{tr("Ambiente")}</legend>
          <div className="grid grid-cols-2 gap-2">
            {(["test", "production"] as const).map((e) => (
              <label key={e} className="flex cursor-pointer items-center gap-2 rounded-xl border-2 border-stone-200 px-3 py-2.5 has-[:checked]:border-brand has-[:checked]:bg-brand/10">
                <input type="radio" name="env" value={e} defaultChecked={getnet.env === e} className="accent-brand" />
                <span className="font-medium text-stone-900">{e === "test" ? tr("Prueba") : tr("Producción")}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label htmlFor="glogin" className={label}>{tr("Login")}</label><input id="glogin" name="login" defaultValue={getnet.login} autoComplete="off" className={field} /></div>
          <div>
            <label htmlFor="gsecret" className={label}>{tr("Clave secreta (secretKey)")}</label>
            <input id="gsecret" name="secret" type="password" autoComplete="new-password" placeholder={getnet.hasSecret ? tr("Guardada (déjala vacía para no cambiarla)") : ""} className={field} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button disabled={pending} className="rounded-xl bg-brand px-5 py-2.5 font-semibold text-black disabled:opacity-60">{tr("Guardar Getnet")}</button>
          {ready && <SwitchButton on={getnet.on} disabled={pending} onClick={() => start(async () => notify(await setGatewayOn("getnet", !getnet.on)))} />}
          {ready && <button type="button" disabled={pending} onClick={() => start(async () => notify(await disconnectGetnet()))} className="rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-medium text-stone-700">{tr("Desconectar")}</button>}
        </div>
      </form>

      {/* Saved cards (Getnet Click) */}
      <form action={(fd) => start(async () => notify(await saveCardKeys(fd)))} className="space-y-4 rounded-2xl border border-stone-200 bg-card p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-bold text-stone-900">{tr("Pago con un toque: tarjeta guardada (Getnet Click)")}</h2>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${clickReady && click.on ? "bg-emerald-100 text-emerald-800" : "bg-stone-200 text-stone-700"}`}>
            {clickReady && !click.on ? tr("Apagado (claves guardadas)") : clickReady ? (click.env === "production" ? tr("Activo (producción)") : tr("Modo prueba")) : tr("Sin configurar")}
          </span>
        </div>
        <p className="text-sm text-stone-600">{tr("El cliente guarda su tarjeta una vez en la página de Getnet y después paga con un toque, sin pasar por el banco. Funciona para clientes que entran con Google, junto a otro medio de pago online.")}</p>
        {!google.clientId && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">{tr("Primero activa el ingreso de clientes con Google, más abajo.")}</p>}
        <ol className="list-decimal space-y-1 pl-5 text-sm text-stone-600">
          <li>{tr("Pide Getnet Click a tu ejecutivo de Getnet. Pregunta también el monto máximo por compra: sobre ese monto Getnet rechaza el cobro.")}</li>
          <li>{tr("Envía el formulario de validación de Getnet Click a integracionweb@getnet.cl. Usa la misma URL de notificación de Getnet, más arriba.")}</li>
          <li>{tr("Getnet te manda un login y una clave secreta propios de Getnet Click. Pégalos aquí, elige “Producción” y guarda.")}</li>
          <li>{tr("Toca “Activar en la tienda” y haz un pedido barato con tu tarjeta.")}</li>
        </ol>
        <fieldset>
          <legend className={label}>{tr("Ambiente")}</legend>
          <div className="grid grid-cols-2 gap-2">
            {(["test", "production"] as const).map((e) => (
              <label key={e} className="flex cursor-pointer items-center gap-2 rounded-xl border-2 border-stone-200 px-3 py-2.5 has-[:checked]:border-brand has-[:checked]:bg-brand/10">
                <input type="radio" name="env" value={e} defaultChecked={click.env === e} className="accent-brand" />
                <span className="font-medium text-stone-900">{e === "test" ? tr("Prueba") : tr("Producción")}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label htmlFor="clogin" className={label}>{tr("Login")}</label><input id="clogin" name="login" defaultValue={click.login} autoComplete="off" className={field} /></div>
          <div>
            <label htmlFor="csecret" className={label}>{tr("Clave secreta (secretKey)")}</label>
            <input id="csecret" name="secret" type="password" autoComplete="new-password" placeholder={click.hasSecret ? tr("Guardada (déjala vacía para no cambiarla)") : ""} className={field} />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label htmlFor="cdisc" className={label}>{tr("Descuento por pagar con tarjeta guardada")}</label><Money id="cdisc" name="discount" value={click.offer.amount} /></div>
          <div><label htmlFor="cmin" className={label}>{tr("En pedidos desde (sin contar el despacho)")}</label><Money id="cmin" name="discountMin" value={click.offer.min} /></div>
        </div>
        <Check name="discountOnce" defaultChecked={click.offer.once} title={tr("Una sola vez por cliente")} text={tr("Si lo desmarcas, el descuento se aplica en cada pedido. Con descuento 0 no hay promoción.")} />
        <div className="flex flex-wrap gap-2">
          <button disabled={pending} className="rounded-xl bg-brand px-5 py-2.5 font-semibold text-black disabled:opacity-60">{tr("Guardar Getnet Click")}</button>
          {clickReady && <SwitchButton on={click.on} disabled={pending} onClick={() => start(async () => notify(await setGatewayOn("getnet_click", !click.on)))} />}
          {clickReady && <button type="button" disabled={pending} onClick={() => start(async () => notify(await disconnectCards()))} className="rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-medium text-stone-700">{tr("Desconectar")}</button>}
        </div>
      </form>

      {/* Google sign-in for customers */}
      <form action={(fd) => start(async () => notify(await saveGoogleLogin(fd)))} className="space-y-4 rounded-2xl border border-stone-200 bg-card p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-bold text-stone-900">{tr("Ingreso de clientes con Google")}</h2>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${google.clientId ? "bg-emerald-100 text-emerald-800" : "bg-stone-100 text-stone-600"}`}>{google.clientId ? tr("Activo") : tr("Apagado")}</span>
        </div>
        <p className="text-sm text-stone-600">{tr("Los clientes entran con un clic con su cuenta de Google y quedan conectados en su teléfono o computador. Sus datos se guardan en la base de datos.")}
          {google.customers > 0 && <>{" "}{tr("Clientes con cuenta:")}{" "}<b>{google.customers}</b>.</>}</p>
        <div><label htmlFor="gcid" className={label}>{tr("Client ID de Google")}</label>
          <input id="gcid" name="clientId" defaultValue={google.clientId} placeholder={tr("123456789-abc.apps.googleusercontent.com")} className={`${field} font-mono text-sm`} /></div>
        <div className="rounded-xl bg-stone-50 p-3 text-sm text-stone-600">
          <p className="mb-2">{tr("En Google Cloud, agrega estos")}{" "}<b>{tr("Orígenes autorizados de JavaScript")}</b>{" "}{tr("al Client ID:")}</p>
          <ul className="space-y-1">
            {google.origins.map((o) => (
              <li key={o} className="flex items-center gap-2">
                <code className="flex-1 truncate rounded bg-card px-2 py-1 text-xs">{o}</code>
                <button type="button" onClick={() => copy(o)} className="text-xs font-semibold text-brand">{copied === o ? tr("Copiado") : tr("Copiar")}</button>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-stone-500">{tr("Deja el campo vacío y guarda para apagar el ingreso con Google.")}</p>
        <button disabled={pending} className="rounded-xl bg-brand px-5 py-2.5 font-semibold text-black disabled:opacity-60">{tr("Guardar")}</button>
      </form>

      {toast && <div role="status" className={`fixed inset-x-4 bottom-6 z-50 mx-auto w-fit rounded-xl px-4 py-3 text-sm font-medium text-white shadow-lg ${toast.error ? "bg-red-500" : "bg-neutral-700"}`}>{tr(toast.text)}</div>}
    </div>
  );
}

/** Green while customers can use it, red while it is stopped. */
function SwitchButton({ on, disabled, onClick }: { on: boolean; disabled: boolean; onClick: () => void }) {
  const tr = useT();
  return (
    <button type="button" disabled={disabled} onClick={onClick} className={`rounded-xl px-4 py-2 text-left text-white disabled:opacity-60 ${on ? "bg-emerald-600" : "bg-red-500"}`}>
      <span className="block text-xs">{on ? tr("● Abierto en la web") : tr("● Detenido en la web")}</span>
      <span className="block text-sm font-bold">{on ? tr("Apagar en la tienda") : tr("Activar en la tienda")}</span>
    </button>
  );
}

function Check({ name, defaultChecked, title, text }: { name: string; defaultChecked: boolean; title: string; text: string }) {
  const tr = useT();
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl border-2 border-stone-200 p-3 has-[:checked]:border-brand has-[:checked]:bg-brand/10">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="mt-1 h-4 w-4 accent-brand" />
      <span><span className="block font-semibold text-stone-900">{tr(title)}</span><span className="block text-xs text-stone-500">{tr(text)}</span></span>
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
