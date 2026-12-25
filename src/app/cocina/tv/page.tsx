import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { NotConnected } from "@/components/NotConnected";
import { currentStaff, guardPage } from "@/lib/auth";
import { BRAND } from "@/lib/brand";
import { getDb } from "@/lib/db";
import { getT } from "@/lib/lang";
import { KitchenBoard } from "../KitchenBoard";
import { kitchenTickets } from "../tickets";
import { TvScreen } from "./TvScreen";

/** Name of the bookmark */
export const metadata: Metadata = { title: `Cocina · ${BRAND.name}` };

/** Cocina alone, for the TV in the kitchen: no menu, letters sized to the screen, full screen. */
export default function CocinaTvPage() {
  return <Suspense><KitchenTv /></Suspense>;
}

async function KitchenTv() {
  const tr = await getT();
  await connection();
  // Signing in again comes back to this screen
  if (!(await currentStaff())) redirect("/login?next=/cocina/tv");
  await guardPage("cocina");
  if (!getDb()) return <NotConnected />;
  const tickets = await kitchenTickets();
  return (
    <TvScreen title={tr("Cocina")} count={tickets.length === 1 ? tr("1 pedido") : tr("{0} pedidos", tickets.length)}>
      <KitchenBoard tickets={tickets} tv />
    </TvScreen>
  );
}
