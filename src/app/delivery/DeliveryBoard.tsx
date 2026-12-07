"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { clp } from "@/lib/money";
import { CHANNELS, channelBadge, channelName } from "@/lib/channels";
import type { DeliveryOrder } from "@/lib/pos";
import { acceptOrder, rejectOrder, markReady, markSent, createDeliveryOrder, type Result } from "./actions";

type Order = Omit<DeliveryOrder, "opened_at" | "state_changed_at"> & { opened_at: string; state_changed_at: string | null };

const COLUMNS = [
  { key: "pending", title: "Pendientes", head: "bg-stone-700 text-white", ring: "border-stone-300" },
  { key: "accepted", title: "En preparación", head: "bg-orange-500 text-white", ring: "border-orange-200" },
  { key: "ready", title: "Listo para entregar", head: "bg-sky-600 text-white", ring: "border-sky-200" },
  { key: "done", title: "Enviados hoy", head: "bg-amber-400 text-stone-900", ring: "border-amber-200" },
] as const;
const UBER_ACCEPT_MS = 11.5 * 60_000;
const APP_CHANNELS: string[] = ["ubereats", "rappi", "pedidosya"];

const INTEGRATIONS = [
  { key: "ubereats", href: "/delivery/uber", name: "Uber Eats", text: "Recibe y gestiona los pedidos de Uber Eats desde Casa Aji: aceptar, preparar y entregar.", logo: <UberLogo /> },
  { key: "rappi", href: "/delivery/rappi", name: "Rappi", text: "Recibe y gestiona los pedidos de Rappi desde Casa Aji.", logo: <span className="text-2xl font-extrabold italic text-[#ff441f]">Rappi</span> },
  { key: "web", href: "/delivery/web", name: "Tienda web", text: "Tus clientes piden en tu web (retiro o delivery) y pagan online con Getnet.", logo: <span className="rounded-lg bg-red-600 px-2 py-1 text-sm font-extrabold text-white">WEB</span> },
  { key: "pedidosya", href: "/delivery/pedidosya", name: "PedidosYa", text: "Recibe y gestiona los pedidos de PedidosYa desde Casa Aji.", logo: <span className="text-center text-sm font-extrabold leading-tight text-[#fa0050]">Pedidos<br />Ya</span> },
];

export function DeliveryBoard({ orders, uberConnected, webReady = false }: { orders: Order[]; uberConnected: boolean; webReady?: boolean }) {
  const router = useRouter();
  const [now, setNow] = useState(() => Date.now());
  const [showNew, setShowNew] = useState(false);
  const [showIntegrations, setShowIntegrations] = useState(false);
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null);
  const [sound, setSound] = useState(false);
  const pendingCount = orders.filter((o) => o.channel_state === "pending").length;
  const lastPending = useRef(pendingCount);

  // Refresh every 8 s; tick the clocks every 15 s
  useEffect(() => {
    const r = setInterval(() => router.refresh(), 8000);
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => { clearInterval(r); clearInterval(t); };
  }, [router]);

  // Beep when a new order arrives
  useEffect(() => {
    if (pendingCount > lastPending.current && sound) beep();
    lastPending.current = pendingCount;
  }, [pendingCount, sound]);

  const notify = (r: Result) => {
    setToast(r.ok ? { text: r.message ?? "Listo" } : { text: r.error, error: true });
    setTimeout(() => setToast(null), r.ok ? 2500 : 6000);
  };

  const byColumn = (key: string) => orders.filter((o) =>
    key === "done" ? ["picked_up", "rejected", "cancelled"].includes(o.channel_state) : o.channel_state === key)
    .sort((a, b) => key === "done" ? (b.state_changed_at ?? "").localeCompare(a.state_changed_at ?? "") : a.opened_at.localeCompare(b.opened_at));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-bold text-stone-900">Delivery</h1>
        <button onClick={() => { setSound((s) => !s); if (!sound) beep(); }}
          className={`rounded-xl border px-3 py-2.5 text-sm font-medium ${sound ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-stone-300 bg-white text-stone-600"}`}>
          {sound ? "🔔 Sonido activado" : "🔕 Activar sonido"}
        </button>
        <button onClick={() => setShowIntegrations(true)} className="rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold text-stone-800 hover:bg-stone-50">
          Integraciones {uberConnected ? <span className="ml-1 inline-block h-2 w-2 rounded-full bg-emerald-500" /> : null}
        </button>
        <button onClick={() => setShowNew(true)} className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-red-700">+ Nuevo pedido</button>
      </div>

      {!uberConnected && (
        <button onClick={() => setShowIntegrations(true)} className="flex w-full items-center gap-3 rounded-2xl border border-dashed border-stone-300 bg-white p-4 text-left hover:border-stone-400">
          <UberLogo />
          <span className="text-sm text-stone-600"><b className="text-stone-900">Conecta Uber Eats</b> para recibir los pedidos aquí automáticamente. Mientras tanto puedes ingresarlos con “Nuevo pedido”.</span>
        </button>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map((col) => {
          const list = byColumn(col.key);
          return (
            <section key={col.key} className={`flex min-w-0 flex-col rounded-2xl border bg-white shadow-sm ${col.ring}`}>
              <h2 className={`flex items-center justify-between rounded-t-2xl px-4 py-3 text-sm font-bold uppercase tracking-wide ${col.head}`}>
                {col.title} <span className="rounded-full bg-white/25 px-2.5 py-0.5 text-xs">{list.length}</span>
              </h2>
              <div className="space-y-3 p-3">
                {list.map((o) => <OrderCard key={o.id} o={o} now={now} notify={notify} />)}
                {!list.length && <p className="py-8 text-center text-sm text-stone-400">No hay pedidos</p>}
              </div>
            </section>
          );
        })}
      </div>

      {showNew && <NewOrderDialog onClose={() => setShowNew(false)} />}
      {showIntegrations && <IntegrationsDialog uberConnected={uberConnected} webReady={webReady} onClose={() => setShowIntegrations(false)} />}
      {toast && (
        <div role="status" className={`fixed inset-x-4 bottom-6 z-50 mx-auto w-fit max-w-md rounded-xl px-4 py-3 text-sm font-medium text-white shadow-lg ${toast.error ? "bg-red-600" : "bg-stone-900"}`}>{toast.text}</div>
      )}
    </div>
  );
}

function minutesAgo(iso: string, now: number) {
  const m = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

function OrderCard({ o, now, notify }: { o: Order; now: number; notify: (r: Result) => void }) {
  const [pending, start] = useTransition();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const act = (fn: () => Promise<Result>) => start(async () => notify(await fn()));
  const isUberLive = o.channel === "ubereats" && !!o.channel_order_id;
  const left = isUberLive && o.channel_state === "pending" ? new Date(o.opened_at).getTime() + UBER_ACCEPT_MS - now : null;
  const total = o.channel_total ?? o.total;
  const finished = ["picked_up", "rejected", "cancelled"].includes(o.channel_state);
  const stateLabel: Record<string, string> = { picked_up: "Entregado", rejected: "Rechazado", cancelled: "Cancelado por Uber" };

  return (
    <article className={`rounded-xl border p-3 ${o.channel_state === "pending" ? "border-red-300 bg-red-50/60" : "border-stone-200 bg-white"} ${finished ? "opacity-75" : ""}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${channelBadge(o.channel)}`}>{channelName(o.channel)}</span>
            <span className="font-mono text-sm font-bold text-stone-900">#{o.code}</span>
            {o.service === "paraLlevar" && <span className="rounded-md bg-stone-200 px-1.5 py-0.5 text-[11px] font-semibold text-stone-700">Retira</span>}
            {o.channel === "web" && (o.pay_status === "approved"
              ? <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-800">Pagado online</span>
              : <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900">Paga al retirar</span>)}
          </div>
          <p className="mt-1 truncate font-semibold text-stone-900">{o.customer_name ?? "Sin nombre"}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="font-bold tabular-nums text-stone-900">{clp(total)}</p>
          <p className="text-xs text-stone-500">{finished ? stateLabel[o.channel_state] : `hace ${minutesAgo(o.opened_at, now)}`}</p>
        </div>
      </div>

      {left !== null && (
        <p className={`mt-2 rounded-lg px-2 py-1 text-xs font-semibold ${left < 3 * 60_000 ? "bg-red-600 text-white" : "bg-amber-100 text-amber-900"}`}>
          {left > 0 ? `Acepta en ${Math.floor(left / 60000)}:${String(Math.floor((left % 60000) / 1000)).padStart(2, "0")} o Uber lo cancela` : "Tiempo agotado: Uber puede haberlo cancelado"}
        </p>
      )}

      <ul className="mt-2 space-y-0.5 text-sm text-stone-700">
        {o.items.slice(0, 6).map((i, k) => (
          <li key={k} className="truncate"><b>{i.quantity}×</b> {i.name}{i.mods ? <span className="text-stone-500"> · {i.mods}</span> : null}{i.comment ? <span className="text-red-700"> · {i.comment}</span> : null}</li>
        ))}
        {o.items.length > 6 && <li className="text-stone-500">+{o.items.length - 6} más…</li>}
        {!o.items.length && <li className="text-stone-400">Sin productos todavía</li>}
      </ul>
      {(o.delivery_address || o.notes) && (
        <p className="mt-2 text-xs text-stone-500">{o.delivery_address && <>📍 {o.delivery_address} </>}{o.notes && <>📝 {o.notes}</>}</p>
      )}

      {rejecting ? (
        <div className="mt-3 space-y-2">
          <input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motivo (ej: sin stock)" className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900" />
          <div className="flex gap-2">
            <button disabled={pending} onClick={() => act(() => rejectOrder(o.id, reason))} className="flex-1 rounded-lg bg-red-600 py-2 text-sm font-semibold text-white">Rechazar pedido</button>
            <button onClick={() => setRejecting(false)} className="rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-700">Volver</button>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {o.channel_state === "pending" && (
            <>
              <button disabled={pending} onClick={() => act(() => acceptOrder(o.id))} className="flex-1 rounded-lg bg-emerald-600 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60">Aceptar</button>
              <button disabled={pending} onClick={() => setRejecting(true)} className="rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm font-medium text-stone-700">Rechazar</button>
            </>
          )}
          {o.channel_state === "accepted" && (
            <button disabled={pending} onClick={() => act(() => markReady(o.id))} className="flex-1 rounded-lg bg-sky-600 py-2.5 text-sm font-bold text-white hover:bg-sky-700 disabled:opacity-60">Listo</button>
          )}
          {o.channel_state === "ready" && (
            <button disabled={pending} onClick={() => act(() => markSent(o.id))} className="flex-1 rounded-lg bg-amber-400 py-2.5 text-sm font-bold text-stone-900 hover:bg-amber-500 disabled:opacity-60">Entregado al repartidor</button>
          )}
          {o.status === "open" && <Link href={`/cuenta/${o.id}`} className="rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm font-medium text-stone-700">{finished && o.total - o.paid > 0 ? "Cobrar" : "Ver / editar"}</Link>}
        </div>
      )}
    </article>
  );
}

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 sm:items-center sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={title} className="flex max-h-[100dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-stone-50 shadow-2xl sm:max-h-[90vh] sm:max-w-xl sm:rounded-2xl">
        <header className="flex items-center justify-between bg-stone-900 px-5 py-4 text-white">
          <h2 className="font-bold uppercase tracking-wide">{title}</h2>
          <button onClick={onClose} aria-label="Cerrar" className="text-2xl leading-none">×</button>
        </header>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}

function NewOrderDialog({ onClose }: { onClose: () => void }) {
  const [channel, setChannel] = useState<string>("ubereats");
  const [pickup, setPickup] = useState(false);
  const isApp = APP_CHANNELS.includes(channel);
  const field = "w-full rounded-xl border border-stone-300 bg-white px-3.5 py-3 text-base text-stone-900 placeholder:text-stone-400 focus:border-red-500 focus:outline-none";
  return (
    <Dialog title="Nuevo pedido" onClose={onClose}>
      <form action={createDeliveryOrder} className="space-y-4">
        <div>
          <p className="mb-2 text-sm font-semibold text-stone-700">¿De dónde viene?</p>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {CHANNELS.map((c) => (
              <label key={c.key} className={`cursor-pointer rounded-xl border px-2 py-2.5 text-center text-sm font-semibold ${channel === c.key ? "border-red-600 bg-red-600 text-white" : "border-stone-300 bg-white text-stone-700"}`}>
                <input type="radio" name="channel" value={c.key} checked={channel === c.key} onChange={() => setChannel(c.key)} className="sr-only" />{c.name}
              </label>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {[false, true].map((v) => (
            <label key={String(v)} className={`cursor-pointer rounded-xl border px-3 py-2.5 text-center text-sm font-semibold ${pickup === v ? "border-stone-900 bg-stone-900 text-white" : "border-stone-300 bg-white text-stone-700"}`}>
              <input type="radio" name="pickupChoice" checked={pickup === v} onChange={() => setPickup(v)} className="sr-only" />{v ? "🛍️ Retira en local" : "🛵 Delivery"}
            </label>
          ))}
          <input type="hidden" name="pickup" value={pickup ? "1" : "0"} />
        </div>
        {isApp && (
          <input name="code" placeholder={`N° de pedido ${CHANNELS.find((c) => c.key === channel)?.name} (opcional)`} className={field} />
        )}
        <input name="name" placeholder="Nombre del cliente" className={field} />
        {!isApp && <input name="phone" type="tel" placeholder="Teléfono" className={field} />}
        {!pickup && !isApp && <input name="address" placeholder="Dirección de entrega" className={field} />}
        <input name="notes" placeholder="Nota (opcional)" className={field} />
        <p className="text-xs text-stone-500">Después eliges los platos. Se cobran con la lista de precios Delivery.</p>
        <div className="flex gap-3">
          <button type="button" onClick={onClose} className="flex-1 rounded-xl border border-stone-300 bg-white py-3 font-semibold text-stone-700">Cancelar</button>
          <button type="submit" className="flex-[2] rounded-xl bg-red-600 py-3 font-semibold text-white">Crear y agregar platos</button>
        </div>
      </form>
    </Dialog>
  );
}

function IntegrationsDialog({ uberConnected, webReady, onClose }: { uberConnected: boolean; webReady: boolean; onClose: () => void }) {
  return (
    <Dialog title="Integraciones" onClose={onClose}>
      <div className="space-y-3">
        {INTEGRATIONS.map((it) => {
          const on = (it.key === "ubereats" && uberConnected) || (it.key === "web" && webReady);
          return (
            <Link key={it.key} href={it.href} className="flex items-center gap-4 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm hover:border-stone-400">
              <span className="grid h-16 w-20 shrink-0 place-items-center">{it.logo}</span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2">
                  <b className="text-lg text-stone-900">{it.name}</b>
                  {on
                    ? <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">Configurado</span>
                    : <span className="rounded-full bg-stone-200 px-2.5 py-0.5 text-xs font-semibold text-stone-700">Sin conectar</span>}
                </span>
                <span className="mt-1 block text-sm text-stone-600">{it.text}</span>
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
  return <span className="text-[22px] font-medium leading-[0.95] tracking-tight text-black">Uber<br /><b className="font-bold">Eats</b></span>;
}

function beep() {
  try {
    const ctx = new AudioContext();
    [0, 0.25, 0.5].forEach((t) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = 880; o.connect(g); g.connect(ctx.destination);
      g.gain.setValueAtTime(0.25, ctx.currentTime + t); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.2);
      o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.2);
    });
  } catch { /* no audio */ }
}
