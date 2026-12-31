"use client";

import { useT } from "@/components/Lang";
import { useShowPrices } from "@/components/Prices";
import { Icon } from "@/components/Icon";
import { useEffect, useMemo, useState } from "react";
import { printTab } from "@/components/print";
import { ModifierDialog } from "@/components/ModifierDialog";
import Link from "next/link";
import { channelName } from "@/lib/channels";
import type { PosMenu, PosProduct, TabDetail } from "@/lib/pos";
import { clp } from "@/lib/money";
import { isDeliveryFee } from "@/lib/bill";
import { addItem, sendToKitchen, setGuests, addPayment } from "../../pos-actions";
import { BoletaFail, BrandTag, CuentaPanel, DeliveryInfo, SisterWarning, useTabActions, type TabActions } from "./CuentaPanel";

type Props = {
  tab: TabDetail;
  menu: PosMenu;
  own: string; // this restaurant's name
  /** The other restaurant, whose dishes can go on the same bill (menu null = bill closed). */
  sister: { name: string; menu: PosMenu | null; error: string | null };
  methods: { id: string; name: string; is_cash: number }[];
  freeTables: { id: string; name: string }[];
  sii: { enabled: boolean; auto: boolean };
  perms: string[]; // what the signed-in person may do (src/lib/roles.ts)
  /** Garzón (Shanky, 2026-12-30): dishes as a plain list, no photos, and the categories in a column also on phones. */
  plain?: boolean;
  startPay?: boolean; // opens on the payment screen
  fromHome?: boolean; // came from Inicio: goes back there
};

export function TabScreen({ tab, menu: ownMenu, own, sister, methods, freeTables, sii, perms, plain, startPay, fromHome }: Props) {
  const tr = useT();
  const showPrices = useShowPrices();
  const can = (p: string) => perms.includes(p);
  const actions = useTabActions(tab, sii, fromHome ? "inicio" : undefined);
  const { pending, error, run, close, issueLater, prefs, wantBoleta, setWantBoleta, boletaFail } = actions;
  const [fromSister, setFromSister] = useState(false);
  const menu = fromSister && sister.menu ? sister.menu : ownMenu;
  const [chosen, setCategory] = useState<string | null>(null);
  const category = menu.categories.some((c) => c.id === chosen) ? chosen : menu.categories[0]?.id ?? null;
  const [search, setSearch] = useState("");
  const [picking, setPicking] = useState<Dish | null>(null);
  const [panel, setPanel] = useState<"order" | "pay">(startPay ? "pay" : "order");
  const open = tab.status === "open";
  const scrollTo = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  const products = useMemo((): Dish[] => {
    const s = search.trim().toLowerCase();
    if (s) return [ // searches both restaurants
      ...ownMenu.products.map((p) => ({ ...p, sister: false })), ...(sister.menu?.products ?? []).map((p) => ({ ...p, sister: true })),
    ].filter((p) => p.name.toLowerCase().includes(s)).sort((a, b) => Number(a.sister !== fromSister) - Number(b.sister !== fromSister));
    return menu.products.filter((p) => p.category_id === category).map((p) => ({ ...p, sister: fromSister }));
  }, [ownMenu, sister.menu, menu, fromSister, category, search]);

  const onProduct = (p: Dish) => {
    if (p.groups.length) setPicking(p);
    else run(() => addItem(tab.id, { productId: p.id, quantity: 1, modifiers: [], sister: p.sister }));
  };

  const unsent = tab.items.filter((i) => !i.sent_to_kitchen_at).length;
  const foodItems = tab.items.filter((i) => !isDeliveryFee(i.name));
  const isDelivery = tab.service === "delivery" || !!tab.channel;
  // Taking orders: Mesas permission, or Delivery permission on a delivery order
  const editable = open && (can("mesas") || (isDelivery && can("delivery")));
  const title = tab.tables.length ? tr("Mesa {0}", tab.tables.map((t) => t.name).join(", ")) : (tab.customer_name ?? tr("Cuenta {0}", tab.code));

  return (
    <div id="cuenta-top" className="scroll-mt-28 lg:scroll-mt-20 space-y-3">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-3">
        <Link prefetch={false} href={fromHome ? "/" : isDelivery ? "/pedidos" : "/mesas"} className="rounded-xl border border-stone-300 bg-card px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50">{fromHome ? tr("← Inicio") : isDelivery ? tr("← Delivery") : tr("← Mesas")}</Link>
        <h1 className="figures text-stone-900">{tr(title)}</h1>
        <span className="rounded-md bg-stone-200 px-2 py-0.5 font-mono text-xs text-stone-600">#{tab.code}</span>
        {!open && <span className="rounded-full bg-stone-800 px-3 py-1 text-xs font-medium text-page">{tab.status === "closed" ? tr("Cerrada") : tr("Anulada")}</span>}
        {!open && <button onClick={() => printTab(tab.id)} className="rounded-xl border border-stone-300 bg-card px-3 py-1.5 text-sm font-semibold text-stone-700"><span className="inline-flex items-center gap-2"><Icon name="print" />{tr("Imprimir")}</span></button>}
        {tab.boleta_folio
          ? <button onClick={() => printTab(tab.id)} className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-sm font-semibold text-emerald-800">{tr("🧾 Boleta N° {0}", tab.boleta_folio)}</button>
          : sii.enabled && tab.status === "closed" && can("cobrar") && <button disabled={pending} onClick={issueLater} className="rounded-xl border border-stone-300 bg-card px-3 py-1.5 text-sm font-semibold text-stone-700 disabled:opacity-50">{tr("🧾 Emitir boleta SII")}</button>}
        {isDelivery && <span className="rounded-full bg-emerald-600 px-3 py-1 text-xs font-semibold text-white">{tr("{0} · precios Delivery", tr(channelName(tab.channel)))}</span>}
        {editable && !isDelivery && (
          <div className="ml-auto flex items-center gap-2 rounded-xl border border-stone-200 bg-card px-2 py-1 text-sm text-stone-700">
            <Icon name="person" />
            <button className="h-8 w-8 rounded-lg bg-stone-100 font-bold" onClick={() => run(() => setGuests(tab.id, tab.guests - 1))}>−</button>
            <span className="w-6 text-center font-semibold">{tab.guests}</span>
            <button className="h-8 w-8 rounded-lg bg-stone-100 font-bold" onClick={() => run(() => setGuests(tab.id, tab.guests + 1))}>+</button>
          </div>
        )}
      </div>
      <DeliveryInfo tab={tab} />
      <SisterWarning tab={tab} sisterName={sister.name} />
      {error && <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{tr(error)}</p>}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        {/* ───── Left: products or payment ───── */}
        {editable && panel === "order" ? (
          <div className="min-w-0 space-y-3">
            {(sister.error || (sister.menu?.products.length ?? 0) > 0) && (
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-stone-200 p-1">
                {[own, sister.name].map((name, i) => (
                  <button key={name} aria-pressed={fromSister === !!i} onClick={() => setFromSister(!!i)}
                    className={`rounded-lg py-2.5 text-sm font-bold ${fromSister === !!i ? "bg-brand text-black" : "text-stone-600"}`}>{name}</button>
                ))}
              </div>
            )}
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-stone-400"><Icon name="search" /></span>
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={tr("Buscar producto…")}
                className="w-full rounded-xl border border-stone-300 bg-card py-3 pl-10 pr-3 text-base shadow-sm focus:border-brand focus:outline-none" />
            </div>
            {!search && !plain && (
              /* Phone/tablet: one swipeable row */
              <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1 xl:hidden">
                {menu.categories.map((c) => (
                  <button key={c.id} onClick={() => setCategory(c.id)}
                    className={`whitespace-nowrap rounded-full border px-4 py-2 text-sm font-medium transition ${
                      category === c.id ? "border-brand bg-brand text-black shadow" : "border-stone-200 bg-card text-stone-700 hover:border-brand"}`}>
                    {c.name}
                  </button>
                ))}
              </div>
            )}
            <div id="platos" className="flex scroll-mt-32 gap-3 lg:scroll-mt-20">
            {!search && (
              /* Desktop: category list on the left, no sideways scrolling */
              <nav aria-label={tr("Categorías")} className={`sticky shrink-0 self-start overflow-y-auto rounded-2xl border border-stone-200 bg-card ${plain ? "top-32 max-h-[calc(100dvh-14rem)] w-28 p-1 sm:w-40 sm:p-2 lg:top-20 lg:max-h-[calc(100vh-6rem)] xl:w-48" : "top-20 hidden max-h-[calc(100vh-6rem)] w-48 p-2 xl:block"}`}>
                {menu.categories.map((c) => (
                  <button key={c.id} onClick={() => { setCategory(c.id); if ((document.getElementById("platos")?.getBoundingClientRect().top ?? 0) < 0) scrollTo("platos"); }}
                    aria-pressed={category === c.id} className={`block w-full rounded-lg text-left font-medium leading-snug ${plain ? "hyphens-auto break-words px-2 py-2.5 text-[13px] sm:px-3 sm:text-sm" : "px-3 py-2 text-sm"} ${
                      category === c.id ? "bg-brand text-black" : "text-stone-700 hover:bg-stone-100"}`}>
                    {c.name}
                  </button>
                ))}
              </nav>
            )}
            <div className="min-w-0 flex-1">
            <div className={plain ? "grid gap-2 sm:grid-cols-2" : "grid grid-cols-2 gap-3 sm:grid-cols-3 2xl:grid-cols-4"}>
              {products.map((p) => plain ? (
                <button key={`${p.sister}${p.id}`} disabled={pending} onClick={() => onProduct(p)}
                  className="flex min-h-13 items-center gap-2 rounded-xl border border-stone-200 bg-card px-3 py-2.5 text-left shadow-sm transition hover:border-brand active:bg-stone-100 disabled:opacity-60">
                  <span className="min-w-0 flex-1 break-words text-[15px] font-semibold leading-snug text-stone-900">{p.name}
                    {search.trim() && p.sister !== fromSister && <span className="ml-1.5"><BrandTag name={p.sister ? sister.name : own} /></span>}
                    {p.groups.length > 0 && <span className="block text-xs font-medium text-stone-500">{tr("Con opciones")}</span>}
                  </span>
                  {showPrices && <span className="text-sm font-bold text-brand">{clp(p.price)}</span>}
                  <span aria-hidden className="shrink-0 text-xl font-bold leading-none text-brand">+</span>
                </button>
              ) : (
                <button key={`${p.sister}${p.id}`} disabled={pending} onClick={() => onProduct(p)}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-stone-200 bg-card text-left shadow-sm transition hover:-translate-y-0.5 hover:border-brand hover:shadow-md disabled:opacity-60">
                  <ProductImage src={p.image_url} name={p.name} />
                  <div className="flex flex-1 flex-col justify-between gap-1 p-3">
                    <div className="line-clamp-2 text-sm font-semibold leading-snug text-stone-900">{p.name}</div>
                    {search.trim() && p.sister !== fromSister && <div><BrandTag name={p.sister ? sister.name : own} /></div>}
                    <div className="flex items-center justify-between empty:hidden">
                      {showPrices && <span className="text-sm font-bold text-brand">{clp(p.price)}</span>}
                      {p.groups.length > 0 && <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium text-stone-500">{tr("OPCIONES")}</span>}
                    </div>
                  </div>
                </button>
              ))}
              {products.length === 0 && <p className="col-span-full py-10 text-center text-sm text-stone-500">{fromSister && sister.error ? tr("No se pudo cargar el menú de {0}: {1}. Se vuelve a intentar al actualizar la página.", sister.name, tr(sister.error)) : tr("No hay productos.")}</p>}
            </div>
            </div>
            </div>
          </div>
        ) : open && can("cobrar") ? (
          <PaymentPanel key={tab.balance} tab={tab} methods={methods} pending={pending} run={run} onClose={close} printOnClose={prefs.onClose}
            sii={sii.enabled && !tab.boleta_folio} wantBoleta={wantBoleta} setWantBoleta={setWantBoleta} boletaFail={boletaFail} />
        ) : <div />}

        {/* ───── Right: bill ───── */}
        <CuentaPanel sticky tab={tab} sisterName={sister.name} freeTables={freeTables} perms={perms} actions={actions} showBoletaFail={panel === "order"}
          addButton={<button onClick={() => { setPanel("order"); scrollTo("cuenta-top"); }}
            className={`rounded-xl border border-stone-300 py-2.5 text-sm font-semibold text-stone-700 hover:bg-stone-50 ${panel === "order" ? "lg:hidden" : ""}`}>{tr("Agregar productos")}</button>}
          payButton={panel === "order" ? <span className="inline-flex items-center gap-2"><Icon name="card" />{tr("Cobrar")}</span> : tr("← Pedido")}
          onPay={() => { const next = panel === "order" ? "pay" : "order"; setPanel(next); scrollTo(next === "pay" ? "cobrar" : "cuenta-top"); }} />
      </div>

      {/* Phone: floating bar with the total */}
      {editable && panel === "order" && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-page/95 p-3 shadow-[0_-4px_12px_rgba(0,0,0,0.06)] backdrop-blur lg:hidden">
          <div className="flex gap-2">
            <a href="#cuenta" className="flex flex-1 items-center justify-between rounded-xl bg-stone-900 px-4 py-3 font-semibold text-page">
              <span>{tr("Ver cuenta · {0}", foodItems.reduce((s, i) => s + i.quantity, 0))}</span>{(showPrices || can("cobrar")) && <span>{clp(tab.balance)}</span>}
            </a>
            {unsent > 0 && (
              <button disabled={pending} onClick={() => run(() => sendToKitchen(tab.id))} className="rounded-xl bg-blue-600 px-4 font-bold text-white">🔥 {unsent}</button>
            )}
          </div>
        </div>
      )}
      <div className="h-20 lg:hidden" />

      {picking && (
        <ModifierDialog product={picking} menu={picking.sister && sister.menu ? sister.menu : ownMenu} onClose={() => setPicking(null)}
          onAdd={(item) => { setPicking(null); run(() => addItem(tab.id, { ...item, sister: picking.sister })); }} />
      )}
    </div>
  );
}

/** A dish on the screen and which menu it comes from. */
type Dish = PosProduct & { sister: boolean };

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

function PaymentPanel({ tab, methods, pending, run, onClose, printOnClose, sii, wantBoleta, setWantBoleta, boletaFail }: {
  tab: TabDetail; methods: Props["methods"]; pending: boolean; run: (fn: () => Promise<unknown>) => void;
  onClose: TabActions["close"]; printOnClose: boolean;
  sii: boolean; wantBoleta: boolean; setWantBoleta: (v: boolean) => void; boletaFail: string | null;
}) {
  const tr = useT();
  const paid = tab.balance <= 0 && tab.items.length > 0;
  // After the last payment the panel shows the close buttons at its top: bring them into view (phones)
  useEffect(() => {
    if (paid) document.getElementById("cobrar")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [paid]);
  const [amount, setAmount] = useState(tab.balance);
  const [tip, setTip] = useState(0);
  const [split, setSplit] = useState(2);
  const [received, setReceived] = useState(0);
  const quick = [...new Set([amount + tip, Math.ceil((amount + tip) / 1000) * 1000, Math.ceil((amount + tip) / 5000) * 5000, Math.ceil((amount + tip) / 10000) * 10000])].filter((v) => v > 0).slice(0, 4);
  return (
    <div id="cobrar" className="h-fit scroll-mt-28 lg:scroll-mt-20 space-y-5 rounded-2xl border border-stone-200 bg-card p-5 shadow-sm">
      {paid && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
          <p className="font-bold text-emerald-800">{tr("✅ Cuenta pagada")}</p>
          {sii && (
            <label className="mt-2 flex items-center gap-2 text-sm font-semibold text-stone-800">
              <input type="checkbox" checked={wantBoleta} onChange={(e) => setWantBoleta(e.target.checked)} className="h-5 w-5 accent-brand" />
              {tr("Emitir boleta SII ({0})", clp(tab.subtotal - tab.discountTotal))}
            </label>
          )}
          {boletaFail && <BoletaFail error={boletaFail} pending={pending} onClose={onClose} />}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button disabled={pending} onClick={() => onClose(false)} className="rounded-xl bg-stone-900 py-3.5 font-bold text-page disabled:opacity-60">{tr("Cerrar cuenta")}</button>
            <button disabled={pending} onClick={() => onClose(true)} className={`rounded-xl py-3.5 font-bold disabled:opacity-60 ${printOnClose ? "bg-brand text-black" : "border border-stone-300 bg-card text-stone-800"}`}>{tr("🖨️ Cerrar e imprimir")}</button>
          </div>
        </div>
      )}
      <div className="flex items-baseline justify-between">
        <h2 className="text-lg font-bold text-stone-900">{tr("Cobrar")}</h2>
        <span className="text-sm text-stone-500">{tr("Saldo")}{" "}<b className="text-stone-900">{clp(tab.balance)}</b></span>
      </div>
      <div className="grid grid-cols-2 gap-3 text-sm">
        <label className="font-medium text-stone-700">{tr("Monto")}
          <input type="number" value={amount} onChange={(e) => setAmount(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-3 text-lg font-semibold" />
        </label>
        <label className="font-medium text-stone-700">{tr("Propina")}
          <input type="number" value={tip} onChange={(e) => setTip(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-3 text-lg font-semibold" />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button className={`rounded-full border px-3 py-1.5 ${tip === Math.round(tab.subtotal * 0.1) && tip > 0 ? "border-brand bg-brand/10 text-brand" : "border-stone-300 text-stone-700"}`} onClick={() => setTip(Math.round(tab.subtotal * 0.1))}>{tr("Propina 10% ({0})", clp(Math.round(tab.subtotal * 0.1)))}</button>
        <button className="rounded-full border border-stone-300 px-3 py-1.5 text-stone-700" onClick={() => setTip(0)}>{tr("Sin propina")}</button>
        <span className="ml-auto flex items-center gap-1 text-stone-700">{tr("Dividir en")}
          <input type="number" min={2} value={split} onChange={(e) => setSplit(Math.max(2, Number(e.target.value)))} className="w-14 rounded-lg border border-stone-300 px-2 py-1" />
          <button className="rounded-full border border-stone-300 px-3 py-1.5" onClick={() => setAmount(Math.ceil(tab.balance / split))}>{tr("{0} c/u", clp(Math.ceil(tab.balance / split)))}</button>
        </span>
      </div>
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-stone-500">{tr("Medio de pago")}</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {methods.map((m) => (
            <button key={m.id} disabled={pending || amount <= 0} onClick={() => run(() => addPayment(tab.id, m.id, amount, tip))}
              className="rounded-xl border-2 border-brand bg-brand px-2 py-3.5 text-sm font-bold text-black transition hover:bg-brand-dark disabled:border-stone-200 disabled:bg-stone-200 disabled:text-stone-400">
              {m.is_cash ? "💵 " : "💳 "}{tr(m.name)}
            </button>
          ))}
          {methods.length === 0 && <p className="col-span-full text-sm text-stone-500">{tr("No hay medios de pago. Impórtalos desde Justo en /setup.")}</p>}
        </div>
      </div>
      <div className="rounded-xl bg-stone-50 p-4 text-sm">
        <p className="mb-2 font-medium text-stone-700">{tr("Calcular vuelto (efectivo)")}</p>
        <div className="flex flex-wrap gap-2">
          {quick.map((v) => <button key={v} onClick={() => setReceived(v)} className="rounded-lg border border-stone-300 bg-card px-3 py-1.5 text-stone-700">{clp(v)}</button>)}
          <input type="number" placeholder={tr("Otro monto")} value={received || ""} onChange={(e) => setReceived(Number(e.target.value))} className="w-32 rounded-lg border border-stone-300 px-3 py-1.5" />
        </div>
        {received > 0 && <p className="mt-3 text-lg font-bold text-stone-900">{tr("Vuelto: {0}", clp(Math.max(0, received - amount - tip)))}</p>}
      </div>
    </div>
  );
}
