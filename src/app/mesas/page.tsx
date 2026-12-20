import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getDb, clp } from "@/lib/db";
import { floorPlan, openVirtualTabs, type FloorTable } from "@/lib/pos";
import { openTableTab, openVirtualTab } from "../pos-actions";
import { AutoRefresh } from "@/components/AutoRefresh";
import { NotConnected } from "@/components/NotConnected";
import { ago } from "@/lib/time";
import { guardPage } from "@/lib/auth";

export default function MesasPage() {
  return (
    <Suspense fallback={<p>Cargando mesas…</p>}>
      <Floor />
    </Suspense>
  );
}

async function Floor() {
  await connection();
  await guardPage("mesas", "cobrar");
  if (!getDb()) return <NotConnected />;
  let tables: FloorTable[], virtuals: Awaited<ReturnType<typeof openVirtualTabs>>;
  try {
    [tables, virtuals] = await Promise.all([floorPlan(), openVirtualTabs()]);
  } catch (e) {
    return <NotConnected message={(e as Error).message} />;
  }
  const sectors = new Map<string, FloorTable[]>();
  for (const t of tables) {
    const k = t.sector ?? "Salón";
    if (!sectors.has(k)) sectors.set(k, []);
    sectors.get(k)!.push(t);
  }
  const busy = tables.filter((t) => t.tab_id).length;

  return (
    <div className="space-y-6">
      <AutoRefresh seconds={10} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-stone-900">Mesas</h1>
        <div className="flex gap-2 text-sm">
          <span className="rounded-full bg-red-100 px-3 py-1 font-medium text-red-800">{busy} ocupadas</span>
          <span className="rounded-full bg-emerald-100 px-3 py-1 font-medium text-emerald-800">{tables.length - busy} libres</span>
        </div>
      </div>
      {tables.length === 0 && <p className="text-sm text-stone-500">No hay mesas. Impórtalas desde Justo en <a className="underline" href="/setup">/setup</a>.</p>}
      {[...sectors.entries()].map(([sector, list]) => (
        <section key={sector}>
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-stone-500">{sector}</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
            {list.map((t) => (
              <form key={t.id} action={openTableTab.bind(null, t.id)}>
                <button className={`flex aspect-square w-full flex-col justify-between rounded-2xl border p-3 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${
                  t.tab_id ? "border-red-600 bg-gradient-to-br from-red-500 to-red-700 text-white" : "border-stone-200 bg-white text-stone-900"}`}>
                  <div className="flex items-start justify-between">
                    <span className="text-3xl font-extrabold leading-none">{t.name}</span>
                    {t.tab_id
                      ? Number(t.pending_kitchen) > 0 && <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-red-700">{t.pending_kitchen} sin enviar</span>
                      : <span className="mt-1 h-2.5 w-2.5 rounded-full bg-emerald-500" />}
                  </div>
                  {t.tab_id ? (
                    <div>
                      <div className="text-lg font-bold">{clp(Number(t.total ?? 0))}</div>
                      <div className="text-xs text-red-100">⏱ {ago(t.opened_at)} · 👤 {t.guests}</div>
                    </div>
                  ) : (
                    <div className="text-xs text-stone-500">Libre · {t.max_capacity} personas</div>
                  )}
                </button>
              </form>
            ))}
          </div>
        </section>
      ))}

      <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
        <h2 className="font-semibold text-stone-900">Mesón y para llevar</h2>
        <ul className="mt-3 flex flex-wrap gap-2">
          {virtuals.map((v) => (
            <li key={v.id}>
              <Link href={`/cuenta/${v.id}`} className="block rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900 hover:bg-red-100">
                <span className="font-semibold">{v.customer_name ?? `#${v.code}`}</span> · {v.service === "paraLlevar" ? "Llevar" : "Mesón"} · {ago(v.opened_at)}
              </Link>
            </li>
          ))}
          {virtuals.length === 0 && <li className="text-sm text-stone-500">No hay cuentas abiertas sin mesa.</li>}
        </ul>
        <form action={openVirtualTab} className="mt-4 flex flex-wrap gap-2">
          <input name="name" placeholder="Nombre del cliente (opcional)" className="min-w-40 flex-1 rounded-xl border border-stone-300 px-3 py-2.5 text-sm" />
          <select name="service" className="rounded-xl border border-stone-300 px-3 py-2.5 text-sm">
            <option value="paraServir">Mesón</option>
            <option value="paraLlevar">Para llevar</option>
          </select>
          <button className="rounded-xl bg-stone-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-stone-800">+ Nueva cuenta</button>
        </form>
      </section>
    </div>
  );
}
