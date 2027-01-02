"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useT } from "@/components/Lang";
import { useShowPrices } from "@/components/Prices";
import { Icon } from "@/components/Icon";
import { hasPrinter, printTab, usePrintPrefs } from "@/components/print";
import { notesText } from "@/lib/i18n";
import { canSetFee, isDeliveryFee } from "@/lib/bill";
import { CLUB, pts } from "@/lib/club-rules";
import { groupModifiers } from "@/lib/modifiers";
import { clp } from "@/lib/money";
import type { TabDetail } from "@/lib/pos";
import {
  setItemQuantity, removeItem, sendToKitchen, setDeliveryFee, moveToTable, voidPayment, addDiscount, closeTab, voidTab, emitBoleta, type AfterClose,
} from "../../pos-actions";
import { ClubBox } from "./ClubBox";
import { removeRewardFromTab } from "./club-actions";

const itemTotal = (i: TabDetail["items"][number]) =>
  i.quantity * (i.unit_price + i.modifiers.reduce((s, m) => s + m.unit_price * m.quantity, 0));

export type TabActions = ReturnType<typeof useTabActions>;

/** What can be done with a cuenta, and its waiting / error state. `reload` runs after each action where the page does not refresh the cuenta by itself (Inicio). */
export function useTabActions(tab: TabDetail, sii: { enabled: boolean; auto: boolean }, after?: AfterClose, reload?: () => Promise<unknown>) {
  const tr = useT();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [wantBoleta, setWantBoleta] = useState(sii.enabled && sii.auto && !tab.boleta_folio);
  const [boletaFail, setBoletaFail] = useState<string | null>(null);
  const prefs = usePrintPrefs();
  const run = (fn: () => Promise<unknown>) =>
    start(async () => {
      setError(null);
      try { await fn(); await reload?.(); } catch (e) {
        const msg = (e as Error).message;
        if (!msg.includes("NEXT_REDIRECT")) setError(msg); else throw e;
      }
    });
  const close = (print: boolean, boleta = sii.enabled && wantBoleta && !tab.boleta_folio) => run(async () => {
    setBoletaFail(null);
    // A print window opens right away (it needs the tap) and waits for the folio; the printer computer gets the finished boleta
    const later = boleta && hasPrinter();
    if (print && !later) printTab(tab.id, { boleta });
    if (boleta) {
      const r = await emitBoleta(tab.id);
      if ("error" in r) { setBoletaFail(r.error); return; }
      if (print && later) printTab(tab.id);
    }
    await closeTab(tab.id, after);
  });
  const voidBill = (reason: string) => run(() => voidTab(tab.id, reason, after));
  const issueLater = () => run(async () => {
    const r = await emitBoleta(tab.id);
    if ("error" in r) setError(tr("No se emitió la boleta: {0}", tr(r.error)));
  });
  return { pending, error, setError, run, close, voidBill, issueLater, prefs, wantBoleta, setWantBoleta, boletaFail };
}

/** The "Cuenta" panel: dishes, totals, club and buttons. Used next to the menu (Mesas) and on the side of Inicio. */
export function CuentaPanel({ tab, sisterName, freeTables, perms, actions, payButton, onPay, addButton, showBoletaFail, sticky }: {
  tab: TabDetail; sisterName: string; freeTables: { id: string; name: string }[]; perms: string[]; actions: TabActions;
  payButton: ReactNode; onPay: () => void; /** "Agregar productos", under Enviar a cocina. */ addButton?: ReactNode; showBoletaFail: boolean; /** Stays in view while the page scrolls. */ sticky?: boolean;
}) {
  const tr = useT();
  const showPrices = useShowPrices();
  const can = (p: string) => perms.includes(p);
  // To charge, the amount has to be seen
  const showTotal = showPrices || can("cobrar");
  const { pending, error, setError, run, close, voidBill, prefs, boletaFail } = actions;
  const open = tab.status === "open";
  const unsent = tab.items.filter((i) => !i.sent_to_kitchen_at).length;
  // Delivery charges (Uber Delivery / Despacho) are shown below the subtotal, not with the food
  const foodItems = tab.items.filter((i) => !isDeliveryFee(i.name));
  const feeItems = tab.items.filter((i) => isDeliveryFee(i.name));
  const feeTotal = feeItems.reduce((s, i) => s + i.unit_price * i.quantity, 0);
  // Taking orders: Mesas permission, or Delivery permission on a delivery order
  const editable = open && (can("mesas") || ((tab.service === "delivery" || !!tab.channel) && can("delivery")));
  const feeField = editable && canSetFee(tab) && (foodItems.length > 0 || feeTotal > 0);
  const kitchenLabel: Record<string, string> = { new: tr("En cocina"), preparing: tr("Preparando"), ready: tr("Listo"), served: tr("Servido") };

  return (
    <aside id="cuenta" className={`flex h-fit scroll-mt-28 lg:scroll-mt-20 flex-col rounded-2xl border border-stone-200 bg-card shadow-sm ${sticky ? "lg:sticky lg:top-20" : ""}`}>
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
              {i.brand && <span className="mr-1"><BrandTag name={sisterName} /></span>}
              <span className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                i.sent_to_kitchen_at && i.kitchen_status === "ready" ? "bg-emerald-600 text-white" : i.sent_to_kitchen_at ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
                {i.sent_to_kitchen_at ? (kitchenLabel[i.kitchen_status] ?? tr("En cocina")) : tr("Sin enviar")}
              </span>
            </div>
            <div className="flex flex-col items-end gap-1">
              {showPrices && <div className="font-semibold text-stone-900">{clp(itemTotal(i))}</div>}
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

      {/* Right under the dishes, blue like in Justo, so it can't be mistaken for the print button at the bottom */}
      {editable && <div className="grid gap-2 border-t border-stone-100 px-4 py-3">
        <button disabled={pending || unsent === 0} onClick={() => run(() => sendToKitchen(tab.id))}
          className="rounded-xl bg-blue-600 py-3.5 text-base font-bold text-white shadow-sm transition hover:bg-blue-500 disabled:bg-stone-200 disabled:text-stone-400 disabled:shadow-none">
          <span className="inline-flex items-center gap-2"><Icon name="flame" />{tr("Enviar a cocina")}{" "}{unsent > 0 && `(${unsent})`}</span>
        </button>
        {addButton}
      </div>}

      {(showTotal || feeField) && <dl className="space-y-1.5 border-t border-stone-100 bg-stone-50 px-4 py-3 text-sm">
        {showPrices && <div className="flex justify-between text-stone-600"><dt>{tr("Subtotal")}</dt><dd>{clp(tab.subtotal - feeTotal)}</dd></div>}
        {feeField && (
          <div className="flex items-center justify-between text-stone-600">
            <dt><label htmlFor="despacho">{tr("Despacho")}</label></dt>
            <dd className="flex items-center rounded-lg border border-stone-300 bg-card px-2.5 focus-within:border-brand">
              <span className="text-stone-400">$</span>
              <input id="despacho" key={`${feeTotal}${error ?? ""}`} defaultValue={feeTotal ? feeTotal.toLocaleString("es-CL") : ""} placeholder="0" inputMode="numeric" autoComplete="off"
                onFocus={(e) => e.target.select()} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
                onBlur={(e) => { const n = Number(e.target.value.replace(/\D/g, "")); if (n !== feeTotal) run(async () => { const r = await setDeliveryFee(tab.id, n); if (r.error) setError(r.error); }); }}
                className="w-24 bg-transparent py-2 text-right text-base font-semibold text-stone-900 focus:outline-none" />
            </dd>
          </div>
        )}
        {showTotal && !feeField && feeItems.map((i) => (
          <div key={i.id} className="flex justify-between text-stone-600">
            <dt>{i.name}{open && can("descuentos") && <button className="ml-2 text-xs text-red-600 underline" onClick={() => run(() => removeItem(i.id, "Despacho quitado"))}>{tr("quitar")}</button>}</dt>
            <dd>{clp(i.unit_price * i.quantity)}</dd>
          </div>
        ))}
        {showTotal && tab.discounts.map((d) => <div key={d.id} className="flex justify-between text-emerald-700"><dt>{d.name}{open && d.club_state === "ok" && can("cobrar") && <button className="ml-2 text-xs text-red-600 underline" onClick={() => run(async () => { const r = await removeRewardFromTab(tab.id, d.id); if (!r.ok) setError(r.error); })}>{tr("quitar")}</button>}</dt><dd>−{clp(d.amount)}</dd></div>)}
        {showTotal && tab.payments.map((p) => (
          <div key={p.id} className="flex justify-between text-stone-600">
            <dt>{tr(p.method)}{p.tip_amount > 0 && <span className="text-stone-400">{" "}{tr("(+{0} propina)", clp(p.tip_amount))}</span>}
              {open && can("descuentos") && <button className="ml-2 text-xs text-red-600 underline" onClick={() => run(() => voidPayment(p.id))}>{tr("anular")}</button>}
            </dt>
            <dd>−{clp(p.amount)}</dd>
          </div>
        ))}
        {showTotal && <div className="flex items-baseline justify-between pt-1 text-stone-900"><dt className="font-semibold">{tr("Por pagar")}</dt><dd className="text-2xl font-extrabold">{clp(tab.balance)}</dd></div>}
      </dl>}

      {/* No sign-up here (Shanky, 2026-12-30): the club only shows on the cuenta of someone who is already in it */}
      {open && tab.club_member_id && (editable || can("cobrar"))
        ? <ClubBox tabId={tab.id} memberId={tab.club_member_id} name={tab.club_name} used={tab.discounts.filter((d) => d.club_state).length} canRedeem={can("cobrar")} />
        : tab.club_name && <p className="border-t border-stone-100 px-4 py-3 text-sm text-stone-700"><b className="text-brand">{CLUB.name}</b> · {tab.club_name}{tab.club_points ? ` · +${pts(tab.club_points)}` : ""}</p>}

      {showBoletaFail && boletaFail && <div className="border-t border-stone-100 px-4 py-3"><BoletaFail error={boletaFail} pending={pending} onClose={close} /></div>}
      {open && (
        <div className="grid gap-2 border-t border-stone-100 p-4">
          <button disabled={pending || tab.items.length === 0} onClick={() => printTab(tab.id)}
            className="rounded-xl bg-violet-600 py-3.5 text-base font-bold text-white shadow-sm transition hover:bg-violet-500 disabled:bg-stone-200 disabled:text-stone-400 disabled:shadow-none"><span className="inline-flex items-center gap-2"><Icon name="print" />{tr("Imprimir cuenta")}</span></button>
          {can("cobrar") && <div className="grid grid-cols-2 gap-2">
            <button onClick={onPay} className="rounded-xl bg-brand py-3 font-semibold text-black hover:bg-brand-dark">{payButton}</button>
            <button disabled={pending || tab.balance > 0 || tab.items.length === 0} onClick={() => close(prefs.onClose)}
              className="rounded-xl bg-stone-900 py-3 font-semibold text-page hover:bg-stone-800 disabled:bg-stone-200 disabled:text-stone-400">{tr("Cerrar cuenta{0}", prefs.onClose ? " 🖨️" : "")}</button>
          </div>}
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
                if (reason) voidBill(reason);
              }}>{tr("Anular cuenta")}</button>}
            </div>
          </details>}
        </div>
      )}
    </aside>
  );
}

export const BrandTag = ({ name }: { name: string }) =>
  <span className="inline-block rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-violet-800">{name}</span>;

/** Phone, address and notes of a delivery order. */
export function DeliveryInfo({ tab }: { tab: TabDetail }) {
  const tr = useT();
  if (!(tab.service === "delivery" || tab.channel) || !(tab.customer_phone || tab.delivery_address || tab.notes)) return null;
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-1 rounded-xl border border-stone-200 bg-card px-4 py-2.5 text-sm text-stone-700">
      {tab.customer_phone && <span>📞 {tab.customer_phone}</span>}
      {tab.delivery_address && <span>📍 {tab.delivery_address}</span>}
      {tab.notes && <span>📝 {notesText(tr, tab.notes)}</span>}
    </div>
  );
}

export function SisterWarning({ tab, sisterName }: { tab: TabDetail; sisterName: string }) {
  const tr = useT();
  if (!tab.sister_error) return null;
  return (
    <p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
      <b>{tr("La cocina de {0} todavía no tiene los últimos cambios de esta cuenta", sisterName)}</b>{" "}{tr("({0}). Se reintenta solo; mientras tanto, avísales.", tab.sister_error)}
    </p>
  );
}

export function BoletaFail({ error, pending, onClose }: { error: string; pending: boolean; onClose: TabActions["close"] }) {
  const tr = useT();
  return (
    <div className="mt-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
      <p><b>{tr("No se emitió la boleta:")}</b> {error}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button disabled={pending} onClick={() => onClose(false, true)} className="rounded-lg bg-brand px-3 py-2 font-semibold text-black">{tr("Reintentar boleta")}</button>
        <button disabled={pending} onClick={() => onClose(false, false)} className="rounded-lg border border-red-300 bg-card px-3 py-2 font-semibold text-red-700">{tr("Cerrar sin boleta")}</button>
      </div>
    </div>
  );
}
