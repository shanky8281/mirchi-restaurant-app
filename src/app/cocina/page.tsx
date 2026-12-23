import { getT } from "@/lib/lang";
import { Suspense } from "react";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { kitchenQueue } from "@/lib/pos";
import { sisterTickets, syncSisterSoon } from "@/lib/sister";
import { AutoRefresh } from "@/components/AutoRefresh";
import { NotConnected } from "@/components/NotConnected";
import { KitchenBoard } from "./KitchenBoard";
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
  const staff = await guardPage("cocina", "entregar");
  if (!getDb()) return <NotConnected />;
  syncSisterSoon();
  const [own, shared] = await Promise.all([kitchenQueue(), sisterTickets()]);
  const since = (t: (typeof own)[number]) => new Date(t.items[0].sent_to_kitchen_at).getTime();
  const tickets = [...own, ...shared].sort((a, b) => since(a) - since(b));
  return (
    <div className="space-y-4">
      <AutoRefresh seconds={5} />
      <div className="flex items-center justify-between"><h1 className="text-2xl font-bold text-stone-900">{tr("Cocina")}</h1><span className="rounded-full bg-stone-900 px-3 py-1 text-sm font-medium text-black">{tickets.length === 1 ? tr("1 pedido") : tr("{0} pedidos", tickets.length)}</span></div>
      <KitchenBoard tickets={JSON.parse(JSON.stringify(tickets))} cook={staff.perms.includes("cocina")} serve={staff.perms.includes("entregar")} />
    </div>
  );
}
