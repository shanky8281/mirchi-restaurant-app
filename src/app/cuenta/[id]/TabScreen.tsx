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
import { menuSections } from "@/lib/menu-sections";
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
  startPay?: boolean; // opens on the payment screen
  fromHome?: boolean; // came from Inicio: goes back there
};

export function TabScreen({ tab, menu: ownMenu, own, sister, methods, freeTables, sii, perms, startPay, fromHome }: Props) {
  const tr = useT();
  const showPrices = useShowPrices();
  const can = (p: string) => perms.includes(p);
  const actions = useTabActions(tab, sii, fromHome ? "inicio" : undefined);
  const { pending, error, run, close, issueLater, prefs, wantBoleta, setWantBoleta, boletaFail } = actions;
  const [fromSister, setFromSister] = useState(false);
  const menu = fromSister && sister.menu ? sister.menu : ownMenu;
  const [chosen, setCategory] = useState<string | null>(null);
  const category = menu.categories.some((c) => c.id === chosen) ? chosen : menu.categories[0]?.id ?? null;
  const subs = useMemo(() => menu.categories.find((c) => c.id === category)?.subs ?? [], [menu, category]);
  const [chosenSub, setSub] = useState<string | null>(null);
  const sub = chosenSub && subs.includes(chosenSub) ? chosenSub : subs[0] ?? null; // opens on the first one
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
    // A dish without a subcategory shows in the first one, so that it is never hidden
    return menu.products.filter((p) => p.category_id === category && (!sub || p.sub === sub || (sub === subs[0] && !subs.includes(p.sub ?? "")))).map((p) => ({ ...p, sister: fromSister }));
  }, [ownMenu, sister.menu, menu, fromSister, category, sub, subs, search]);

  const onProduct = (p: Dish) => {
    if (p.groups.length) setPicking(p);
    else run(() => addItem(tab.id, { productId: p.id, quantity: 1, modifiers: [], sister: p.sister }));
  };

  // While searching: one list, as found. Otherwise the best sellers and then the others by price
  const { best, rest } = search.trim() ? { best: [], rest: products } : menuSections(products);
  const dish = (p: Dish) => (
    <button key={`${p.sister}${p.id}`} disabled={pending} onClick={() => onProduct(p)}
      className="flex min-h-13 items-center gap-2 rounded-xl border border-stone-200 bg-card px-3 py-2.5 max-sm:min-h-11 max-sm:rounded-lg max-sm:py-1.5 text-left shadow-sm transition hover:border-brand active:bg-stone-100 disabled:opacity-60">
      <span className="min-w-0 flex-1 break-words text-[15px] font-semibold leading-snug text-stone-900 max-sm:text-sm max-sm:leading-tight">{p.name}
        {search.trim() && p.sister !== fromSister && <span className="ml-1.5"><BrandTag name={p.sister ? sister.name : own} /></span>}
        {showPrices && <span className="block text-[13px] font-bold text-brand sm:hidden">{clp(p.price)}</span>}
        {p.groups.length > 0 && <span className="block text-xs font-medium text-stone-500">{tr("Con opciones")}</span>}
      </span>
      {showPrices && <span className="text-sm font-bold text-brand max-sm:hidden">{clp(p.price)}</span>}
      <span aria-hidden className="shrink-0 text-xl font-bold leading-none text-brand">+</span>
    </button>
  );

  const unsent = tab.items.filter((i) => !i.sent_to_kitchen_at).length;
  const foodItems = tab.items.filter((i) => !isDeliveryFee(i.name));
  const isDelivery = tab.service === "delivery" || !!tab.channel;
  // Taking orders: Mesas permission, or Delivery permission on a delivery order
  const editable = open && (can("mesas") || (isDelivery && can("delivery")));
  const title = tab.tables.length ? tr("Mesa {0}", tab.tables.map((t) => t.name).join(", ")) : (tab.customer_name ?? tr("Cuenta {0}", tab.code));

  const backText = fromHome ? tr("← Dashboard") : isDelivery ? tr("← Delivery") : tr("← Mesas");

  return (
    <div id="cuenta-top" className="scroll-mt-28 lg:scroll-mt-20 space-y-3">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-3 max-sm:gap-2">
        <Link prefetch={false} href={fromHome ? "/" : isDelivery ? "/pedidos" : "/mesas"} className="rounded-xl border border-stone-300 bg-card px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
          aria-label={backText}><span className="sm:hidden">←</span><span className="max-sm:hidden">{backText}</span></Link>
        <h1 className="figures min-w-0 text-stone-900 max-sm:!text-[26px]">{tr(title)}</h1>
        <span className={`${tab.tables.length ? "max-sm:hidden " : ""}rounded-md bg-stone-200 px-2 py-0.5 font-mono text-xs text-stone-600`}>#{tab.code}</span>
        {!open && <span className="rounded-full bg-stone-800 px-3 py-1 text-xs font-medium text-page">{tab.status === "closed" ? tr("Cerrada") : tr("Anulada")}</span>}
        {!open && <button onClick={() => printTab(tab.id)} className="rounded-xl border border-stone-300 bg-card px-3 py-1.5 text-sm font-semibold text-stone-700"><span className="inline-flex items-center gap-2"><Icon name="print" />{tr("Imprimir")}</span></button>}
        {tab.boleta_folio
          ? <button onClick={() => printTab(tab.id)} className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-sm font-semibold text-emerald-800">{tr("🧾 Boleta N° {0}", tab.boleta_folio)}</button>
          : sii.enabled && tab.status === "closed" && can("cobrar") && <button disabled={pending} onClick={issueLater} className="rounded-xl border border-stone-300 bg-card px-3 py-1.5 text-sm font-semibold text-stone-700 disabled:opacity-50">{tr("🧾 Emitir boleta SII")}</button>}
        {isDelivery && <span className="rounded-full bg-emerald-600 px-3 py-1 text-xs font-semibold text-white">{tr("{0} · precios Delivery", tr(channelName(tab.channel)))}</span>}
        {editable && !isDelivery && (
          <div className="ml-auto flex items-center gap-2 rounded-xl border border-stone-200 bg-card px-2 py-1 text-sm max-sm:gap-1 max-sm:px-1.5 max-sm:py-0.5 text-stone-700">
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
            {/* Phones: restaurant and search share one row, so that the dishes start higher */}
            <div className="flex gap-2 sm:flex-col sm:gap-3">
            {(sister.error || (sister.menu?.products.length ?? 0) > 0) && (
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-stone-200 p-1 max-sm:flex-1 max-sm:gap-0.5">
                {[own, sister.name].map((name, i) => (
                  <button key={name} aria-pressed={fromSister === !!i} onClick={() => setFromSister(!!i)}
                    className={`rounded-lg py-2.5 text-sm font-bold max-sm:py-2 max-sm:text-[13px] ${fromSister === !!i ? "bg-brand text-black" : "text-stone-600"}`}>{name}</button>
                ))}
              </div>
            )}
            <div className="relative max-sm:min-w-0 max-sm:flex-1">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 max-sm:left-2.5"><Icon name="search" /></span>
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={tr("Buscar producto…")}
                className="w-full rounded-xl border border-stone-300 bg-card py-3 pl-10 pr-3 text-base shadow-sm focus:border-brand focus:outline-none text-ellipsis max-sm:h-full max-sm:py-2 max-sm:pl-8 max-sm:pr-1" />
            </div>
            </div>
            <div id="platos" className="flex scroll-mt-32 gap-3 max-sm:gap-2.5 lg:scroll-mt-20">
            {!search && (
              /* Categories in a column at the side on every device, and dishes as a plain list without photos (Shanky, 2026-12-30). Photos stay in Menú and on the website */
              <nav aria-label={tr("Categorías")} // The padding leaves room for the shadows
                className="no-scrollbar sticky top-32 -mx-3 -mt-1 flex max-h-[calc(100dvh-13rem)] w-34 shrink-0 flex-col gap-2 self-start max-sm:w-28 max-sm:gap-1.5 max-sm:pr-2 overflow-y-auto px-3 pb-5 pt-1 sm:w-46 lg:top-20 lg:max-h-[calc(100vh-6rem)] xl:w-54">
                {menu.categories.map((c) => (
                  <button key={c.id} onClick={() => { setCategory(c.id); setSub(null); if ((document.getElementById("platos")?.getBoundingClientRect().top ?? 0) < 0) scrollTo("platos"); }}
                    aria-pressed={category === c.id} className={`cat-box block w-full shrink-0 rounded-xl border px-2.5 py-2.5 text-left text-[13px] font-semibold leading-snug transition hyphens-auto break-words hover:-translate-y-0.5 max-sm:rounded-lg max-sm:px-2 max-sm:py-2 max-sm:text-xs sm:px-3 sm:text-sm ${
                      category === c.id ? "border-brand bg-brand text-black" : "mesa-free text-stone-900"}`}>
                    <span className="sm:hidden">{shortName(c.name)}</span><span className="max-sm:hidden">{c.name}</span>
                  </button>
                ))}
              </nav>
            )}
            <div className="min-w-0 flex-1">
            {subs.length > 0 && (
              /* Subcategories of the chosen category, in one box over its dishes */
              <div role="group" aria-label={tr("Subcategorías")} className="cat-box mesa-free mb-4 flex flex-wrap gap-2 rounded-xl border p-2.5 max-sm:mb-3 max-sm:grid max-sm:grid-cols-2 max-sm:gap-1.5 max-sm:p-1.5">
                {subs.map((s) => (
                  <button key={s} aria-pressed={sub === s} onClick={() => setSub(s)}
                    className={`rounded-lg border px-3 py-2 text-sm font-semibold max-sm:min-h-10 max-sm:px-1 max-sm:py-1 max-sm:text-xs max-sm:leading-tight ${sub === s ? "border-brand bg-brand text-black" : "border-[#a9cdf5] bg-[#cfe5ff] text-black"}`}>{tr(s)}</button>
                ))}
              </div>
            )}
            {best.length > 0 && <>
              <h2 className="mb-2 text-sm font-bold text-stone-900 max-sm:mb-1.5 max-sm:text-[13px]">{tr("Más vendidos")}</h2>
              <div className="grid gap-2 max-sm:gap-1.5 sm:grid-cols-2">{best.map(dish)}</div>
              {rest.length > 0 && <hr className="my-4 border-t-2 max-sm:my-3 border-stone-300" />}
            </>}
            <div className="grid gap-2 max-sm:gap-1.5 sm:grid-cols-2">{rest.map(dish)}</div>
            {products.length === 0 && <p className="py-10 text-center text-sm text-stone-500">{fromSister && sister.error ? tr("No se pudo cargar el menú de {0}: {1}. Se vuelve a intentar al actualizar la página.", sister.name, tr(sister.error)) : tr("No hay productos.")}</p>}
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
        <div className="!mb-0 fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-page/95 p-3 max-sm:py-2 shadow-[0_-4px_12px_rgba(0,0,0,0.06)] backdrop-blur lg:hidden">
          <div className="flex gap-2">
            <a href="#cuenta" className="flex flex-1 items-center justify-between rounded-xl bg-stone-900 px-4 py-3 font-semibold text-page max-sm:py-2.5">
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

/** "Complementarios - Naan" is "Naan" in the narrow column of a phone. */
const shortName = (s: string) => s.replace(/^complementarios?\s*-\s*/i, "").replace(/\s*\([^)]*\)$/, "");

/** A dish on the screen and which menu it comes from. */
type Dish = PosProduct & { sister: boolean };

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
