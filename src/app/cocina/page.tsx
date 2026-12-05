import { Suspense } from "react";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { kitchenQueue } from "@/lib/pos";
import { AutoRefresh } from "@/components/AutoRefresh";
import { NotConnected } from "@/components/NotConnected";
import { KitchenBoard } from "./KitchenBoard";

export default function CocinaPage() {
  return (
    <Suspense fallback={<p>Cargando cocina…</p>}>
      <Kitchen />
    </Suspense>
  );
}

async function Kitchen() {
  await connection();
  if (!getDb()) return <NotConnected />;
  const tickets = await kitchenQueue();
  return (
    <div className="space-y-4">
      <AutoRefresh seconds={5} />
      <h1 className="text-2xl font-bold">Cocina <span className="text-base font-normal text-stone-500">({tickets.length} pedidos)</span></h1>
      <KitchenBoard tickets={JSON.parse(JSON.stringify(tickets))} />
    </div>
  );
}
