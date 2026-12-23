"use client";

import { useT } from "@/components/Lang";
import { notesText } from "@/lib/i18n";
import { Icon } from "@/components/Icon";
import { useEffect, useMemo, useState, useTransition } from "react";
import { printTab, printBoleta, usePrintPrefs } from "@/components/print";
import { groupModifiers } from "@/lib/modifiers";
import { ModifierDialog } from "@/components/ModifierDialog";
import Link from "next/link";
import { channelName } from "@/lib/channels";
import type { PosMenu, PosProduct, TabDetail } from "@/lib/pos";
import { clp } from "@/lib/money";
import { isDeliveryFee } from "@/lib/bill";
import { CLUB, pts } from "@/lib/club-rules";
import {
  addItem, setItemQuantity, removeItem, sendToKitchen, setGuests, moveToTable,
  addPayment, voidPayment, addDiscount, closeTab, voidTab, emitBoleta,
} from "../../pos-actions";
import { ClubBox } from "./ClubBox";
import { removeRewardFromTab } from "./club-actions";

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
};

const itemTotal = (i: TabDetail["items"][number]) =>
  i.quantity * (i.unit_price + i.modifiers.reduce((s, m) => s + m.unit_price * m.quantity, 0));

export function TabScreen({ tab, menu: ownMenu, own, sister, methods, freeTables, sii, perms }: Props) {
  const tr = useT();
  const can = (p: string) => perms.includes(p);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [fromSister, setFromSister] = useState(false);
  const menu = fromSister && sister.menu ? sister.menu : ownMenu;
  const [chosen, setCategory] = useState<string | null>(null);
  const category = menu.categories.some((c) => c.id === chosen) ? chosen : menu.categories[0]?.id ?? null;
  const [search, setSearch] = useState("");
  const [picking, setPicking] = useState<Dish | null>(null);
  const [panel, setPanel] = useState<"order" | "pay">("order");
  const open = tab.status === "open";
  const prefs = usePrintPrefs();
  const scrollTo = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  const [wantBoleta, setWantBoleta] = useState(sii.enabled && sii.auto && !tab.boleta_folio);
  const [boletaFail, setBoletaFail] = useState<string | null>(null);
  const close = (print: boolean, boleta = sii.enabled && wantBoleta && !tab.boleta_folio) => run(async () => {
    setBoletaFail(null);
    if (print) printTab(tab.id, { boleta }); // opened right away (needs the tap); with a boleta it waits for the folio
    if (boleta) {
      const r = await emitBoleta(tab.id);
      if ("error" in r) { setBoletaFail(r.error); return; }
    }
    await closeTab(tab.id);
  });
  const issueLater = () => run(async () => {
    const r = await emitBoleta(tab.id);
    if ("error" in r) setError(tr("No se emitió la boleta: {0}", tr(r.error)));
  });

  const run = (fn: () => Promise<unknown>) =>
    start(async () => {
      setError(null);
      try { await fn(); } catch (e) {
        const msg = (e as Error).message;
        if (!msg.includes("NEXT_REDIRECT")) setError(msg); else throw e;
      }
    });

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
  // Delivery charges (Uber Delivery / Despacho) are shown below the subtotal, not with the food
  const foodItems = tab.items.filter((i) => !isDeliveryFee(i.name));
  const feeItems = tab.items.filter((i) => isDeliveryFee(i.name));
  const feeTotal = feeItems.reduce((s, i) => s + i.unit_price * i.quantity, 0);
  const isDelivery = tab.service === "delivery" || !!tab.channel;
  // Taking orders: Mesas permission, or Delivery permission on a delivery order
  const editable = open && (can("mesas") || (isDelivery && can("delivery")));
  const title = tab.tables.length ? tr("Mesa {0}", tab.tables.map((t) => t.name).join(", ")) : (tab.customer_name ?? tr("Cuenta {0}", tab.code));

  const kitchenLabel: Record<string, string> = { new: tr("En cocina"), preparing: tr("Preparando"), ready: tr("Listo"), served: tr("Servido") };

  return (
    <div id="cuenta-top" className="scroll-mt-28 lg:scroll-mt-20 space-y-3">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-3">
        <Link href={isDelivery ? "/pedidos" : "/mesas"} className="rounded-xl border border-stone-300 bg-card px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50">{isDelivery ? tr("← Delivery") : tr("← Mesas")}</Link>
        <h1 className="figures text-stone-900">{tr(title)}</h1>
        <span className="rounded-md bg-stone-200 px-2 py-0.5 font-mono text-xs text-stone-600">#{tab.code}</span>
        {!open && <span className="rounded-full bg-stone-800 px-3 py-1 text-xs font-medium text-black">{tab.status === "closed" ? tr("Cerrada") : tr("Anulada")}</span>}
        {!open && <button onClick={() => printTab(tab.id)} className="rounded-xl border border-stone-300 bg-card px-3 py-1.5 text-sm font-semibold text-stone-700"><span className="inline-flex items-center gap-2"><Icon name="print" />{tr("Imprimir")}</span></button>}
        {tab.boleta_folio
          ? <button onClick={() => printBoleta(tab.id)} className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-sm font-semibold text-emerald-800">{tr("🧾 Boleta N° {0}", tab.boleta_folio)}</button>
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
      {isDelivery && (tab.customer_phone || tab.delivery_address || tab.notes) && (
        <div className="flex flex-wrap gap-x-5 gap-y-1 rounded-xl border border-stone-200 bg-card px-4 py-2.5 text-sm text-stone-700">
          {tab.customer_phone && <span>📞 {tab.customer_phone}</span>}
          {tab.delivery_address && <span>📍 {tab.delivery_address}</span>}
          {tab.notes && <span>📝 {notesText(tr, tab.notes)}</span>}
        </div>
      )}
      {tab.sister_error && (
        <p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <b>{tr("La cocina de {0} todavía no tiene los últimos cambios de esta cuenta", sister.name)}</b>{" "}{tr("({0}). Se reintenta solo; mientras tanto, avísales.", tab.sister_error)}
        </p>
      )}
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
            {!search && (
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
            <div className="flex gap-3">
            {!search && (
              /* Desktop: category list on the left, no sideways scrolling */
              <nav className="sticky top-20 hidden max-h-[calc(100vh-6rem)] w-48 shrink-0 self-start overflow-y-auto rounded-2xl border border-stone-200 bg-card p-2 xl:block">
                {menu.categories.map((c) => (
                  <button key={c.id} onClick={() => setCategory(c.id)}
                    className={`block w-full rounded-lg px-3 py-2 text-left text-sm font-medium leading-snug ${
                      category === c.id ? "bg-brand text-black" : "text-stone-700 hover:bg-stone-100"}`}>
                    {c.name}
                  </button>
                ))}
              </nav>
            )}
            <div className="min-w-0 flex-1">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 2xl:grid-cols-4">
              {products.map((p) => (
                <button key={`${p.sister}${p.id}`} disabled={pending} onClick={() => onProduct(p)}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-stone-200 bg-card text-left shadow-sm transition hover:-translate-y-0.5 hover:border-brand hover:shadow-md disabled:opacity-60">
                  <ProductImage src={p.image_url} name={p.name} />
                  <div className="flex flex-1 flex-col justify-between gap-1 p-3">
                    <div className="line-clamp-2 text-sm font-semibold leading-snug text-stone-900">{p.name}</div>
                    {search.trim() && p.sister !== fromSister && <div><BrandTag name={p.sister ? sister.name : own} /></div>}
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-brand">{clp(p.price)}</span>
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
        <aside id="cuenta" className="flex h-fit scroll-mt-28 lg:scroll-mt-20 flex-col rounded-2xl border border-stone-200 bg-card shadow-sm lg:sticky lg:top-20">
          <div className="flex items-center justify-between border-b border-stone-100 px-4 py-3">
            <h2 className="font-semibold text-stone-900">{tr("Cuenta")}</h2>
            <span className="text-xs text-stone-500">{tr("{0} productos", foodItems.reduce((s, i) => s + i.quantity, 0))}</span>
          </div>
          <ul className="max-h-[45vh] divide-y divide-stone-100 overflow-y-auto px-4">
            {foodItems.map((i) => (
              <li key={i.id} className="flex gap-3 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-stone-900"><span className="text-brand">{i.quantity}×</span> {i.name}</div>
                  {groupModifiers(i.modifiers).map((g, k) => (
                    <div key={k} className="text-xs text-stone-500">{g.label ? <><span className="font-semibold text-stone-700">{tr(g.label)}:</span> {g.items.join(", ")}</> : g.items.map((x, j) => <div key={j}>+ {x}</div>)}</div>
                  ))}
                  {i.comment && <div className="mt-0.5 text-xs italic text-amber-700">“{i.comment}”</div>}
                  {i.brand && <span className="mr-1"><BrandTag name={sister.name} /></span>}
                  <span className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                    i.sent_to_kitchen_at ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
                    {i.sent_to_kitchen_at ? (kitchenLabel[i.kitchen_status] ?? tr("En cocina")) : tr("Sin enviar")}
                  </span>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <div className="font-semibold text-stone-900">{clp(itemTotal(i))}</div>
                  {editable && (
                    <div className="flex gap-1">
                      {!i.sent_to_kitchen_at && <>
                        <button className="h-7 w-7 rounded-lg bg-stone-100 font-bold text-stone-700" onClick={() => run(() => setItemQuantity(i.id, i.quantity - 1))}>−</button>
                        <button className="h-7 w-7 rounded-lg bg-stone-100 font-bold text-stone-700" onClick={() => run(() => setItemQuantity(i.id, i.quantity + 1))}>+</button>
                      </>}
                      {(!i.sent_to_kitchen_at || can("anular")) && <button className="h-7 w-7 rounded-lg bg-red-50 text-red-600" title={tr("Quitar")}
                        onClick={() => {
                          if (!i.sent_to_kitchen_at) return run(() => removeItem(i.id));
                          const reason = prompt(tr("Ya salió a cocina. Motivo de la anulación:"));
                          if (reason) run(() => removeItem(i.id, reason));
                        }}>✕</button>}
                    </div>
                  )}
                </div>
              </li>
            ))}
            {foodItems.length === 0 && <li className="py-10 text-center text-sm text-stone-400">{tr("Agrega productos desde el menú")}</li>}
          </ul>

          <dl className="space-y-1.5 border-t border-stone-100 bg-stone-50 px-4 py-3 text-sm">
            <div className="flex justify-between text-stone-600"><dt>{tr("Subtotal")}</dt><dd>{clp(tab.subtotal - feeTotal)}</dd></div>
            {feeItems.map((i) => (
              <div key={i.id} className="flex justify-between text-stone-600">
                <dt>{i.name}{open && can("descuentos") && <button className="ml-2 text-xs text-red-600 underline" onClick={() => run(() => removeItem(i.id, "Despacho quitado"))}>{tr("quitar")}</button>}</dt>
                <dd>{clp(i.unit_price * i.quantity)}</dd>
              </div>
            ))}
            {tab.discounts.map((d) => <div key={d.id} className="flex justify-between text-emerald-700"><dt>{d.name}{open && d.club_state === "ok" && can("cobrar") && <button className="ml-2 text-xs text-red-600 underline" onClick={() => run(async () => { const r = await removeRewardFromTab(tab.id, d.id); if (!r.ok) setError(r.error); })}>{tr("quitar")}</button>}</dt><dd>−{clp(d.amount)}</dd></div>)}
            {tab.payments.map((p) => (
              <div key={p.id} className="flex justify-between text-stone-600">
                <dt>{tr(p.method)}{p.tip_amount > 0 && <span className="text-stone-400">{" "}{tr("(+{0} propina)", clp(p.tip_amount))}</span>}
                  {open && can("descuentos") && <button className="ml-2 text-xs text-red-600 underline" onClick={() => run(() => voidPayment(p.id))}>{tr("anular")}</button>}
                </dt>
                <dd>−{clp(p.amount)}</dd>
              </div>
            ))}
            <div className="flex items-baseline justify-between pt-1 text-stone-900"><dt className="font-semibold">{tr("Por pagar")}</dt><dd className="text-2xl font-extrabold">{clp(tab.balance)}</dd></div>
          </dl>

          {open && (editable || can("cobrar"))
            ? <ClubBox tabId={tab.id} memberId={tab.club_member_id} name={tab.club_name} used={tab.discounts.filter((d) => d.club_state).length} canRedeem={can("cobrar")} />
            : tab.club_name && <p className="border-t border-stone-100 px-4 py-3 text-sm text-stone-700"><b className="text-brand">{CLUB.name}</b> · {tab.club_name}{tab.club_points ? ` · +${pts(tab.club_points)}` : ""}</p>}

          {open && (
            <div className="grid gap-2 border-t border-stone-100 p-4">
              {editable && <button disabled={pending || unsent === 0} onClick={() => run(() => sendToKitchen(tab.id))}
                className="rounded-xl bg-emerald-600 py-3.5 text-base font-bold text-white shadow-sm transition hover:bg-emerald-500 disabled:bg-stone-200 disabled:text-stone-400 disabled:shadow-none">
                <span className="inline-flex items-center gap-2"><Icon name="flame" />{tr("Enviar a cocina")}{" "}{unsent > 0 && `(${unsent})`}</span>
              </button>}
              {can("cobrar") && <div className="grid grid-cols-2 gap-2">
                <button onClick={() => { const next = panel === "order" ? "pay" : "order"; setPanel(next); scrollTo(next === "pay" ? "cobrar" : "cuenta-top"); }}
                  className="rounded-xl bg-brand py-3 font-semibold text-black hover:bg-brand-dark">
                  {panel === "order" ? <span className="inline-flex items-center gap-2"><Icon name="card" />{tr("Cobrar")}</span> : tr("← Pedido")}
                </button>
                <button disabled={pending || tab.balance > 0 || tab.items.length === 0} onClick={() => close(prefs.onClose)}
                  className="rounded-xl bg-stone-900 py-3 font-semibold text-black hover:bg-stone-800 disabled:bg-stone-200 disabled:text-stone-400">{tr("Cerrar cuenta{0}", prefs.onClose ? " 🖨️" : "")}</button>
              </div>}
              <button disabled={tab.items.length === 0} onClick={() => printTab(tab.id)}
                className="rounded-xl border border-stone-300 py-2.5 text-sm font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-40"><span className="inline-flex items-center gap-2"><Icon name="print" />{tr("Imprimir cuenta")}</span></button>
              {((editable && freeTables.length > 0) || can("descuentos") || can("anular")) && <details className="text-sm">
                <summary className="cursor-pointer py-1 text-stone-500">{tr("Más opciones")}</summary>
                <div className="mt-2 grid gap-2">
                  {editable && freeTables.length > 0 && (
                    <select defaultValue="" className="w-full rounded-xl border border-stone-300 px-3 py-2.5"
                      onChange={(e) => e.target.value && run(() => moveToTable(tab.id, e.target.value))}>
                      <option value="">{tr("Cambiar a mesa…")}</option>
                      {freeTables.map((t) => <option key={t.id} value={t.id}>{tr("Mesa {0}", t.name)}</option>)}
                    </select>
                  )}
                  {can("descuentos") && <button className="rounded-xl border border-stone-300 py-2.5 text-stone-700" onClick={() => {
                    const amount = Number(prompt(tr("Monto del descuento (CLP):")));
                    if (amount > 0) run(() => addDiscount(tab.id, "Descuento", amount));
                  }}>{tr("Aplicar descuento")}</button>}
                  {can("anular") && <button className="rounded-xl border border-red-200 py-2.5 text-red-600" onClick={() => {
                    const reason = prompt(tr("Motivo para anular la cuenta:"));
                    if (reason) run(() => voidTab(tab.id, reason));
                  }}>{tr("Anular cuenta")}</button>}
                </div>
              </details>}
            </div>
          )}
        </aside>
      </div>

      {/* Phone: floating bar with the total */}
      {editable && panel === "order" && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-black/95 p-3 shadow-[0_-4px_12px_rgba(0,0,0,0.06)] backdrop-blur lg:hidden">
          <div className="flex gap-2">
            <a href="#cuenta" className="flex flex-1 items-center justify-between rounded-xl bg-stone-900 px-4 py-3 font-semibold text-black">
              <span>{tr("Ver cuenta · {0}", foodItems.reduce((s, i) => s + i.quantity, 0))}</span><span>{clp(tab.balance)}</span>
            </a>
            {unsent > 0 && (
              <button disabled={pending} onClick={() => run(() => sendToKitchen(tab.id))} className="rounded-xl bg-emerald-600 px-4 font-bold text-white">🔥 {unsent}</button>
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

const BrandTag = ({ name }: { name: string }) =>
  <span className="inline-block rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-violet-800">{name}</span>;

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
  onClose: (print: boolean, boleta?: boolean) => void; printOnClose: boolean;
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
          {boletaFail && (
            <div className="mt-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              <p><b>{tr("No se emitió la boleta:")}</b> {boletaFail}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button disabled={pending} onClick={() => onClose(false, true)} className="rounded-lg bg-brand px-3 py-2 font-semibold text-black">{tr("Reintentar boleta")}</button>
                <button disabled={pending} onClick={() => onClose(false, false)} className="rounded-lg border border-red-300 bg-card px-3 py-2 font-semibold text-red-700">{tr("Cerrar sin boleta")}</button>
              </div>
            </div>
          )}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button disabled={pending} onClick={() => onClose(false)} className="rounded-xl bg-stone-900 py-3.5 font-bold text-black disabled:opacity-60">{tr("Cerrar cuenta")}</button>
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
