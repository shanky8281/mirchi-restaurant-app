"use client";

import { useT } from "@/components/Lang";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { clp } from "@/lib/money";
import { pts } from "@/lib/club-rules";
import type { MyOrder } from "@/lib/my-orders";
import { AccountBox } from "./AccountBox";
import { CancelOrder } from "./CancelOrder";
import { listMyOrders } from "./club-actions";
import { myOrderTokens, saveCart, savedCart } from "./browser-store";

const TONE = { wait: "bg-amber-100 text-amber-900", go: "bg-emerald-100 text-emerald-800", done: "bg-stone-200 text-stone-700", bad: "bg-red-100 text-red-800" };
const when = (loc: string, iso: string) => new Date(iso).toLocaleString(loc, { timeZone: "America/Santiago", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** "Pedidos" (orders on their way) and "Compras" (past ones, which can be ordered again). */
export function OrdersList({ view }: { view: "active" | "past" }) {
  const tr = useT();
  const router = useRouter();
  const [orders, setOrders] = useState<MyOrder[] | null>(null);
  const load = useCallback(() => listMyOrders(myOrderTokens()).then(setOrders).catch(() => setOrders((x) => x ?? [])), []);
  useEffect(() => {
    void load();
    const t = view === "active" ? setInterval(load, 15_000) : undefined;
    return () => clearInterval(t);
  }, [view, load]);

  const again = (o: MyOrder) => {
    const lines = o.lines.filter((l) => l.productId).map((l, n) => ({ productId: l.productId!, quantity: l.quantity, comment: l.comment ?? undefined, modifiers: l.modifiers, key: `${o.id}-${n}-${Date.now()}` }));
    saveCart([...savedCart(), ...lines]);
    router.push("/pedir?carro=1");
  };

  if (!orders) return <p className="py-10 text-center text-stone-500">{tr("Cargando…")}</p>;
  const shown = orders.filter((o) => o.active === (view === "active"));
  const google = view === "past" && <AccountBox text={tr("Entra con Google para ver las compras que hiciste en otros equipos.")} onChange={load} />;
  if (!shown.length) return (
    <>{google}<div className="border border-stone-200 bg-card px-6 py-10 text-center">
      <p className="font-semibold text-stone-900">{view === "active" ? tr("No tienes pedidos en curso.") : tr("Todavía no hay compras aquí.")}</p>
      <p className="mx-auto mt-2 max-w-sm text-sm text-stone-500">{view === "active"
        ? tr("Cuando hagas un pedido, aquí verás cómo va.")
        : <>{tr("Verás los pedidos que hagas desde este teléfono o computador. Si eres socio,")}{" "}<Link href="/pedir/club" className="font-semibold text-brand underline">{tr("entra al club")}</Link>{" "}{tr("para ver los demás.")}</>}</p>
      <Link href="/pedir" className="btn btn-main mt-6">{tr("Ver el menú")}</Link>
    </div></>
  );
  return (
    <>{google}<ul className="space-y-3">
      {shown.map((o) => (
        <li key={o.id} className="border border-stone-200 bg-card p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="figures text-lg text-stone-900">{o.code}</p>
              <p className="text-sm text-stone-500">{when(tr.locale, o.at)}</p>
            </div>
            <span className={`shrink-0 px-2.5 py-1 text-xs font-bold ${TONE[o.tone]}`}>{tr(o.label)}</span>
          </div>
          <p className="mt-3 text-sm text-stone-700">{o.lines.map((l) => `${l.quantity}× ${l.name}`).join(", ")}</p>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="font-bold text-stone-900">{clp(o.total)}{!!o.picas && <span className="ml-2 text-sm font-semibold text-brand">+{pts(o.picas)}</span>}</p>
            <div className="flex gap-2">
              {o.token && <Link href={`/pedir/estado/${o.token}`} className={o.active ? "btn btn-main px-5" : "btn border-stone-300 px-4 text-stone-800 hover:border-brand hover:text-brand"}>{o.active ? tr("Seguir pedido") : tr("Ver detalle")}</Link>}
              {!o.active && o.lines.some((l) => l.productId) && <button onClick={() => again(o)} className="btn btn-main px-4">{tr("Pedir de nuevo")}</button>}
            </div>
          </div>
          {o.unpaid && o.token && <CancelOrder token={o.token} onDone={load} className="mt-3 text-right" />}
        </li>
      ))}
    </ul></>
  );
}
