import { Suspense } from "react";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { ensureColumnsOnce } from "@/lib/migrate";
import { deliveryBoard } from "@/lib/pos";
import { getUberConfig } from "@/lib/uber";
import { getRappiConfig } from "@/lib/rappi";
import { syncWaitingPayments, getGetnetConfig, getnetReady } from "@/lib/getnet";
import { NotConnected } from "@/components/NotConnected";
import { DeliveryBoard } from "./DeliveryBoard";

export default function DeliveryPage() {
  return (
    <Suspense fallback={<p className="text-stone-500">Cargando pedidos…</p>}>
      <Delivery />
    </Suspense>
  );
}

async function Delivery() {
  await connection();
  const db = getDb();
  if (!db) return <NotConnected />;
  let orders, uber, getnet, rappi;
  try {
    await ensureColumnsOnce(db);
    await syncWaitingPayments().catch(() => null); // web orders whose Getnet payment was not confirmed yet
    [orders, uber, getnet, rappi] = await Promise.all([deliveryBoard(), getUberConfig(), getGetnetConfig(), getRappiConfig()]);
  } catch (e) {
    return <NotConnected message={(e as Error).message} />;
  }
  return <DeliveryBoard orders={JSON.parse(JSON.stringify(orders))} uberConnected={!!(uber.clientId && uber.clientSecret)} rappiConnected={!!(rappi.clientId && rappi.clientSecret)} webReady={getnetReady(getnet)} />;
}
