"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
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
  const title = tab.tables.length ? `Mesa ${tab.tables.map((t) => t.name).join(", ")}` : (tab.customer_name ?? `Cuenta ${tab.code}`);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/mesas" className="text-sm text-orange-800 underline">← Mesas</Link>
        <h1 className="text-2xl font-bold">{title}</h1>
        <span className="text-xs text-stone-500">#{tab.code}</span>
        {!open && <span className="rounded bg-stone-200 px-2 py-0.5 text-xs">{tab.status === "closed" ? "Cerrada" : "Anulada"}</span>}
        {open && (
          <label className="ml-auto flex items-center gap-1 text-sm">
            Personas
            <input type="number" min={1} defaultValue={tab.guests} className="w-16 rounded border px-2 py-1"
              onBlur={(e) => Number(e.target.value) !== tab.guests && run(() => setGuests(tab.id, Number(e.target.value)))} />
          </label>
        )}
      </div>
      {error && <p className="rounded bg-red-50 p-3 text-sm text-red-800">{error}</p>}

      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        {/* ───── Products ───── */}
        {open && panel === "order" ? (
          <div className="space-y-3">
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar producto…"
              className="w-full rounded-lg border px-3 py-2" />
            {!search && (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {menu.categories.map((c) => (
                  <button key={c.id} onClick={() => setCategory(c.id)}
                    className={`whitespace-nowrap rounded-full px-3 py-1 text-sm ${category === c.id ? "bg-orange-700 text-white" : "bg-white"}`}>
                    {c.name}
                  </button>
                ))}
              </div>
            )}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {products.map((p) => (
                <button key={p.id} disabled={pending} onClick={() => onProduct(p)}
                  className="rounded-lg bg-white p-3 text-left shadow-sm hover:shadow-md disabled:opacity-60">
                  <div className="text-sm font-medium leading-tight">{p.name}</div>
                  <div className="mt-1 text-xs text-stone-600">{clp(p.price)}{p.groups.length > 0 && " · opciones"}</div>
                </button>
              ))}
              {products.length === 0 && <p className="col-span-full text-sm text-stone-500">Sin productos.</p>}
            </div>
          </div>
        ) : open ? (
          <PaymentPanel key={tab.balance} tab={tab} methods={methods} pending={pending} run={run} />
        ) : <div />}

        {/* ───── Bill ───── */}
        <aside className="space-y-3 rounded-xl bg-white p-4 shadow-sm h-fit">
          <ul className="divide-y">
            {tab.items.map((i) => (
              <li key={i.id} className="py-2 text-sm">
                <div className="flex items-start gap-2">
                  <div className="flex-1">
                    <span className="font-medium">{i.quantity}× {i.name}</span>
                    {i.modifiers.map((m, k) => <div key={k} className="text-xs text-stone-500">+ {m.quantity > 1 ? `${m.quantity}× ` : ""}{m.name}</div>)}
                    {i.comment && <div className="text-xs italic text-stone-500">“{i.comment}”</div>}
                    <div className="text-xs">{i.sent_to_kitchen_at ? <span className="text-green-700">{{ new: "En cocina", preparing: "Preparando", ready: "Listo para servir", served: "Servido" }[i.kitchen_status] ?? "En cocina"}</span> : <span className="text-amber-700">Sin enviar</span>}</div>
                  </div>
                  <div className="text-right">
                    <div>{clp(itemTotal(i))}</div>
                    {open && (
                      <div className="mt-1 flex justify-end gap-1">
                        {!i.sent_to_kitchen_at && <>
                          <button className="rounded bg-stone-100 px-2" onClick={() => run(() => setItemQuantity(i.id, i.quantity - 1))}>−</button>
                          <button className="rounded bg-stone-100 px-2" onClick={() => run(() => setItemQuantity(i.id, i.quantity + 1))}>+</button>
                        </>}
                        <button className="rounded bg-stone-100 px-2 text-red-700" title="Quitar"
                          onClick={() => {
                            if (!i.sent_to_kitchen_at) return run(() => removeItem(i.id));
                            const reason = prompt("Ya salió a cocina. Motivo de la anulación:");
                            if (reason) run(() => removeItem(i.id, reason));
                          }}>✕</button>
                      </div>
                    )}
                  </div>
                </div>
              </li>
            ))}
            {tab.items.length === 0 && <li className="py-4 text-center text-sm text-stone-500">Cuenta vacía</li>}
          </ul>

          <dl className="space-y-1 border-t pt-2 text-sm">
            <div className="flex justify-between"><dt>Subtotal</dt><dd>{clp(tab.subtotal)}</dd></div>
            {tab.discounts.map((d) => <div key={d.id} className="flex justify-between text-green-700"><dt>{d.name}</dt><dd>−{clp(d.amount)}</dd></div>)}
            {tab.payments.map((p) => (
              <div key={p.id} className="flex justify-between text-stone-600">
                <dt>Pago {p.method}{p.tip_amount > 0 && ` (+${clp(p.tip_amount)} propina)`}
                  {open && <button className="ml-2 text-xs text-red-700 underline" onClick={() => run(() => voidPayment(p.id))}>anular</button>}
                </dt>
                <dd>−{clp(p.amount)}</dd>
              </div>
            ))}
            <div className="flex justify-between text-lg font-bold"><dt>Por pagar</dt><dd>{clp(tab.balance)}</dd></div>
          </dl>

          {open && (
            <div className="grid gap-2">
              <button disabled={pending || unsent === 0} onClick={() => run(() => sendToKitchen(tab.id))}
                className="rounded-lg bg-green-700 py-3 font-semibold text-white disabled:opacity-40">
                Enviar a cocina {unsent > 0 && `(${unsent})`}
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button onClick={() => setPanel(panel === "order" ? "pay" : "order")} className="rounded-lg bg-orange-700 py-2 text-white">
                  {panel === "order" ? "Cobrar" : "Volver al pedido"}
                </button>
                <button disabled={pending || tab.balance > 0 || tab.items.length === 0} onClick={() => run(() => closeTab(tab.id))}
                  className="rounded-lg bg-stone-800 py-2 text-white disabled:opacity-40">Cerrar cuenta</button>
              </div>
              <details className="text-sm">
                <summary className="cursor-pointer text-stone-600">Más opciones</summary>
                <div className="mt-2 space-y-2">
                  {freeTables.length > 0 && (
                    <select defaultValue="" className="w-full rounded border px-2 py-2"
                      onChange={(e) => e.target.value && run(() => moveToTable(tab.id, e.target.value))}>
                      <option value="">Cambiar a mesa…</option>
                      {freeTables.map((t) => <option key={t.id} value={t.id}>Mesa {t.name}</option>)}
                    </select>
                  )}
                  <button className="w-full rounded border py-2" onClick={() => {
                    const amount = Number(prompt("Monto del descuento (CLP):"));
                    if (amount > 0) run(() => addDiscount(tab.id, "Descuento", amount));
                  }}>Aplicar descuento</button>
                  <button className="w-full rounded border border-red-300 py-2 text-red-700" onClick={() => {
                    const reason = prompt("Motivo para anular la cuenta:");
                    if (reason) run(() => voidTab(tab.id, reason));
                  }}>Anular cuenta</button>
                </div>
              </details>
            </div>
          )}
        </aside>
      </div>

      {picking && (
        <ModifierDialog product={picking} menu={menu} onClose={() => setPicking(null)}
          onAdd={(item) => { setPicking(null); run(() => addItem(tab.id, item)); }} />
      )}
    </div>
  );
}

function PaymentPanel({ tab, methods, pending, run }: {
  tab: TabDetail; methods: Props["methods"]; pending: boolean; run: (fn: () => Promise<unknown>) => void;
}) {
  const [amount, setAmount] = useState(tab.balance);
  const [tip, setTip] = useState(0);
  const [split, setSplit] = useState(2);
  const [received, setReceived] = useState(0);
  return (
    <div className="space-y-4 rounded-xl bg-white p-4 shadow-sm">
      <h2 className="text-lg font-semibold">Cobrar · saldo {clp(tab.balance)}</h2>
      <div className="grid grid-cols-2 gap-3 text-sm">
        <label>Monto<input type="number" value={amount} onChange={(e) => setAmount(Number(e.target.value))} className="mt-1 w-full rounded border px-2 py-2" /></label>
        <label>Propina<input type="number" value={tip} onChange={(e) => setTip(Number(e.target.value))} className="mt-1 w-full rounded border px-2 py-2" /></label>
      </div>
      <div className="flex flex-wrap gap-2 text-sm">
        <button className="rounded bg-stone-100 px-3 py-1" onClick={() => setTip(Math.round(tab.subtotal * 0.1))}>Propina 10%</button>
        <button className="rounded bg-stone-100 px-3 py-1" onClick={() => setTip(0)}>Sin propina</button>
        <span className="ml-auto flex items-center gap-1">Dividir en
          <input type="number" min={2} value={split} onChange={(e) => setSplit(Math.max(2, Number(e.target.value)))} className="w-14 rounded border px-1 py-1" />
          <button className="rounded bg-stone-100 px-3 py-1" onClick={() => setAmount(Math.ceil(tab.balance / split))}>= {clp(Math.ceil(tab.balance / split))} c/u</button>
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {methods.map((m) => (
          <button key={m.id} disabled={pending || amount <= 0} onClick={() => run(() => addPayment(tab.id, m.id, amount, tip))}
            className="rounded-lg bg-orange-700 py-3 text-sm font-semibold text-white disabled:opacity-40">{m.name}</button>
        ))}
        {methods.length === 0 && <p className="col-span-full text-sm text-stone-500">No hay medios de pago. Impórtalos desde Justo en /setup.</p>}
      </div>
      <div className="border-t pt-3 text-sm">
        <label className="flex items-center gap-2">Efectivo recibido
          <input type="number" value={received || ""} onChange={(e) => setReceived(Number(e.target.value))} className="w-32 rounded border px-2 py-1" />
        </label>
        {received > 0 && <p className="mt-1 font-semibold">Vuelto: {clp(Math.max(0, received - amount - tip))}</p>}
      </div>
    </div>
  );
}

function ModifierDialog({ product, menu, onClose, onAdd }: {
  product: PosProduct; menu: PosMenu; onClose: () => void; onAdd: (item: NewItem) => void;
}) {
  const groups = product.groups.map((g) => menu.groups[g]).filter(Boolean);
  const [sel, setSel] = useState<Record<string, number>>({});
  const [qty, setQty] = useState(1);
  const [comment, setComment] = useState("");
  const countIn = (gid: string) => menu.groups[gid].options.reduce((s, o) => s + (sel[o.id] ?? 0), 0);

  const toggle = (gid: string, oid: string, delta: number) => {
    const g = menu.groups[gid];
    const opt = g.options.find((o) => o.id === oid)!;
    setSel((s) => {
      const cur = s[oid] ?? 0;
      let next = Math.max(0, Math.min(opt.max_qty || 99, cur + delta));
      if (g.max_select === 1 && delta > 0) { // radio behaviour
        const cleared = { ...s };
        g.options.forEach((o) => delete cleared[o.id]);
        return { ...cleared, [oid]: 1 };
      }
      if (delta > 0 && g.max_select && countIn(gid) >= g.max_select) next = cur;
      return { ...s, [oid]: next };
    });
  };

  const invalid = groups.find((g) => countIn(g.id) < g.min_select);
  const extra = groups.reduce((s, g) => s + g.options.reduce((t, o) => t + (sel[o.id] ?? 0) * o.price, 0), 0);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-bold">{product.name}</h2>
        {groups.map((g) => (
          <fieldset key={g.id} className="mt-4">
            <legend className="text-sm font-semibold">
              {g.name} <span className="font-normal text-stone-500">
                {g.min_select > 0 ? `(elige ${g.min_select}${g.max_select && g.max_select !== g.min_select ? `–${g.max_select}` : ""})` : g.max_select ? `(hasta ${g.max_select})` : "(opcional)"}
              </span>
            </legend>
            <div className="mt-2 grid gap-1">
              {g.options.map((o) => {
                const n = sel[o.id] ?? 0;
                return (
                  <div key={o.id} className={`flex items-center justify-between rounded border px-3 py-2 text-sm ${n ? "border-orange-600 bg-orange-50" : ""}`}>
                    <button className="flex-1 text-left" onClick={() => toggle(g.id, o.id, n && g.max_select === 1 ? 0 : 1)}>
                      {o.name}{o.price > 0 && <span className="text-stone-500"> +{clp(o.price)}</span>}
                    </button>
                    {n > 0 && g.max_select !== 1 && (
                      <span className="flex items-center gap-2">
                        <button className="rounded bg-stone-100 px-2" onClick={() => toggle(g.id, o.id, -1)}>−</button>{n}
                        <button className="rounded bg-stone-100 px-2" onClick={() => toggle(g.id, o.id, 1)}>+</button>
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </fieldset>
        ))}
        <input value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Nota para cocina (ej: sin cebolla)"
          className="mt-4 w-full rounded border px-3 py-2 text-sm" />
        <div className="mt-4 flex items-center gap-3">
          <button className="rounded bg-stone-100 px-3 py-2" onClick={() => setQty(Math.max(1, qty - 1))}>−</button>
          <span>{qty}</span>
          <button className="rounded bg-stone-100 px-3 py-2" onClick={() => setQty(qty + 1)}>+</button>
          <button disabled={!!invalid} onClick={() => onAdd({
              productId: product.id, quantity: qty, comment,
              modifiers: Object.entries(sel).filter(([, n]) => n > 0).map(([optionId, quantity]) => ({ optionId, quantity })),
            })}
            className="ml-auto rounded-lg bg-orange-700 px-5 py-3 font-semibold text-white disabled:opacity-40">
            Agregar {clp((product.price + extra) * qty)}
          </button>
        </div>
        {invalid && <p className="mt-2 text-xs text-amber-700">Falta elegir en “{invalid.name}”.</p>}
      </div>
    </div>
  );
}
