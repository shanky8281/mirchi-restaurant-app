"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { groupModifiers, cleanGroupName, cleanOptionName } from "@/lib/modifiers";
import Link from "next/link";
import { channelName } from "@/lib/channels";
import type { PosMenu, PosProduct, TabDetail } from "@/lib/pos";
import { clp } from "@/lib/money";
import {
  addItem, setItemQuantity, removeItem, sendToKitchen, setGuests, moveToTable,
  addPayment, voidPayment, addDiscount, closeTab, voidTab, type NewItem,
} from "../../pos-actions";

type Props = {
  tab: TabDetail;
  menu: PosMenu;
  methods: { id: string; name: string; is_cash: number }[];
  freeTables: { id: string; name: string }[];
};

const itemTotal = (i: TabDetail["items"][number]) =>
  i.quantity * (i.unit_price + i.modifiers.reduce((s, m) => s + m.unit_price * m.quantity, 0));

export function TabScreen({ tab, menu, methods, freeTables }: Props) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState<string | null>(menu.categories[0]?.id ?? null);
  const [search, setSearch] = useState("");
  const [picking, setPicking] = useState<PosProduct | null>(null);
  const [panel, setPanel] = useState<"order" | "pay">("order");
  const open = tab.status === "open";

  const run = (fn: () => Promise<unknown>) =>
    start(async () => {
      setError(null);
      try { await fn(); } catch (e) {
        const msg = (e as Error).message;
        if (!msg.includes("NEXT_REDIRECT")) setError(msg); else throw e;
      }
    });

  const products = useMemo(() => {
    const s = search.trim().toLowerCase();
    if (s) return menu.products.filter((p) => p.name.toLowerCase().includes(s));
    return menu.products.filter((p) => p.category_id === category);
  }, [menu.products, category, search]);

  const onProduct = (p: PosProduct) => {
    if (p.groups.length) setPicking(p);
    else run(() => addItem(tab.id, { productId: p.id, quantity: 1, modifiers: [] }));
  };

  const unsent = tab.items.filter((i) => !i.sent_to_kitchen_at).length;
  const isDelivery = tab.service === "delivery" || !!tab.channel;
  const title = tab.tables.length ? `Mesa ${tab.tables.map((t) => t.name).join(", ")}` : (tab.customer_name ?? `Cuenta ${tab.code}`);

  const kitchenLabel: Record<string, string> = { new: "En cocina", preparing: "Preparando", ready: "Listo", served: "Servido" };

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-3">
        <Link href={isDelivery ? "/pedidos" : "/mesas"} className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50">{isDelivery ? "← Delivery" : "← Mesas"}</Link>
        <h1 className="text-2xl font-bold text-stone-900">{title}</h1>
        <span className="rounded-md bg-stone-200 px-2 py-0.5 font-mono text-xs text-stone-600">#{tab.code}</span>
        {!open && <span className="rounded-full bg-stone-800 px-3 py-1 text-xs font-medium text-white">{tab.status === "closed" ? "Cerrada" : "Anulada"}</span>}
        {isDelivery && <span className="rounded-full bg-emerald-600 px-3 py-1 text-xs font-semibold text-white">{channelName(tab.channel)} · precios Delivery</span>}
        {open && !isDelivery && (
          <div className="ml-auto flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-2 py-1 text-sm text-stone-700">
            👤
            <button className="h-8 w-8 rounded-lg bg-stone-100 font-bold" onClick={() => run(() => setGuests(tab.id, tab.guests - 1))}>−</button>
            <span className="w-6 text-center font-semibold">{tab.guests}</span>
            <button className="h-8 w-8 rounded-lg bg-stone-100 font-bold" onClick={() => run(() => setGuests(tab.id, tab.guests + 1))}>+</button>
          </div>
        )}
      </div>
      {isDelivery && (tab.customer_phone || tab.delivery_address || tab.notes) && (
        <div className="flex flex-wrap gap-x-5 gap-y-1 rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm text-stone-700">
          {tab.customer_phone && <span>📞 {tab.customer_phone}</span>}
          {tab.delivery_address && <span>📍 {tab.delivery_address}</span>}
          {tab.notes && <span>📝 {tab.notes}</span>}
        </div>
      )}
      {error && <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        {/* ───── Left: products or payment ───── */}
        {open && panel === "order" ? (
          <div className="min-w-0 space-y-3">
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-stone-400">🔍</span>
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar producto…"
                className="w-full rounded-xl border border-stone-300 bg-white py-3 pl-10 pr-3 text-base shadow-sm focus:border-red-500 focus:outline-none" />
            </div>
            {!search && (
              /* Phone/tablet: one swipeable row */
              <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1 xl:hidden">
                {menu.categories.map((c) => (
                  <button key={c.id} onClick={() => setCategory(c.id)}
                    className={`whitespace-nowrap rounded-full border px-4 py-2 text-sm font-medium transition ${
                      category === c.id ? "border-red-600 bg-red-600 text-white shadow" : "border-stone-200 bg-white text-stone-700 hover:border-red-300"}`}>
                    {c.name}
                  </button>
                ))}
              </div>
            )}
            <div className="flex gap-3">
            {!search && (
              /* Desktop: category list on the left, no sideways scrolling */
              <nav className="sticky top-20 hidden max-h-[calc(100vh-6rem)] w-48 shrink-0 self-start overflow-y-auto rounded-2xl border border-stone-200 bg-white p-2 xl:block">
                {menu.categories.map((c) => (
                  <button key={c.id} onClick={() => setCategory(c.id)}
                    className={`block w-full rounded-lg px-3 py-2 text-left text-sm font-medium leading-snug ${
                      category === c.id ? "bg-red-600 text-white" : "text-stone-700 hover:bg-stone-100"}`}>
                    {c.name}
                  </button>
                ))}
              </nav>
            )}
            <div className="min-w-0 flex-1">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 2xl:grid-cols-4">
              {products.map((p) => (
                <button key={p.id} disabled={pending} onClick={() => onProduct(p)}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white text-left shadow-sm transition hover:-translate-y-0.5 hover:border-red-300 hover:shadow-md disabled:opacity-60">
                  <ProductImage src={p.image_url} name={p.name} />
                  <div className="flex flex-1 flex-col justify-between gap-1 p-3">
                    <div className="line-clamp-2 text-sm font-semibold leading-snug text-stone-900">{p.name}</div>
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-red-700">{clp(p.price)}</span>
                      {p.groups.length > 0 && <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium text-stone-500">OPCIONES</span>}
                    </div>
                  </div>
                </button>
              ))}
              {products.length === 0 && <p className="col-span-full py-10 text-center text-sm text-stone-500">No hay productos.</p>}
            </div>
            </div>
            </div>
          </div>
        ) : open ? (
          <PaymentPanel key={tab.balance} tab={tab} methods={methods} pending={pending} run={run} />
        ) : <div />}

        {/* ───── Right: bill ───── */}
        <aside id="cuenta" className="flex h-fit scroll-mt-20 flex-col rounded-2xl border border-stone-200 bg-white shadow-sm lg:sticky lg:top-20">
          <div className="flex items-center justify-between border-b border-stone-100 px-4 py-3">
            <h2 className="font-semibold text-stone-900">Cuenta</h2>
            <span className="text-xs text-stone-500">{tab.items.reduce((s, i) => s + i.quantity, 0)} productos</span>
          </div>
          <ul className="max-h-[45vh] divide-y divide-stone-100 overflow-y-auto px-4">
            {tab.items.map((i) => (
              <li key={i.id} className="flex gap-3 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-stone-900"><span className="text-red-700">{i.quantity}×</span> {i.name}</div>
                  {groupModifiers(i.modifiers).map((g, k) => (
                    <div key={k} className="text-xs text-stone-500">{g.label ? <><span className="font-semibold text-stone-700">{g.label}:</span> {g.items.join(", ")}</> : g.items.map((x, j) => <div key={j}>+ {x}</div>)}</div>
                  ))}
                  {i.comment && <div className="mt-0.5 text-xs italic text-amber-700">“{i.comment}”</div>}
                  <span className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                    i.sent_to_kitchen_at ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
                    {i.sent_to_kitchen_at ? (kitchenLabel[i.kitchen_status] ?? "En cocina") : "Sin enviar"}
                  </span>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <div className="font-semibold text-stone-900">{clp(itemTotal(i))}</div>
                  {open && (
                    <div className="flex gap-1">
                      {!i.sent_to_kitchen_at && <>
                        <button className="h-7 w-7 rounded-lg bg-stone-100 font-bold text-stone-700" onClick={() => run(() => setItemQuantity(i.id, i.quantity - 1))}>−</button>
                        <button className="h-7 w-7 rounded-lg bg-stone-100 font-bold text-stone-700" onClick={() => run(() => setItemQuantity(i.id, i.quantity + 1))}>+</button>
                      </>}
                      <button className="h-7 w-7 rounded-lg bg-red-50 text-red-600" title="Quitar"
                        onClick={() => {
                          if (!i.sent_to_kitchen_at) return run(() => removeItem(i.id));
                          const reason = prompt("Ya salió a cocina. Motivo de la anulación:");
                          if (reason) run(() => removeItem(i.id, reason));
                        }}>✕</button>
                    </div>
                  )}
                </div>
              </li>
            ))}
            {tab.items.length === 0 && <li className="py-10 text-center text-sm text-stone-400">Agrega productos desde el menú</li>}
          </ul>

          <dl className="space-y-1.5 border-t border-stone-100 bg-stone-50 px-4 py-3 text-sm">
            <div className="flex justify-between text-stone-600"><dt>Subtotal</dt><dd>{clp(tab.subtotal)}</dd></div>
            {tab.discounts.map((d) => <div key={d.id} className="flex justify-between text-emerald-700"><dt>{d.name}</dt><dd>−{clp(d.amount)}</dd></div>)}
            {tab.payments.map((p) => (
              <div key={p.id} className="flex justify-between text-stone-600">
                <dt>{p.method}{p.tip_amount > 0 && <span className="text-stone-400"> (+{clp(p.tip_amount)} propina)</span>}
                  {open && <button className="ml-2 text-xs text-red-600 underline" onClick={() => run(() => voidPayment(p.id))}>anular</button>}
                </dt>
                <dd>−{clp(p.amount)}</dd>
              </div>
            ))}
            <div className="flex items-baseline justify-between pt-1 text-stone-900"><dt className="font-semibold">Por pagar</dt><dd className="text-2xl font-extrabold">{clp(tab.balance)}</dd></div>
          </dl>

          {open && (
            <div className="grid gap-2 border-t border-stone-100 p-4">
              <button disabled={pending || unsent === 0} onClick={() => run(() => sendToKitchen(tab.id))}
                className="rounded-xl bg-emerald-600 py-3.5 text-base font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:bg-stone-200 disabled:text-stone-400 disabled:shadow-none">
                🔥 Enviar a cocina {unsent > 0 && `(${unsent})`}
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button onClick={() => setPanel(panel === "order" ? "pay" : "order")}
                  className="rounded-xl bg-red-600 py-3 font-semibold text-white hover:bg-red-700">
                  {panel === "order" ? "💳 Cobrar" : "← Pedido"}
                </button>
                <button disabled={pending || tab.balance > 0 || tab.items.length === 0} onClick={() => run(() => closeTab(tab.id))}
                  className="rounded-xl bg-stone-900 py-3 font-semibold text-white hover:bg-stone-800 disabled:bg-stone-200 disabled:text-stone-400">Cerrar cuenta</button>
              </div>
              <details className="text-sm">
                <summary className="cursor-pointer py-1 text-stone-500">Más opciones</summary>
                <div className="mt-2 grid gap-2">
                  {freeTables.length > 0 && (
                    <select defaultValue="" className="w-full rounded-xl border border-stone-300 px-3 py-2.5"
                      onChange={(e) => e.target.value && run(() => moveToTable(tab.id, e.target.value))}>
                      <option value="">Cambiar a mesa…</option>
                      {freeTables.map((t) => <option key={t.id} value={t.id}>Mesa {t.name}</option>)}
                    </select>
                  )}
                  <button className="rounded-xl border border-stone-300 py-2.5 text-stone-700" onClick={() => {
                    const amount = Number(prompt("Monto del descuento (CLP):"));
                    if (amount > 0) run(() => addDiscount(tab.id, "Descuento", amount));
                  }}>Aplicar descuento</button>
                  <button className="rounded-xl border border-red-200 py-2.5 text-red-600" onClick={() => {
                    const reason = prompt("Motivo para anular la cuenta:");
                    if (reason) run(() => voidTab(tab.id, reason));
                  }}>Anular cuenta</button>
                </div>
              </details>
            </div>
          )}
        </aside>
      </div>

      {/* Phone: floating bar with the total */}
      {open && panel === "order" && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-white/95 p-3 shadow-[0_-4px_12px_rgba(0,0,0,0.06)] backdrop-blur lg:hidden">
          <div className="flex gap-2">
            <a href="#cuenta" className="flex flex-1 items-center justify-between rounded-xl bg-stone-900 px-4 py-3 font-semibold text-white">
              <span>Ver cuenta · {tab.items.reduce((s, i) => s + i.quantity, 0)}</span><span>{clp(tab.balance)}</span>
            </a>
            {unsent > 0 && (
              <button disabled={pending} onClick={() => run(() => sendToKitchen(tab.id))} className="rounded-xl bg-emerald-600 px-4 font-bold text-white">🔥 {unsent}</button>
            )}
          </div>
        </div>
      )}
      <div className="h-20 lg:hidden" />

      {picking && (
        <ModifierDialog product={picking} menu={menu} onClose={() => setPicking(null)}
          onAdd={(item) => { setPicking(null); run(() => addItem(tab.id, item)); }} />
      )}
    </div>
  );
}

const TILE_COLORS = ["bg-red-100 text-red-700", "bg-amber-100 text-amber-700", "bg-rose-100 text-rose-700", "bg-emerald-100 text-emerald-700", "bg-sky-100 text-sky-700", "bg-violet-100 text-violet-700"];

function ProductImage({ src, name }: { src: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  if (src && !failed) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} className="aspect-[4/3] w-full object-cover" />;
  }
  const color = TILE_COLORS[[...name].reduce((s, c) => s + c.charCodeAt(0), 0) % TILE_COLORS.length];
  return <div className={`grid aspect-[16/9] w-full place-items-center text-2xl font-extrabold ${color}`}>{name.replace(/^[^A-Za-zÁÉÍÓÚÑáéíóúñ]+/, "").slice(0, 1).toUpperCase()}</div>;
}

function PaymentPanel({ tab, methods, pending, run }: {
  tab: TabDetail; methods: Props["methods"]; pending: boolean; run: (fn: () => Promise<unknown>) => void;
}) {
  const [amount, setAmount] = useState(tab.balance);
  const [tip, setTip] = useState(0);
  const [split, setSplit] = useState(2);
  const [received, setReceived] = useState(0);
  const quick = [...new Set([amount + tip, Math.ceil((amount + tip) / 1000) * 1000, Math.ceil((amount + tip) / 5000) * 5000, Math.ceil((amount + tip) / 10000) * 10000])].filter((v) => v > 0).slice(0, 4);
  return (
    <div className="h-fit space-y-5 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
      <div className="flex items-baseline justify-between">
        <h2 className="text-lg font-bold text-stone-900">Cobrar</h2>
        <span className="text-sm text-stone-500">Saldo <b className="text-stone-900">{clp(tab.balance)}</b></span>
      </div>
      <div className="grid grid-cols-2 gap-3 text-sm">
        <label className="font-medium text-stone-700">Monto
          <input type="number" value={amount} onChange={(e) => setAmount(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-3 text-lg font-semibold" />
        </label>
        <label className="font-medium text-stone-700">Propina
          <input type="number" value={tip} onChange={(e) => setTip(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-3 text-lg font-semibold" />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button className={`rounded-full border px-3 py-1.5 ${tip === Math.round(tab.subtotal * 0.1) && tip > 0 ? "border-red-600 bg-red-50 text-red-800" : "border-stone-300 text-stone-700"}`} onClick={() => setTip(Math.round(tab.subtotal * 0.1))}>Propina 10% ({clp(Math.round(tab.subtotal * 0.1))})</button>
        <button className="rounded-full border border-stone-300 px-3 py-1.5 text-stone-700" onClick={() => setTip(0)}>Sin propina</button>
        <span className="ml-auto flex items-center gap-1 text-stone-700">Dividir en
          <input type="number" min={2} value={split} onChange={(e) => setSplit(Math.max(2, Number(e.target.value)))} className="w-14 rounded-lg border border-stone-300 px-2 py-1" />
          <button className="rounded-full border border-stone-300 px-3 py-1.5" onClick={() => setAmount(Math.ceil(tab.balance / split))}>{clp(Math.ceil(tab.balance / split))} c/u</button>
        </span>
      </div>
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-stone-500">Medio de pago</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {methods.map((m) => (
            <button key={m.id} disabled={pending || amount <= 0} onClick={() => run(() => addPayment(tab.id, m.id, amount, tip))}
              className="rounded-xl border-2 border-red-600 bg-red-600 px-2 py-3.5 text-sm font-bold text-white transition hover:bg-red-700 disabled:border-stone-200 disabled:bg-stone-200 disabled:text-stone-400">
              {m.is_cash ? "💵 " : "💳 "}{m.name}
            </button>
          ))}
          {methods.length === 0 && <p className="col-span-full text-sm text-stone-500">No hay medios de pago. Impórtalos desde Justo en /setup.</p>}
        </div>
      </div>
      <div className="rounded-xl bg-stone-50 p-4 text-sm">
        <p className="mb-2 font-medium text-stone-700">Calcular vuelto (efectivo)</p>
        <div className="flex flex-wrap gap-2">
          {quick.map((v) => <button key={v} onClick={() => setReceived(v)} className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-stone-700">{clp(v)}</button>)}
          <input type="number" placeholder="Otro monto" value={received || ""} onChange={(e) => setReceived(Number(e.target.value))} className="w-32 rounded-lg border border-stone-300 px-3 py-1.5" />
        </div>
        {received > 0 && <p className="mt-3 text-lg font-bold text-stone-900">Vuelto: {clp(Math.max(0, received - amount - tip))}</p>}
      </div>
    </div>
  );
}

function ModifierDialog({ product, menu, onClose, onAdd }: {
  product: PosProduct; menu: PosMenu; onClose: () => void; onAdd: (item: NewItem) => void;
}) {
  // Hide groups with no choices available in this price list, and never require more than can be picked
  const groups = product.groups.map((g) => menu.groups[g]).filter((g) => g && g.options.length > 0)
    .map((g) => ({ ...g, min_select: Math.min(g.min_select, g.options.reduce((s, o) => s + (o.max_qty || 1), 0)) }));
  const [sel, setSel] = useState<Record<string, number>>({});
  const [qty, setQty] = useState(1);
  const [comment, setComment] = useState("");
  const countIn = (gid: string) => menu.groups[gid].options.reduce((s, o) => s + (sel[o.id] ?? 0), 0);

  const sections = useRef<Record<string, HTMLElement | null>>({});
  const noteRef = useRef<HTMLDivElement>(null);
  const scrollTo = (el: HTMLElement | null) => setTimeout(() => el?.scrollIntoView({ behavior: "smooth", block: "start" }), 150);

  const nextSelection = (s: Record<string, number>, gid: string) => {
    const s0 = s;
    const i = groups.findIndex((g) => g.id === gid);
    const count = (g: (typeof groups)[number]) => g.options.reduce((t, o) => t + (s0[o.id] ?? 0), 0);
    // First a later group that still needs choices, then any later group, then the note/add button.
    const later = groups.slice(i + 1);
    const target = later.find((g) => count(g) < g.min_select) ?? groups.find((g) => count(g) < g.min_select) ?? later[0];
    scrollTo(target ? sections.current[target.id] ?? null : noteRef.current);
  };

  const toggle = (gid: string, oid: string, delta: number) => {
    const g = menu.groups[gid];
    const opt = g.options.find((o) => o.id === oid)!;
    const s = sel;
    const cur = s[oid] ?? 0;
    let nextSel: Record<string, number>;
    if (delta === 0) nextSel = { ...s, [oid]: 0 }; // unselect
    else if (g.max_select === 1 && delta > 0) { // radio behaviour
      const cleared = { ...s };
      g.options.forEach((o) => delete cleared[o.id]);
      nextSel = { ...cleared, [oid]: 1 };
    } else {
      let next = Math.max(0, Math.min(opt.max_qty || 99, cur + delta));
      if (delta > 0 && g.max_select && countIn(gid) >= g.max_select) next = cur;
      nextSel = { ...s, [oid]: next };
    }
    setSel(nextSel);
    // When this group is complete, jump to the next one to choose.
    const after = g.options.reduce((t, o) => t + (nextSel[o.id] ?? 0), 0);
    if (delta > 0 && g.max_select && after >= g.max_select && after > countIn(gid)) nextSelection(nextSel, gid);
  };

  const invalid = groups.find((g) => countIn(g.id) < g.min_select);
  const extra = groups.reduce((s, g) => s + g.options.reduce((t, o) => t + (sel[o.id] ?? 0) * o.price, 0), 0);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/60 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 border-b border-stone-100 px-5 py-4">
          <div>
            <h2 className="text-lg font-bold text-stone-900">{product.name}</h2>
            <p className="text-sm font-semibold text-red-700">{clp(product.price)}</p>
          </div>
          <button onClick={onClose} className="grid h-9 w-9 place-items-center rounded-full bg-stone-100 text-stone-600">✕</button>
        </div>
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {groups.map((g) => {
            const done = countIn(g.id) >= g.min_select;
            const radio = g.max_select === 1;
            return (
              <fieldset key={g.id} ref={(el) => { sections.current[g.id] = el; }} className="scroll-mt-2">
                <legend className="mb-2 flex w-full items-center justify-between">
                  <span className="font-semibold text-stone-900">{cleanGroupName(g.name)}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${g.min_select > 0 ? (done ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700") : "bg-stone-100 text-stone-500"}`}>
                    {g.min_select > 0 ? (done ? "✓ Listo" : `Obligatorio · elige ${g.min_select}${g.max_select && g.max_select !== g.min_select ? `–${g.max_select}` : ""}`) : g.max_select ? `Opcional · hasta ${g.max_select}` : "Opcional"}
                  </span>
                </legend>
                <div className="grid gap-2">
                  {g.options.map((o) => {
                    const n = sel[o.id] ?? 0;
                    return (
                      <div key={o.id} className={`flex items-center gap-3 rounded-xl border-2 px-3 py-3 text-sm transition ${n ? "border-red-500 bg-red-50" : "border-stone-200 bg-white"}`}>
                        <button className="flex flex-1 items-center gap-3 text-left" onClick={() => toggle(g.id, o.id, n ? 0 : 1)}>
                          <span className={`grid h-5 w-5 shrink-0 place-items-center border-2 ${radio ? "rounded-full" : "rounded-md"} ${n ? "border-red-600 bg-red-600 text-white" : "border-stone-300"}`}>
                            {n > 0 && <span className="text-[10px] leading-none">{radio ? "●" : "✓"}</span>}
                          </span>
                          <span className="font-medium text-stone-900">{cleanOptionName(o.name)}</span>
                          {o.price > 0 && <span className="ml-auto text-stone-500">+{clp(o.price)}</span>}
                        </button>
                        {n > 0 && !radio && (o.max_qty || 1) > 1 && (
                          <span className="flex items-center gap-2 text-stone-900">
                            <button className="h-7 w-7 rounded-lg bg-white font-bold shadow-sm" onClick={() => toggle(g.id, o.id, -1)}>−</button>{n}
                            <button className="h-7 w-7 rounded-lg bg-white font-bold shadow-sm" onClick={() => toggle(g.id, o.id, 1)}>+</button>
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </fieldset>
            );
          })}
          <div ref={noteRef} className="scroll-mt-2">
            <p className="mb-2 font-semibold text-stone-900">Nota para cocina</p>
            <input value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Ej: sin cebolla"
              className="w-full rounded-xl border border-stone-300 px-3 py-3 text-sm" />
          </div>
        </div>
        <div className="flex items-center gap-3 border-t border-stone-100 bg-white px-5 py-4">
          <div className="flex items-center gap-2 rounded-xl bg-stone-100 p-1 text-stone-900">
            <button className="h-10 w-10 rounded-lg bg-white text-lg font-bold shadow-sm" onClick={() => setQty(Math.max(1, qty - 1))}>−</button>
            <span className="w-6 text-center font-bold">{qty}</span>
            <button className="h-10 w-10 rounded-lg bg-white text-lg font-bold shadow-sm" onClick={() => setQty(qty + 1)}>+</button>
          </div>
          <button aria-disabled={!!invalid} onClick={() => invalid ? scrollTo(sections.current[invalid.id] ?? null) : onAdd({
              productId: product.id, quantity: qty, comment,
              modifiers: Object.entries(sel).filter(([, n]) => n > 0).map(([optionId, quantity]) => ({ optionId, quantity })),
            })}
            className="flex-1 rounded-xl bg-red-600 py-3.5 font-bold text-white shadow transition hover:bg-red-700 aria-disabled:bg-stone-200 aria-disabled:text-stone-500 aria-disabled:shadow-none">
            {invalid ? `Elige ${cleanGroupName(invalid.name)}` : `Agregar · ${clp((product.price + extra) * qty)}`}
          </button>
        </div>
      </div>
    </div>
  );
}
