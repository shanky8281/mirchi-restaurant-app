import { getT } from "@/lib/lang";
import { Suspense } from "react";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { SISTER } from "@/lib/brand";
import { dashboardCuentas } from "@/lib/cuentas";
import { chileDayStart, chileYmd } from "@/lib/time";
import { soldAtSister, syncSisterSoon } from "@/lib/sister";
import { AutoRefresh } from "@/components/AutoRefresh";
import { PricesProvider } from "@/components/Prices";
import { NotConnected } from "@/components/NotConnected";
import { Dashboard } from "./Dashboard";
import { guardPage } from "@/lib/auth";
import { floorPlan, toDeliver } from "@/lib/pos";
import { sortDishes } from "@/lib/dish-order";
import { WaiterHome } from "./WaiterHome";
import { canAny, homeIsDelivering, seesPrices } from "@/lib/roles";
import { nextByTable } from "@/lib/reservas";
import { toHHMM } from "@/lib/schedule";

/** Staff home. Waiters: what has to be delivered. The others: every cuenta (mesas, para llevar, delivery) with its status on one page. */
export default async function Home() {
  const tr = await getT();
  return (
    <Suspense fallback={<p className="text-stone-500">{tr("Cargando…")}</p>}>
      <Board />
    </Suspense>
  );
}

async function Board() {
  await connection();
  const staff = await guardPage("mesas", "delivery", "cobrar");
  if (!getDb()) return <NotConnected />;
  syncSisterSoon();
  if (homeIsDelivering(staff)) {
    let orders, floor;
    try {
      const [list, tables] = await Promise.all([toDeliver(staff.perms.includes("delivery")), floorPlan()]);
      floor = tables;
      orders = await Promise.all(list.map(async (t) => ({ ...t, items: await sortDishes(t.items) })));
    } catch (e) {
      return <NotConnected message={(e as Error).message} />;
    }
    return <><AutoRefresh seconds={5} /><WaiterHome orders={JSON.parse(JSON.stringify(orders))} tables={floor.flatMap((t) => t.tab_id ? [{ name: t.name, tab: t.tab_id, items: Number(t.items ?? 0), unsent: Number(t.pending_kitchen ?? 0) }] : [])} canOpen={canAny(staff.perms, ["mesas", "cobrar"])} /></>;
  }
  let data;
  const today = chileDayStart(chileYmd());
  try {
    data = await Promise.all([dashboardCuentas(today), soldAtSister(today),
      canAny(staff.perms, ["mesas", "cobrar"]) ? floorPlan() : [], canAny(staff.perms, ["mesas", "cobrar"]) ? nextByTable() : {} as Awaited<ReturnType<typeof nextByTable>>]);
  } catch (e) {
    return <NotConnected message={(e as Error).message} />;
  }
  const [rows, atSister, tables, reserved] = data;
  return (
      <PricesProvider show={seesPrices(staff)}>
        <AutoRefresh seconds={10} />
        <Dashboard rows={rows.map((r) => ({ ...r, opened_at: new Date(r.opened_at).toISOString(), closed_at: r.closed_at ? new Date(r.closed_at).toISOString() : null }))}
          sister={{ name: SISTER.name, sales: atSister.tabs.reduce((s, t) => s + t.total, 0), count: atSister.tabs.length }}
          tables={tables.map((t) => ({ id: t.id, name: t.name, seats: t.max_capacity, tab: t.tab_id, total: Number(t.total ?? 0), items: Number(t.items ?? 0), unsent: Number(t.pending_kitchen ?? 0) > 0, reserved: reserved[t.id] ? toHHMM(reserved[t.id].minute) : null }))}
          perms={staff.perms} />
      </PricesProvider>
  );
}
