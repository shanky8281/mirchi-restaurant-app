import { getT } from "@/lib/lang";
import { Suspense } from "react";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { AutoRefresh } from "@/components/AutoRefresh";
import { SoundButton } from "@/components/sound";
import { NotConnected } from "@/components/NotConnected";
import { KitchenBoard } from "./KitchenBoard";
import { TvLink } from "./tv/TvScreen";
import { KITCHEN } from "@/lib/roles";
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
  await guardPage(...KITCHEN);
  if (!getDb()) return <NotConnected />;
  const tickets = await kitchenTickets();
  const cooking = tickets.filter((t) => t.items.some((i) => i.kitchen_status !== "ready")).length;
  return (
    <div className="space-y-4">
      <AutoRefresh seconds={5} />
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-bold text-stone-900">{tr("Cocina")}</h1><span className="flex flex-wrap items-center gap-2"><SoundButton /><TvLink /><span className="rounded-full bg-stone-900 px-3 py-1 text-sm font-medium text-page">{cooking === 1 ? tr("1 pedido") : tr("{0} pedidos", cooking)}</span></span></div>
      <KitchenBoard tickets={tickets} />
    </div>
  );
}
