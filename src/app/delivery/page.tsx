import { getT } from "@/lib/lang";
import { Suspense } from "react";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { ensureColumnsOnce } from "@/lib/migrate";
import { deliveryBoard } from "@/lib/pos";
import { getUberConfig } from "@/lib/uber";
import { getRappiConfig } from "@/lib/rappi";
import { syncWaitingPayments } from "@/lib/payments";
import { justoStatus, syncJustoSoon } from "@/lib/justo";
import { getWebStoreConfig } from "@/lib/webstore";
import { syncCouriers, getDirectConfig, directActive } from "@/lib/uber-direct";
import { NotConnected } from "@/components/NotConnected";
import { DeliveryBoard } from "./DeliveryBoard";
import { guardPage } from "@/lib/auth";
import { seesPrices } from "@/lib/roles";
import { PricesProvider } from "@/components/Prices";

export default async function DeliveryPage() {
  const tr = await getT();
  return (
    <Suspense fallback={<p className="text-stone-500">{tr("Cargando pedidos…")}</p>}>
      <Delivery />
    </Suspense>
  );
}

async function Delivery() {
  await connection();
  const staff = await guardPage("delivery");
  const db = getDb();
  if (!db) return <NotConnected />;
  let orders, uber, web, rappi, direct, justo;
  try {
    await ensureColumnsOnce(db);
    await syncWaitingPayments().catch(() => null); // web orders whose online payment was not confirmed yet
    await syncCouriers().catch(() => null); // Uber Direct couriers, in case a webhook did not arrive
    syncJustoSoon();
    [orders, uber, web, rappi, direct, justo] = await Promise.all([deliveryBoard(), getUberConfig(), getWebStoreConfig(), getRappiConfig(), getDirectConfig(), justoStatus()]);
  } catch (e) {
    return <NotConnected message={(e as Error).message} />;
  }
  return <PricesProvider show={seesPrices(staff)}><DeliveryBoard orders={JSON.parse(JSON.stringify(orders))} uberConnected={!!(uber.clientId && uber.clientSecret)} rappiConnected={!!(rappi.clientId && rappi.clientSecret)} webReady={web.online} directReady={directActive(direct)} justo={justo} /></PricesProvider>;
}
