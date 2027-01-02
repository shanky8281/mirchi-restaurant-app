import { getT } from "@/lib/lang";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getDb, clp } from "@/lib/db";
import { floorPlan, openVirtualTabs, readyToServe, type FloorTable } from "@/lib/pos";
import { openTableTab, openVirtualTab } from "../pos-actions";
import { ReadyToServe } from "./ReadyToServe";
import { AutoRefresh } from "@/components/AutoRefresh";
import { NotConnected } from "@/components/NotConnected";
import { nextByTable } from "@/lib/reservas";
import { toHHMM } from "@/lib/schedule";
import { ago } from "@/lib/time";
import { guardPage } from "@/lib/auth";
import { getFloorDesign, NO_SECTOR } from "@/lib/floor";
import { fillRoom } from "@/lib/floor-rules";
import { canAny, seesPrices } from "@/lib/roles";
import { FloorLive, FloorView } from "./FloorLive";

export default async function MesasPage() {
  const tr = await getT();
  return (
    <Suspense fallback={<p>{tr("Cargando mesas…")}</p>}>
      <Floor />
    </Suspense>
  );
}

async function Floor() {
  const tr = await getT();
  await connection();
  const staff = await guardPage("mesas", "cobrar", "entregar");
  if (!getDb()) return <NotConnected />;
  let tables: FloorTable[], virtuals: Awaited<ReturnType<typeof openVirtualTabs>>, ready: Awaited<ReturnType<typeof readyToServe>>;
  try {
    [tables, virtuals, ready] = await Promise.all([floorPlan(), openVirtualTabs(), readyToServe()]);
  } catch (e) {
    return <NotConnected message={(e as Error).message} />;
  }
  const [reserved, design] = await Promise.all([nextByTable(), getFloorDesign()]);
  const sectors = new Map<string, FloorTable[]>();
  for (const t of tables) {
    const k = t.sector ?? tr("Salón");
    if (!sectors.has(k)) sectors.set(k, []);
    sectors.get(k)!.push(t);
  }
  const prices = seesPrices(staff);
  const count = (t: FloorTable) => Number(t.items) === 1 ? tr("1 producto") : tr("{0} productos", Number(t.items ?? 0));
  const readyCount = new Map(ready.map((r) => [r.tab_id, r.items.length]));
  const busy = tables.filter((t) => t.tab_id).length;

  const list = (
    <div className="space-y-6">
      {[...sectors.entries()].map(([sector, list]) => (
        <section key={sector}>
          <h2 className="mb-3 eyebrow text-brand">{sector}</h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
            {list.map((t) => (
              <form key={t.id} action={openTableTab.bind(null, t.id)}>
                <button className={`flex aspect-square w-full flex-col justify-between rounded-2xl border p-3 text-left transition hover:-translate-y-1 ${
                  t.tab_id ? "mesa-busy border-brand bg-brand text-black" : "mesa-free text-stone-900"}`}>
                  <div className="flex items-start justify-between">
                    <span className="figures text-4xl leading-none">{t.name}</span>
                    {t.tab_id ? (
                      <span className="flex flex-col items-end gap-1">
                        {readyCount.has(t.tab_id) && <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">{readyCount.get(t.tab_id) === 1 ? tr("1 listo") : tr("{0} listos", readyCount.get(t.tab_id))}</span>}
                        {Number(t.pending_kitchen) > 0 && <span className="rounded-full on-dark bg-black px-2 py-0.5 text-[10px] font-bold text-brand">{tr("{0} sin enviar", t.pending_kitchen)}</span>}
                      </span>
                    ) : <span className="mt-1 h-2.5 w-2.5 rounded-full bg-emerald-500" />}
                  </div>
                  {reserved[t.id] && <span className={`truncate text-xs font-bold ${t.tab_id ? "text-black" : "text-brand"}`}>{toHHMM(reserved[t.id].minute)} {reserved[t.id].name}, {reserved[t.id].party}</span>}
                  {t.tab_id ? (
                    <div>
                      <div className={prices ? "text-lg font-bold" : "text-sm font-bold"}>{prices ? clp(Number(t.total ?? 0)) : count(t)}</div>
                      <div className="text-xs text-black/60">⏱ {tr(ago(t.opened_at))} · 👤 {t.guests}</div>
                    </div>
                  ) : (
                    <div className="text-xs text-stone-600">{tr("Libre · {0} personas", t.max_capacity)}</div>
                  )}
                </button>
              </form>
            ))}
          </div>
        </section>
      ))}
    </div>
  );

  return (
    <div className="space-y-6">
      <AutoRefresh seconds={10} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-stone-900">{tr("Mesas")}</h1>
        <div className="flex gap-2 text-sm">
          <span className="rounded-full bg-brand/15 px-3 py-1 font-medium text-brand">{tr("{0} ocupadas", busy)}</span>
          <span className="rounded-full bg-emerald-100 px-3 py-1 font-medium text-emerald-800">{tr("{0} libres", tables.length - busy)}</span>
          {canAny(staff.perms, ["menu", "ajustes"]) && <Link href="/mesas/plano" prefetch={false} className="rounded-full border border-stone-300 px-3 py-1 font-semibold text-stone-900 hover:border-brand">{design ? tr("Editar plano") : tr("Diseñar plano")}</Link>}
        </div>
      </div>
      {/* Order chosen by Shanky, 2026-12-30: Para llevar, the mesas (Lista / Plano), Listo para servir */}
      <section className="rounded-2xl border border-stone-200 bg-card p-4 shadow-sm">
        <h2 className="font-semibold text-stone-900">{tr("Para llevar y mesón")}</h2>
        {/* Phones: two in a row, so the mesas stay close to the top */}
        <ul className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          {virtuals.map((v) => (
            <li key={v.id}>
              <Link prefetch={false} href={`/cuenta/${v.id}`} className="block h-full rounded-xl border border-brand/50 bg-brand/10 px-3 py-2 text-sm text-brand hover:bg-brand/20">
                <span className="font-semibold max-sm:block max-sm:truncate">{v.customer_name ?? `#${v.code}`}</span><span className="max-sm:hidden"> · </span>{v.service === "paraLlevar" ? tr("Llevar") : tr("Mesón")} · {tr(ago(v.opened_at))}
                {readyCount.has(v.id) && <span className="inline-block whitespace-nowrap rounded-full bg-emerald-600 sm:ml-2 px-2 py-0.5 text-[10px] font-bold text-white">{readyCount.get(v.id) === 1 ? tr("1 listo") : tr("{0} listos", readyCount.get(v.id))}</span>}
              </Link>
            </li>
          ))}
          {virtuals.length === 0 && <li className="col-span-2 text-sm text-stone-500">{tr("No hay cuentas abiertas sin mesa.")}</li>}
        </ul>
        <form action={openVirtualTab} className="mt-4 flex flex-wrap gap-2">
          <input name="name" placeholder={tr("Nombre del cliente (opcional)")} className="min-w-40 flex-1 max-sm:basis-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm" />
          <select name="service" className="rounded-xl border border-stone-300 px-3 py-2.5 text-sm">
            <option value="paraLlevar">{tr("Para llevar")}</option>
            <option value="paraServir">{tr("Mesón")}</option>
          </select>
          <button className="rounded-xl bg-stone-900 px-5 py-2.5 text-sm font-semibold text-page hover:bg-stone-800 max-sm:flex-1">{tr("+ Nueva cuenta")}</button>
        </form>
      </section>

      {tables.length === 0 && <p className="text-sm text-stone-500">{tr("No hay mesas. Impórtalas desde Justo en")}{" "}<a className="underline" href="/setup">{tr("/setup")}</a>.</p>}
      {design && tables.length > 0 ? <FloorView list={list} plan={
        <div className="space-y-6">
          {[...sectors.entries()].map(([sector, own]) => (
            <section key={sector}>
              <h2 className="mb-3 eyebrow text-brand">{sector}</h2>
              <FloorLive name={sector} style={design.style} room={fillRoom(design.rooms[own[0].sector_id ?? NO_SECTOR], own.map((t) => ({ id: t.id, seats: t.max_capacity })))}
                tables={own.map((t) => ({ id: t.id, name: t.name, seats: t.max_capacity, busy: !!t.tab_id, ready: t.tab_id ? readyCount.get(t.tab_id) ?? 0 : 0, unsent: Number(t.pending_kitchen ?? 0),
                  lines: [...(t.tab_id ? [`${prices ? clp(Number(t.total ?? 0)) : tr("{0} prod.", Number(t.items ?? 0))} · ${tr(ago(t.opened_at))}`] : []), ...(reserved[t.id] ? [`${toHHMM(reserved[t.id].minute)} ${reserved[t.id].name}, ${reserved[t.id].party}`] : [])] }))} />
            </section>
          ))}
        </div>
      } /> : list}

      <ReadyToServe tabs={ready} canServe={staff.perms.includes("entregar")} />
    </div>
  );
}
