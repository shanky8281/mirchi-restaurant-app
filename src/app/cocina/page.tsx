import { Suspense } from "react";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { kitchenQueue } from "@/lib/pos";
import { AutoRefresh } from "@/components/AutoRefresh";
import { NotConnected } from "@/components/NotConnected";
import { KitchenBoard } from "./KitchenBoard";
import { guardPage } from "@/lib/auth";

export default function CocinaPage() {
  return (
    <Suspense fallback={<p>Cargando cocina…</p>}>
      <Kitchen />
    </Suspense>
  );
}

async function Kitchen() {
  await connection();
  const staff = await guardPage("cocina", "entregar");
  if (!getDb()) return <NotConnected />;
  const tickets = await kitchenQueue();
  return (
    <div className="space-y-4">
      <AutoRefresh seconds={5} />
      <div className="flex items-center justify-between"><h1 className="text-2xl font-bold text-stone-900">Cocina</h1><span className="rounded-full bg-stone-900 px-3 py-1 text-sm font-medium text-white">{tickets.length} pedidos</span></div>
      <KitchenBoard tickets={JSON.parse(JSON.stringify(tickets))} cook={staff.perms.includes("cocina")} serve={staff.perms.includes("entregar")} />
    </div>
  );
}
