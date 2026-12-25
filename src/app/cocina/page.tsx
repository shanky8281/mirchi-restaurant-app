import { getT } from "@/lib/lang";
import { Suspense } from "react";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { AutoRefresh } from "@/components/AutoRefresh";
import { NotConnected } from "@/components/NotConnected";
import { KitchenBoard } from "./KitchenBoard";
import { TvLink } from "./tv/TvScreen";
import { kitchenTickets } from "./tickets";
import { guardPage } from "@/lib/auth";

export default async function CocinaPage() {
  const tr = await getT();
  return (
    <Suspense fallback={<p>{tr("Cargando cocina…")}</p>}>
      <Kitchen />
    </Suspense>
  );
}

async function Kitchen() {
  const tr = await getT();
  await connection();
  await guardPage("cocina");
  if (!getDb()) return <NotConnected />;
  const tickets = await kitchenTickets();
  return (
    <div className="space-y-4">
      <AutoRefresh seconds={5} />
      <div className="flex items-center justify-between"><h1 className="text-2xl font-bold text-stone-900">{tr("Cocina")}</h1><span className="flex items-center gap-2"><TvLink /><span className="rounded-full bg-stone-900 px-3 py-1 text-sm font-medium text-page">{tickets.length === 1 ? tr("1 pedido") : tr("{0} pedidos", tickets.length)}</span></span></div>
      <KitchenBoard tickets={tickets} />
    </div>
  );
}
