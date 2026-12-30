"use client";
import { useT } from "@/components/Lang";
import { useShowPrices } from "@/components/Prices";
import { notesText } from "@/lib/i18n";
import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { clp } from "@/lib/money";
import { CHANNELS, channelBadge, channelName } from "@/lib/channels";
import type { DeliveryOrder } from "@/lib/pos";
import { SeenButton, useSoundPrefs, setSoundPref } from "@/components/sound";
import { playSound } from "@/lib/sounds";
import { acceptOrder, rejectOrder, markReady, markSent, createDeliveryOrder, requestUberCourier, cancelUberCourier, rejectReasons, type Result } from "./actions";

type Order = Omit<DeliveryOrder, "opened_at" | "state_changed_at"> & { opened_at: string; state_changed_at: string | null };

const COLUMNS = [
  { key: "pending", title: "Pendientes", head: "bg-neutral-600 text-white", ring: "border-stone-300" },
  { key: "accepted", title: "En preparación", head: "bg-orange-500 text-black", ring: "border-orange-200" },
  { key: "ready", title: "Listo para entregar", head: "bg-sky-600 text-white", ring: "border-sky-200" },
  { key: "done", title: "Enviados hoy", head: "bg-amber-400 text-black", ring: "border-amber-200" },
] as const;
const ACCEPT_MS: Record<string, number> = { ubereats: 11.5 * 60_000, rappi: 6 * 60_000 };
const APP_CHANNELS: string[] = ["ubereats", "rappi", "pedidosya"];

const INTEGRATIONS = [
  { key: "ubereats", href: "/delivery/uber", name: "Uber Eats", text: "Recibe y gestiona los pedidos de Uber Eats desde la app: aceptar, preparar y entregar.", logo: <UberLogo /> },
  { key: "rappi", href: "/delivery/rappi", name: "Rappi", text: "Recibe y gestiona los pedidos de Rappi desde la app: aceptar, preparar y entregar.", logo: <span className="text-2xl font-extrabold italic text-[#ff441f]">Rappi</span> },
  { key: "justo", href: "/delivery/justo", name: "Justo", text: "Mientras llegan las credenciales de Uber Eats, Rappi y PedidosYa: trae sus pedidos desde tu cuenta de Justo.", logo: <span className="text-2xl font-extrabold text-stone-900">Justo</span> },
  { key: "direct", href: "/delivery/uber-direct", name: "Uber Direct", text: "Repartidores de Uber para los pedidos con delivery de tu tienda web.", logo: <span className="text-center text-[17px] font-medium leading-tight text-stone-900">Uber<br /><b>Direct</b></span> },
  { key: "web", href: "/delivery/web", name: "Tienda web", text: "Tus clientes piden en tu web (retiro o delivery) y pagan online con Mercado Pago, Webpay o Getnet.", logo: <span className="rounded-lg bg-brand px-2 py-1 text-sm font-extrabold text-black">WEB</span> },
  { key: "pedidosya", href: "/delivery/pedidosya", name: "PedidosYa", text: "Recibe y gestiona los pedidos de PedidosYa desde la app.", logo: <span className="text-center text-sm font-extrabold leading-tight text-[#fa0050]">Pedidos<br />Ya</span> },
];

export function DeliveryBoard({ orders, uberConnected, rappiConnected = false, webReady = false, directReady = false, justo }: { orders: Order[]; uberConnected: boolean; rappiConnected?: boolean; webReady?: boolean; directReady?: boolean; justo: { on: boolean; lastOk: number | null; error: { at: number; message: string } | null } }) {
  const tr = useT();
  const router = useRouter();
  const [now, setNow] = useState(() => Date.now());
  const [showNew, setShowNew] = useState(false);
  const [showIntegrations, setShowIntegrations] = useState(false);
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null);
  const { on: sound } = useSoundPrefs();

  // Refresh every 8 s; tick the clocks every 15 s
  useEffect(() => {
    const r = setInterval(() => router.refresh(), 8000);
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => { clearInterval(r); clearInterval(t); };
  }, [router]);

  const notify = (r: Result) => {
    setToast(r.ok ? { text: r.message ?? tr("Listo") } : { text: r.error, error: true });
    setTimeout(() => setToast(null), r.ok ? 2500 : 6000);
  };

  const byColumn = (key: string) => orders.filter((o) =>
    key === "done" ? ["picked_up", "rejected", "cancelled"].includes(o.channel_state) : o.channel_state === key)
    .sort((a, b) => key === "done" ? (b.state_changed_at ?? "").localeCompare(a.state_changed_at ?? "") : a.opened_at.localeCompare(b.opened_at));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-bold text-stone-900">{tr("Delivery")}</h1>
        <button onClick={() => { setSoundPref("on", !sound); if (!sound) playSound("campana"); }}
          className={`rounded-xl border px-3 py-2.5 text-sm font-medium ${sound ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-stone-300 bg-card text-stone-600"}`}>
          {sound ? tr("🔔 Sonido activado") : tr("🔕 Activar sonido")}
        </button>
        <button onClick={() => setShowIntegrations(true)} className="rounded-xl border border-stone-300 bg-card px-4 py-2.5 text-sm font-semibold text-stone-800 hover:bg-stone-50">
          {tr("Integraciones")}{" "}{uberConnected || rappiConnected || justo.on ? <span className="ml-1 inline-block h-2 w-2 rounded-full bg-emerald-500" /> : null}
        </button>
        <button onClick={() => setShowNew(true)} className="rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-black shadow-sm hover:bg-brand-dark">{tr("+ Nuevo pedido")}</button>
      </div>

      {justo.on && justo.error && (
        <p role="alert" className="rounded-2xl border border-red-300 bg-red-50 p-4 text-sm text-red-800">
          <b>{tr("Los pedidos no están llegando desde Justo{0}.", justo.lastOk ? (" " + tr("hace {0}", minutesAgo(new Date(justo.lastOk).toISOString(), now))) : "")}</b>{" "}{tr("Atiéndelos en Justo mientras tanto; la app sigue intentando. {0}", tr(justo.error.message))}
        </p>
      )}

      {!uberConnected && !justo.on && (
        <button onClick={() => setShowIntegrations(true)} className="flex w-full items-center gap-3 rounded-2xl border border-dashed border-stone-300 bg-card p-4 text-left hover:border-stone-400">
          <UberLogo />
          <span className="text-sm text-stone-600"><b className="text-stone-900">{tr("Conecta Uber Eats")}</b>{" "}{tr("para recibir los pedidos aquí automáticamente. Mientras tanto puedes ingresarlos con “Nuevo pedido”.")}</span>
        </button>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map((col) => {
          const list = byColumn(col.key);
          return (
            <section key={col.key} className={`flex min-w-0 flex-col rounded-2xl border bg-card shadow-sm ${col.ring}`}>
              <h2 className={`flex items-center justify-between rounded-t-2xl px-4 py-3 text-sm font-bold uppercase tracking-wide ${col.head}`}>
                {tr(col.title)} <span className="rounded-full bg-black/25 px-2.5 py-0.5 text-xs">{list.length}</span>
              </h2>
              <div className="space-y-3 p-3">
                {list.map((o) => <OrderCard key={o.id} o={o} now={now} notify={notify} directReady={directReady} />)}
                {!list.length && <p className="py-8 text-center text-sm text-stone-400">{tr("No hay pedidos")}</p>}
              </div>
            </section>
          );
        })}
      </div>

      {showNew && <NewOrderDialog onClose={() => setShowNew(false)} />}
      {showIntegrations && <IntegrationsDialog uberConnected={uberConnected} rappiConnected={rappiConnected} webReady={webReady} directReady={directReady} justoOn={justo.on} onClose={() => setShowIntegrations(false)} />}
      {toast && (
        <div role="status" className={`fixed inset-x-4 bottom-6 z-50 mx-auto w-fit max-w-md rounded-xl px-4 py-3 text-sm font-medium text-white shadow-lg ${toast.error ? "bg-red-500" : "bg-neutral-700"}`}>{tr(toast.text)}</div>
      )}
    </div>
  );
}

function minutesAgo(iso: string, now: number) {
  const m = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

function OrderCard({ o, now, notify, directReady }: { o: Order; now: number; notify: (r: Result) => void; directReady: boolean }) {
  const tr = useT();
  const showPrices = useShowPrices();
  const [pending, start] = useTransition();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [reasons, setReasons] = useState<{ label: string; value: string }[] | null>(null);
  // Orders that came through Justo can only be rejected with one of the delivery app's own reasons
  const startReject = () => {
    setRejecting(true);
    if (o.justo_tab_id) start(async () => {
      const r = await rejectReasons(o.id);
      if ("error" in r) { notify({ ok: false, error: r.error }); setRejecting(false); } else setReasons(r);
    });
  };
  const act = (fn: () => Promise<Result>) => start(async () => notify(await fn()));
  const limit = o.channel && o.channel_order_id && !o.channel_order_id.startsWith("test-") ? ACCEPT_MS[o.channel] : undefined;
  const left = limit && o.channel_state === "pending" ? new Date(o.opened_at).getTime() + limit - now : null;
  const total = o.channel_total ?? o.total;
  const finished = ["picked_up", "rejected", "cancelled"].includes(o.channel_state);
  const stateLabel: Record<string, string> = { picked_up: tr("Entregado"), rejected: tr("Rechazado"), cancelled: o.channel === "pedidosya" ? tr("Cancelado por PedidosYa") : o.channel === "rappi" ? tr("Cancelado por Rappi") : tr("Cancelado por Uber") };

  return (
    <article className={`rounded-xl border p-3 ${o.channel_state === "pending" || o.alert ? "border-red-300 bg-red-50/60" : "border-stone-200 bg-card"} ${finished ? "opacity-75" : ""}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${channelBadge(o.channel)}`}>{tr(channelName(o.channel))}</span>
            <span className="font-mono text-sm font-bold text-stone-900">#{o.code}</span>
            {o.service === "paraLlevar" && <span className="rounded-md bg-stone-200 px-1.5 py-0.5 text-[11px] font-semibold text-stone-700">{tr("Retira")}</span>}
            {o.channel === "web" && (o.pay_status === "approved"
              ? <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-800">{tr("Pagado online")}</span>
              : <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900">{tr("Paga en el local al retirar")}</span>)}
          </div>
          <p className="mt-1 truncate font-semibold text-stone-900">{o.customer_name ?? tr("Sin nombre")}</p>
        </div>
        <div className="shrink-0 text-right">
          {showPrices && <p className="font-bold tabular-nums text-stone-900">{clp(total)}</p>}
          <p className="text-xs text-stone-500">{finished ? stateLabel[o.channel_state] : tr("hace {0}", minutesAgo(o.opened_at, now))}</p>
        </div>
      </div>

      {!!o.alert && <SeenButton tabId={o.id} className="mt-2 w-full animate-pulse rounded-lg bg-brand py-2.5 text-sm font-bold text-black" />}

      {left !== null && (
        <p className={`mt-2 rounded-lg px-2 py-1 text-xs font-semibold ${left < 3 * 60_000 ? "bg-red-500 text-white" : "bg-amber-100 text-amber-900"}`}>
          {left > 0 ? tr("Acepta en {0}:{1} o {2} lo cancela", Math.floor(left / 60000), String(Math.floor((left % 60000) / 1000)).padStart(2, "0"), tr(channelName(o.channel))) : tr("Tiempo agotado: {0} puede haberlo cancelado", tr(channelName(o.channel)))}
        </p>
      )}

      <ul className="mt-2 space-y-0.5 text-sm text-stone-700">
        {o.items.slice(0, 6).map((i, k) => (
          <li key={k} className="truncate"><b>{i.quantity}×</b> {i.name}{i.mods ? <span className="text-stone-500"> · {i.mods}</span> : null}{i.comment ? <span className="text-brand"> · {i.comment}</span> : null}{o.channel_state === "accepted" && i.kitchen_status === "ready" ? <b className="text-emerald-700"> ✓ {tr("Listo")}</b> : null}</li>
        ))}
        {o.items.length > 6 && <li className="text-stone-500">{tr("+{0} más…", o.items.length - 6)}</li>}
        {!o.items.length && <li className="text-stone-400">{tr("Sin productos todavía")}</li>}
      </ul>
      {(o.delivery_address || o.notes) && (
        <p className="mt-2 text-xs text-stone-500">{o.delivery_address && <>📍 {o.delivery_address} </>}{o.notes && <>📝 {notesText(tr, o.notes)}</>}</p>
      )}

      {o.channel === "web" && o.service === "delivery" && (directReady || o.courier_status) && !["rejected", "cancelled"].includes(o.channel_state) && (
        <CourierBox o={o} pending={pending} act={act} canRequest={directReady && o.channel_state !== "pending" && o.channel_state !== "picked_up"} />
      )}

      {o.justo_error && (
        <p className="mt-2 rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-xs text-red-800"><b>{tr("Justo no se enteró: actualiza este pedido en Justo.")}</b> {o.justo_error}</p>
      )}

      {rejecting ? (
        <div className="mt-3 space-y-2">
          {o.justo_tab_id ? (
            <select aria-label={tr("Motivo")} value={reason} onChange={(e) => setReason(e.target.value)} className="w-full rounded-lg border border-stone-300 bg-card px-3 py-2 text-sm text-stone-900">
              <option value="">{reasons ? tr("Elige el motivo") : tr("Cargando motivos…")}</option>
              {reasons?.map((r) => <option key={r.value} value={r.value}>{tr(r.label)}</option>)}
            </select>
          ) : (
            <input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder={tr("Motivo (ej: sin stock)")} className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900" />
          )}
          <div className="flex gap-2">
            <button disabled={pending || (!!o.justo_tab_id && !reason)} onClick={() => act(() => rejectOrder(o.id, reason))} className="flex-1 rounded-lg bg-brand py-2 text-sm font-semibold text-black">{o.channel_state === "pending" ? tr("Rechazar pedido") : tr("Cancelar pedido")}</button>
            <button onClick={() => setRejecting(false)} className="rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-700">{tr("Volver")}</button>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {o.channel_state === "pending" && (
            <>
              <button disabled={pending} onClick={() => act(() => acceptOrder(o.id))} className="flex-1 rounded-lg bg-emerald-600 py-2.5 text-sm font-bold text-white hover:bg-emerald-500 disabled:opacity-60">{tr("Aceptar")}</button>
              <button disabled={pending} onClick={startReject} className="rounded-lg border border-stone-300 bg-card px-3 py-2.5 text-sm font-medium text-stone-700">{tr("Rechazar")}</button>
            </>
          )}
          {o.channel_state === "accepted" && (
            <button disabled={pending} onClick={() => act(() => markReady(o.id))} className="flex-1 rounded-lg bg-sky-600 py-2.5 text-sm font-bold text-white hover:bg-sky-700 disabled:opacity-60">{tr("Listo")}</button>
          )}
          {o.channel === "ubereats" && (o.channel_state === "accepted" || o.channel_state === "ready") && (
            <button disabled={pending} onClick={startReject} className="rounded-lg border border-stone-300 bg-card px-3 py-2.5 text-sm font-medium text-stone-700">{tr("Cancelar")}</button>
          )}
          {o.channel_state === "ready" && (
            <button disabled={pending} onClick={() => act(() => markSent(o.id))} className="flex-1 rounded-lg bg-amber-400 py-2.5 text-sm font-bold text-black hover:bg-amber-500 disabled:opacity-60">{tr("Entregado al repartidor")}</button>
          )}
          {o.status === "open" && <Link prefetch={false} href={`/cuenta/${o.id}`} className="rounded-lg border border-stone-300 bg-card px-3 py-2.5 text-sm font-medium text-stone-700">{finished && o.total - o.paid > 0 ? tr("Cobrar") : tr("Ver / editar")}</Link>}
        </div>
      )}
    </article>
  );
}

const COURIER_TEXT: Record<string, string> = {
  requesting: "Pidiendo repartidor…", pending: "Buscando repartidor", pickup: "Repartidor va al local", pickup_complete: "Repartidor retiró el pedido",
  dropoff: "En camino al cliente", delivered: "Entregado al cliente", canceled: "Uber canceló el despacho", returned: "Devuelto al local", failed: "No se pudo pedir el Uber",
};

/** Uber Direct courier of a web delivery order: status, tracking link, request / cancel. */
function CourierBox({ o, pending, act, canRequest }: { o: Order; pending: boolean; act: (fn: () => Promise<Result>) => void; canRequest: boolean }) {
  const tr = useT();
  const showPrices = useShowPrices();
  const s = o.courier_status;
  let courier: { name?: string; phone?: string | null } | null = null;
  try { courier = o.courier_info ? JSON.parse(o.courier_info) : null; } catch { /* ignore */ }
  const bad = s === "failed" || s === "canceled" || s === "returned";
  const active = !!s && ["pending", "pickup", "pickup_complete", "dropoff", "requesting"].includes(s);
  return (
    <div className={`mt-2 rounded-lg border px-2.5 py-2 text-xs ${bad ? "border-red-200 bg-red-50 text-red-800" : s === "delivered" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-stone-200 bg-stone-50 text-stone-700"}`}>
      <p className="flex flex-wrap items-center gap-1.5">
        <b className="rounded bg-black px-1.5 py-0.5 text-[10px] font-bold text-white">{tr("UBER")}</b>
        <span className="font-semibold">{s ? tr(COURIER_TEXT[s] ?? s) : o.channel_state === "pending" ? tr("Se pide al aceptar") : tr("Sin repartidor")}</span>
        {showPrices && o.courier_fee != null && <span className="text-stone-500">{tr("· costo {0}", clp(o.courier_fee))}</span>}
      </p>
      {courier?.name && <p className="mt-0.5">🛵 {courier.name}{courier.phone ? <> · <a href={`tel:${courier.phone}`} className="underline">{courier.phone}</a></> : null}</p>}
      {s === "failed" && o.courier_error && <p className="mt-0.5">{o.courier_error}</p>}
      <div className="mt-1.5 flex flex-wrap gap-2">
        {o.courier_url && <a href={o.courier_url} target="_blank" rel="noreferrer" className="font-semibold underline">{tr("Seguir en el mapa")}</a>}
        {canRequest && !active && s !== "delivered" && (
          <button disabled={pending} onClick={() => act(() => requestUberCourier(o.id))} className="rounded-md bg-neutral-700 px-2.5 py-1 font-semibold text-white disabled:opacity-60">{bad ? tr("Pedir otro Uber") : tr("Pedir Uber")}</button>
        )}
        {(s === "pending" || s === "pickup") && (
          <button disabled={pending} onClick={() => { if (confirm(tr("¿Cancelar el repartidor de Uber? Uber puede cobrar si ya va en camino."))) act(() => cancelUberCourier(o.id)); }}
            className="rounded-md border border-stone-300 bg-card px-2.5 py-1 font-medium text-stone-700">{tr("Cancelar Uber")}</button>
        )}
      </div>
    </div>
  );
}

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const tr = useT();
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/70 sm:items-center sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={tr(title)} className="flex max-h-[100dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-stone-50 shadow-2xl sm:max-h-[90vh] sm:max-w-xl sm:rounded-2xl">
        <header className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
          <h2 className="font-bold uppercase tracking-wide">{tr(title)}</h2>
          <button onClick={onClose} aria-label={tr("Cerrar")} className="text-2xl leading-none">×</button>
        </header>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}

function NewOrderDialog({ onClose }: { onClose: () => void }) {
  const tr = useT();
  const [channel, setChannel] = useState<string>("ubereats");
  const [pickup, setPickup] = useState(false);
  const isApp = APP_CHANNELS.includes(channel);
  const field = "w-full rounded-xl border border-stone-300 bg-card px-3.5 py-3 text-base text-stone-900 placeholder:text-stone-400 focus:border-brand focus:outline-none";
  return (
    <Dialog title={tr("Nuevo pedido")} onClose={onClose}>
      <form action={createDeliveryOrder} className="space-y-4">
        <div>
          <p className="mb-2 text-sm font-semibold text-stone-700">{tr("¿De dónde viene?")}</p>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {CHANNELS.map((c) => (
              <label key={c.key} className={`cursor-pointer rounded-xl border px-2 py-2.5 text-center text-sm font-semibold ${channel === c.key ? "border-brand bg-brand text-black" : "border-stone-300 bg-card text-stone-700"}`}>
                <input type="radio" name="channel" value={c.key} checked={channel === c.key} onChange={() => setChannel(c.key)} className="sr-only" />{c.name}
              </label>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {[false, true].map((v) => (
            <label key={String(v)} className={`cursor-pointer rounded-xl border px-3 py-2.5 text-center text-sm font-semibold ${pickup === v ? "border-stone-900 bg-stone-900 text-page" : "border-stone-300 bg-card text-stone-700"}`}>
              <input type="radio" name="pickupChoice" checked={pickup === v} onChange={() => setPickup(v)} className="sr-only" />{v ? tr("🛍️ Retira en local") : tr("🛵 Delivery")}
            </label>
          ))}
          <input type="hidden" name="pickup" value={pickup ? "1" : "0"} />
        </div>
        {isApp && (
          <input name="code" placeholder={tr("N° de pedido {0} (opcional)", CHANNELS.find((c) => c.key === channel)?.name)} className={field} />
        )}
        <input name="name" placeholder={tr("Nombre del cliente")} className={field} />
        {!isApp && <input name="phone" type="tel" placeholder={tr("Teléfono")} className={field} />}
        {!pickup && !isApp && <input name="address" placeholder={tr("Dirección de entrega")} className={field} />}
        <input name="notes" placeholder={tr("Nota (opcional)")} className={field} />
        <p className="text-xs text-stone-500">{tr("Después eliges los platos. Se cobran con la lista de precios Delivery.")}</p>
        <div className="flex gap-3">
          <button type="button" onClick={onClose} className="flex-1 rounded-xl border border-stone-300 bg-card py-3 font-semibold text-stone-700">{tr("Cancelar")}</button>
          <button type="submit" className="flex-[2] rounded-xl bg-brand py-3 font-semibold text-black">{tr("Crear y agregar platos")}</button>
        </div>
      </form>
    </Dialog>
  );
}

function IntegrationsDialog({ uberConnected, rappiConnected, webReady, directReady, justoOn, onClose }: { uberConnected: boolean; rappiConnected: boolean; webReady: boolean; directReady: boolean; justoOn: boolean; onClose: () => void }) {
  const tr = useT();
  return (
    <Dialog title={tr("Integraciones")} onClose={onClose}>
      <div className="space-y-3">
        {INTEGRATIONS.map((it) => {
          const on = (it.key === "ubereats" && uberConnected) || (it.key === "rappi" && rappiConnected) || (it.key === "web" && webReady) || (it.key === "direct" && directReady) || (it.key === "justo" && justoOn);
          return (
            <Link key={it.key} prefetch={false} href={it.href} className="flex items-center gap-4 rounded-2xl border border-stone-200 bg-card p-4 shadow-sm hover:border-stone-400">
              <span className="grid h-16 w-20 shrink-0 place-items-center">{it.logo}</span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2">
                  <b className="text-lg text-stone-900">{it.name}</b>
                  {on
                    ? <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">{tr("Configurado")}</span>
                    : <span className="rounded-full bg-stone-200 px-2.5 py-0.5 text-xs font-semibold text-stone-700">{tr("Sin conectar")}</span>}
                </span>
                <span className="mt-1 block text-sm text-stone-600">{tr(it.text)}</span>
              </span>
              <span className="text-2xl text-stone-400">›</span>
            </Link>
          );
        })}
      </div>
    </Dialog>
  );
}

export function UberLogo() {
  const tr = useT();
  return <span className="text-[22px] font-medium leading-[0.95] tracking-tight text-stone-900">{tr("Uber")}<br /><b className="font-bold">{tr("Eats")}</b></span>;
}
