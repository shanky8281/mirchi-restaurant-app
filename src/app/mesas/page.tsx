import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getDb, clp } from "@/lib/db";
import { floorPlan, openVirtualTabs, type FloorTable } from "@/lib/pos";
import { openTableTab, openVirtualTab } from "../pos-actions";
import { AutoRefresh } from "@/components/AutoRefresh";
import { NotConnected } from "@/components/NotConnected";
import { ago } from "@/lib/time";

export default function MesasPage() {
  return (
    <Suspense fallback={<p>Cargando mesas…</p>}>
      <Floor />
    </Suspense>
  );
}

async function Floor() {
  await connection();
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
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-bold">Mesas</h1>
        <p className="text-sm text-stone-600">{busy} ocupadas · {tables.length - busy} libres</p>
      </div>
      {tables.length === 0 && <p className="text-sm text-stone-600">No hay mesas. Impórtalas desde Justo en <a className="underline" href="/setup">/setup</a>.</p>}
      {[...sectors.entries()].map(([sector, list]) => (
        <section key={sector}>
          <h2 className="mb-2 font-semibold text-stone-700">{sector}</h2>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {list.map((t) => (
              <form key={t.id} action={openTableTab.bind(null, t.id)}>
                <button className={`h-28 w-full rounded-xl p-3 text-left shadow-sm transition hover:shadow-md ${t.tab_id ? "bg-orange-600 text-white" : "bg-white"}`}>
                  <div className="text-2xl font-bold">{t.name}</div>
                  {t.tab_id ? (
                    <div className="mt-1 text-xs leading-5">
                      <div>{clp(Number(t.total ?? 0))}</div>
                      <div>{ago(t.opened_at)} · {t.guests} pers.</div>
                      {Number(t.pending_kitchen) > 0 && <div className="font-semibold">⚠ {t.pending_kitchen} sin enviar</div>}
                    </div>
                  ) : (
                    <div className="mt-1 text-xs text-stone-500">Libre · {t.max_capacity} pers.</div>
                  )}
                </button>
              </form>
            ))}
          </div>
        </section>
      ))}

      <section className="rounded-xl bg-white p-4 shadow-sm">
        <h2 className="font-semibold">Cuentas sin mesa (mesón / para llevar)</h2>
        <ul className="mt-2 flex flex-wrap gap-2">
          {virtuals.map((v) => (
            <li key={v.id}>
              <Link href={`/cuenta/${v.id}`} className="block rounded-lg bg-orange-100 px-3 py-2 text-sm hover:bg-orange-200">
                {v.customer_name ?? v.code} · {v.service === "paraLlevar" ? "Llevar" : "Mesón"} · {ago(v.opened_at)}
              </Link>
            </li>
          ))}
          {virtuals.length === 0 && <li className="text-sm text-stone-500">Ninguna abierta.</li>}
        </ul>
        <form action={openVirtualTab} className="mt-3 flex flex-wrap gap-2">
          <input name="name" placeholder="Nombre del cliente (opcional)" className="flex-1 min-w-40 rounded border px-3 py-2 text-sm" />
          <select name="service" className="rounded border px-2 py-2 text-sm">
            <option value="paraServir">Mesón</option>
            <option value="paraLlevar">Para llevar</option>
          </select>
          <button className="rounded bg-orange-700 px-4 py-2 text-sm text-white">Nueva cuenta</button>
        </form>
      </section>
    </div>
  );
}
