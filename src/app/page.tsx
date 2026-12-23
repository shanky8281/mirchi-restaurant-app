import { getT } from "@/lib/lang";
import { Suspense } from "react";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { BRAND, SISTER } from "@/lib/brand";
import { dashboardCuentas } from "@/lib/cuentas";
import { getBillSettings } from "@/lib/bill-settings";
import { chileDayStart, chileYmd } from "@/lib/time";
import { soldAtSister, syncSisterSoon } from "@/lib/sister";
import { AutoRefresh } from "@/components/AutoRefresh";
import { NotConnected } from "@/components/NotConnected";
import { Dashboard } from "./Dashboard";
import { guardPage } from "@/lib/auth";

/** Staff home: every cuenta (mesas, para llevar, delivery) with its status on one page. */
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
  let data: [Awaited<ReturnType<typeof dashboardCuentas>>, Awaited<ReturnType<typeof getBillSettings>>, Awaited<ReturnType<typeof soldAtSister>>];
  syncSisterSoon();
  const today = chileDayStart(chileYmd());
  try {
    data = await Promise.all([dashboardCuentas(today), getBillSettings(), soldAtSister(today)]);
  } catch (e) {
    return <NotConnected message={(e as Error).message} />;
  }
  const [rows, cfg, atSister] = data;
  return (
      <>
        <AutoRefresh seconds={10} />
        <Dashboard rows={rows.map((r) => ({ ...r, opened_at: new Date(r.opened_at).toISOString(), closed_at: r.closed_at ? new Date(r.closed_at).toISOString() : null }))}
          sister={{ name: SISTER.name, sales: atSister.tabs.reduce((s, t) => s + t.total, 0), count: atSister.tabs.length }}
          brand={BRAND.name} logo={BRAND.logoPrint} reviewUrl={cfg.reviewUrl} footer={cfg.footer} address={cfg.address} perms={staff.perms} />
      </>
  );
}
