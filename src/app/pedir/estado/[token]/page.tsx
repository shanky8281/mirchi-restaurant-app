import { getT } from "@/lib/lang";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { getWebOrder, getWebStoreConfig } from "@/lib/webstore";
import { payGateway, syncOrderPayment, CANCELED_BY_CUSTOMER } from "@/lib/payments";
import { currentCustomer, storeGoogleClientId } from "@/lib/customers";
import { syncCouriers, CANCELED_BY_SHOP } from "@/lib/uber-direct";
import { CourierMap } from "./CourierMap";
import { BRAND } from "@/lib/brand";
import { clp } from "@/lib/money";
import { minutesSince } from "@/lib/time";
import { isDeliveryFee } from "@/lib/bill";
import { StorePageShell } from "../../StoreHeader";
import { TrackPurchase } from "../../AdTags";
import { RememberOrder, StatusRefresher, RetryPayment, PaymentResult, CancelUnpaid } from "./StatusClient";

export const metadata: Metadata = { title: `Tu pedido · ${BRAND.name}`, robots: { index: false } };

export default async function EstadoPage({ params }: { params: Promise<{ token: string }> }) {
  const tr = await getT();
  return (
    <Suspense fallback={<p className="p-6 text-center text-stone-500">{tr("Cargando…")}</p>}>
      <Estado params={params} />
    </Suspense>
  );
}

const COURIER_STEP: Record<string, string> = {
  pending: "Buscando un repartidor de Uber…", pickup: "El repartidor va al local a buscar tu pedido",
  pickup_complete: "El repartidor ya tiene tu pedido", dropoff: "Tu pedido va en camino",
};

const STEPS = [
  { key: "pending", title: "Recibido", text: "El local está revisando tu pedido." },
  { key: "accepted", title: "En preparación", text: "Estamos cocinando tu pedido." },
  { key: "ready", title: "Listo", text: "" },
  { key: "picked_up", title: "Entregado", text: "" },
];

async function Estado({ params }: { params: Promise<{ token: string }> }) {
  const tr = await getT();
  await connection();
  const { token } = await params;
  let order = await getWebOrder(token, tr.lang);
  if (order?.payStatus === "pending") {
    // The customer just came back from the payment page: ask how the payment went
    await syncOrderPayment(order.id).catch(() => null);
    order = await getWebOrder(token, tr.lang);
  }
  if (order?.courierStatus && ["pending", "pickup", "pickup_complete", "dropoff"].includes(order.courierStatus)) {
    // Fresh courier position for the map (also works when Uber's webhooks don't reach the hosting)
    await syncCouriers(order.id).catch(() => null);
    order = await getWebOrder(token, tr.lang);
  }
  if (!order) {
    return (
      <Shell>
        <p className="text-center text-stone-600">{tr("No encontramos este pedido.")}</p>
        <Link href="/pedir" className="mx-auto mt-4 block w-fit rounded-xl bg-brand px-5 py-3 font-semibold text-black">{tr("Ir a la tienda")}</Link>
      </Shell>
    );
  }
  const cfg = await getWebStoreConfig();
  const pickup = order.service !== "delivery";
  const waitingPay = order.payStatus === "pending" && order.status === "open" && !order.payUnsure;
  const payUnsure = order.payUnsure && order.status === "open";
  // Ordered in the chat (or the gateway did not open): the payment page was never opened
  const notPaidYet = order.payStatus === "failed" && !order.payUrl && order.status === "open";
  const payFailed = !notPaidYet && (order.payStatus === "rejected" || order.payStatus === "failed") && order.status === "open";
  // Getnet and Mercado Pago need an email: sign in (or write it) first, once per order
  const gateway = await payGateway(order.id);
  const askEmail = order.status === "open" && (waitingPay || notPaidYet || payFailed) && !order.email
    && gateway !== "webpay" && !(await currentCustomer())?.email;
  const login = askEmail ? { googleClientId: await storeGoogleClientId(), gateway: gateway === "mercadopago" ? tr("Mercado Pago") : tr("Getnet") } : null;
  const cancelled = order.state === "rejected" || order.state === "cancelled" || (order.status === "voided" && !payFailed && !notPaidYet);
  // The Uber courier was cancelled (by the restaurant or by Uber) and no new one is on the way
  const courierStopped = !cancelled && !pickup && ["canceled", "returned", "failed"].includes(order.courierStatus ?? "");
  const shopCancelled = courierStopped && order.courierError === CANCELED_BY_SHOP;
  const live = !cancelled && order.state !== "picked_up";
  // Reported to the ad tags (if the customer accepted them): only new orders, paid or to be paid at the restaurant
  const bought = !cancelled && (order.payStatus === "approved" || !order.payStatus) && minutesSince(order.openedAt) < 24 * 60;
  const dishes = order.items.filter((i) => !isDeliveryFee(i.name)).reduce((s, i) => s + i.total, 0);
  const idx = STEPS.findIndex((s) => s.key === order.state);
  const steps = STEPS.map((s) => s.key === "ready" ? { ...s, text: pickup ? tr("Puedes pasar a retirarlo.") : tr("Tu pedido va a salir.") }
    : s.key === "picked_up" ? { ...s, title: pickup ? tr("Retirado") : tr("En camino"), text: pickup ? tr("¡Que lo disfrutes!") : tr("Tu pedido va en camino.") } : s);

  return (
    <Shell>
      <RememberOrder token={token} />
      {bought && <TrackPurchase id={order.id} value={dishes} />}
      {live && <StatusRefresher token={token} />}
      <PaymentResult status={notPaidYet ? null : order.payStatus} total={clp(order.total)} />
      <p className="eyebrow text-center text-brand">{tr("Pedido")}</p>
      <p className="text-center figures mt-1 text-5xl text-stone-900">{order.code}</p>

      {waitingPay && (
        <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-center">
          <p className="font-semibold text-amber-900">{tr("Esperando la confirmación del pago…")}</p>
          <p className="mt-1 text-sm text-amber-800">{tr("Si no alcanzaste a pagar, puedes hacerlo ahora.")}</p>
          <RetryPayment login={login} token={token} label={tr("Pagar ahora")} />
        </div>
      )}
      {payUnsure && (
        <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-center" role="status">
          <p className="font-semibold text-amber-900">{tr("Estamos confirmando tu pago…")}</p>
          <p className="mt-1 text-sm text-amber-800">{tr("No pagues de nuevo. Si esto no cambia en unos minutos, llámanos.")}</p>
        </div>
      )}
      {notPaidYet && (
        <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-center">
          <p className="font-semibold text-amber-900">{tr("Falta pagar tu pedido")}</p>
          <p className="mt-1 text-sm text-amber-800">{tr("Lo enviamos al local apenas se confirme el pago de {0}.", clp(order.total))}</p>
          <RetryPayment login={login} token={token} label={tr("Pagar ahora")} auto />
        </div>
      )}
      {payFailed && (
        <div className="mt-5 rounded-2xl border border-red-200 bg-red-50 p-4 text-center">
          <p className="font-semibold text-red-800">{tr("El pago no se completó")}</p>
          <p className="mt-1 text-sm text-red-700">{tr("Tu pedido no se envió al local. Puedes intentar pagar otra vez.")}</p>
          <RetryPayment login={login} token={token} label={tr("Intentar de nuevo")} />
        </div>
      )}
      {(waitingPay || notPaidYet || payFailed) && order.discount > 0 && (
        <p className="mt-3 text-center text-sm text-stone-600">{tr("El descuento de {0} es por pagar con tarjeta guardada. De otra forma el total es {1}.", clp(order.discount), clp(order.total + order.discount))}</p>
      )}
      {(waitingPay || notPaidYet || payFailed) && <CancelUnpaid token={token} />}
      {cancelled && (
        <div className="mt-5 rounded-2xl border border-red-200 bg-red-50 p-4 text-center">
          <p className="font-semibold text-red-800">{tr("Pedido cancelado")}</p>
          {order.reason && <p className="mt-1 text-sm text-red-700">{order.reason === CANCELED_BY_CUSTOMER ? tr("Lo cancelaste antes de pagar. No se envió al local.") : tr(order.reason)}</p>}
          {order.payStatus === "approved" && <p className="mt-1 text-sm text-red-700">{tr("Te devolveremos el pago. Si tienes dudas, llámanos.")}</p>}
        </div>
      )}

      {courierStopped && (
        <div className="mt-5 rounded-2xl border border-red-200 bg-red-50 p-4 text-center">
          <p className="font-semibold text-red-800">{shopCancelled ? tr("Despacho cancelado por el local") : order.courierStatus === "returned" ? tr("El pedido volvió al local") : tr("Uber canceló el despacho")}</p>
          <p className="mt-1 text-sm text-red-700">{tr("Nos pondremos en contacto contigo{0}.{1}", order.phone ? (" " + tr("al {0}", order.phone)) : "", order.payStatus === "approved" && shopCancelled ? " " + tr("Si no se entrega, te devolveremos el pago.") : "")}</p>
        </div>
      )}

      {live && pickup && !order.payStatus && (
        <p className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-center font-semibold text-amber-900">{tr("Ven a buscar tu pedido y paga {0} en la caja del local.", clp(order.total))}</p>
      )}

      {!waitingPay && !payUnsure && !notPaidYet && !payFailed && !cancelled && !courierStopped && (
        <ol className="mt-6 space-y-3">
          {steps.map((s, i) => {
            const done = i <= idx, current = i === idx;
            return (
              <li key={s.key} className="flex gap-3">
                <span className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full text-sm font-bold ${done ? "bg-emerald-500 text-white" : "bg-stone-200 text-stone-500"} ${current ? "ring-4 ring-emerald-100" : ""}`}>{done ? "✓" : i + 1}</span>
                <span>
                  <span className={`block font-semibold ${done ? "text-stone-900" : "text-stone-400"}`}>{tr(s.title)}</span>
                  {current && s.text && <span className="block text-sm text-stone-600">{tr(s.text)}</span>}
                </span>
              </li>
            );
          })}
        </ol>
      )}

      {!cancelled && !pickup && order.map && order.courierStatus && !["canceled", "delivered", "failed", "returned"].includes(order.courierStatus) && (
        <>
          <CourierMap from={order.map.from} to={order.map.to} at={order.map.at} storeName={BRAND.name} storeLogo={BRAND.logo} />
          <p className="mt-2 text-center text-sm text-stone-600">
            {tr(COURIER_STEP[order.courierStatus] ?? "Tu pedido está en camino")}
            {order.map.eta && order.courierStatus !== "pending" ? <>{" "}{tr("· llega cerca de las")}{" "}<b>{new Date(order.map.eta).toLocaleTimeString(tr.locale, { hour: "2-digit", minute: "2-digit", timeZone: "America/Santiago" })}</b></> : null}
          </p>
        </>
      )}
      {!cancelled && !pickup && order.courierUrl && order.courierStatus !== "canceled" && order.courierStatus !== "delivered" && (
        <a href={order.courierUrl} target="_blank" rel="noreferrer" className="mt-5 flex items-center justify-between gap-3 rounded-2xl border border-stone-300 bg-card px-4 py-3 text-stone-900">
          <span>
            <span className="block font-semibold">{tr("Sigue tu pedido en el mapa")}</span>
            <span className="block text-sm text-stone-700">{order.courierName ? tr("Repartidor: {0}", order.courierName) : tr("Lo lleva un repartidor de Uber")}</span>
          </span>
          <span className="text-2xl">›</span>
        </a>
      )}
      {!cancelled && !pickup && order.courierStatus === "delivered" && <p className="mt-5 rounded-2xl bg-emerald-50 p-3 text-center font-semibold text-emerald-800">{tr("Pedido entregado. ¡Que lo disfrutes!")}</p>}

      <div className="mt-6 rounded-2xl border border-stone-200 p-4">
        <p className="text-sm text-stone-600">{pickup ? <>{tr("Retiro en local")}{cfg.address ? <>: <b>{cfg.address}</b></> : null}</> : <>{tr("Delivery a")}{" "}<b>{order.address}</b></>}</p>
        <p className="mt-1 text-sm text-stone-600">{tr("Pago: {0}", order.payStatus === "approved" ? tr("pagado online ✓") : order.payStatus ? tr("online") : tr("en el local, cuando vengas a buscarlo"))}</p>
        <ul className="mt-3 divide-y divide-stone-100">
          {order.items.filter((i) => !isDeliveryFee(i.name)).map((i, k) => (
            <li key={k} className="flex justify-between gap-3 py-2 text-sm">
              <span className="min-w-0"><b>{i.quantity}×</b> {i.name}{i.mods && <span className="block text-xs text-stone-500">{i.mods}</span>}</span>
              <span className="shrink-0 tabular-nums text-stone-700">{clp(i.total)}</span>
            </li>
          ))}
        </ul>
        {order.items.some((i) => isDeliveryFee(i.name)) && (
          <div className="mt-2 space-y-1 border-t border-stone-100 pt-2 text-sm text-stone-600">
            <p className="flex justify-between"><span>{tr("Subtotal")}</span><span className="tabular-nums">{clp(dishes)}</span></p>
            {order.items.filter((i) => isDeliveryFee(i.name)).map((i, k) => <p key={k} className="flex justify-between"><span>{i.name}</span><span className="tabular-nums">{clp(i.total)}</span></p>)}
          </div>
        )}
        {order.discount > 0 && <p className="mt-2 flex justify-between text-sm font-semibold text-emerald-700"><span>{tr("Descuento tarjeta guardada")}</span><span className="tabular-nums">−{clp(order.discount)}</span></p>}
        <p className="mt-2 flex justify-between border-t border-stone-100 pt-2 font-bold text-stone-900"><span>{order.payStatus === "approved" ? tr("Total pagado") : tr("Total")}</span><span>{clp(order.total)}</span></p>
      </div>
      <Link href="/pedir" className="mx-auto mt-6 block w-fit text-sm font-semibold text-brand">{tr("Volver a la tienda")}</Link>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <StorePageShell page="pedidos"><div id="estado" className="mx-auto max-w-md">{children}</div></StorePageShell>;
}
