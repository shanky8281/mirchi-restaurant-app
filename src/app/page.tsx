import { Suspense } from "react";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { BRAND } from "@/lib/brand";
import { dashboardCuentas } from "@/lib/cuentas";
import { getBillSettings } from "@/lib/bill-settings";
import { chileDayStart, chileYmd } from "@/lib/time";
import { AutoRefresh } from "@/components/AutoRefresh";
import { NotConnected } from "@/components/NotConnected";
import { Dashboard } from "./Dashboard";
import { guardPage } from "@/lib/auth";

/** Staff home: every cuenta (mesas, para llevar, delivery) with its status on one page. */
export default function Home() {
  return (
    <Suspense fallback={<p className="text-stone-500">Cargando…</p>}>
      <Board />
    </Suspense>
  );
}

async function Board() {
  await connection();
  const staff = await guardPage("mesas", "delivery", "cobrar");
  if (!getDb()) return <NotConnected />;
  let data: [Awaited<ReturnType<typeof dashboardCuentas>>, Awaited<ReturnType<typeof getBillSettings>>];
  try {
    data = await Promise.all([dashboardCuentas(chileDayStart(chileYmd())), getBillSettings()]);
  } catch (e) {
    return <NotConnected message={(e as Error).message} />;
  }
  const [rows, cfg] = data;
  return (
      <>
        <AutoRefresh seconds={10} />
        <Dashboard rows={rows.map((r) => ({ ...r, opened_at: new Date(r.opened_at).toISOString(), closed_at: r.closed_at ? new Date(r.closed_at).toISOString() : null }))}
          brand={BRAND.name} logo={BRAND.logoPrint} reviewUrl={cfg.reviewUrl} footer={cfg.footer} address={cfg.address} perms={staff.perms} />
      </>
  );
}
