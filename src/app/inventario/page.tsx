import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { NotConnected } from "@/components/NotConnected";
import { canAny } from "@/lib/roles";
import { guardPage } from "@/lib/auth";
import { BRAND } from "@/lib/brand";
import { getDb } from "@/lib/db";
import { stock } from "@/lib/inventory";
import type { StockData } from "@/lib/inventory-rules";
import { getT } from "@/lib/lang";
import { syncSisterSoon } from "@/lib/sister";
import { CountSheet } from "./CountSheet";
import { InventoryTabs } from "./InventoryTabs";
import { Recipes } from "./Recipes";
import { StockTable } from "./StockTable";

export const metadata: Metadata = { title: `Inventario · ${BRAND.name}` };

/** One inventory for both restaurants: projected stock, hand counts and recipes. The same in both apps. */
export default async function Page(props: PageProps<"/inventario">) {
  const tr = await getT();
  return <Suspense fallback={<p className="text-stone-500">{tr("Cargando inventario…")}</p>}><Inventory {...props} /></Suspense>;
}

async function Inventory({ searchParams }: PageProps<"/inventario">) {
  const tr = await getT();
  await connection();
  const staff = await guardPage("inventario", "recetas");
  if (!getDb()) return <NotConnected />;
  const canCount = canAny(staff.perms, ["inventario"]), canEdit = canAny(staff.perms, ["recetas"]);
  const { ver } = await searchParams;
  const tab = ver === "contar" && canCount ? "contar" : ver === "recetas" && canEdit ? "recetas" : "stock";
  syncSisterSoon();
  const data = await stock<StockData>({ do: "list", recipes: tab === "recetas" }).catch((e: Error) => { console.error("inventario", e.message); return null; });
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-stone-900">{tr("Inventario")}</h1>
      <InventoryTabs tab={tab} canCount={canCount} canEdit={canEdit} />
      {!data ? <p className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-900">{tr("El inventario se guarda en la app de Casa Aji y ahora no responde. Intenta de nuevo en unos minutos. Lo que se venda mientras tanto se descuenta solo después.")}</p>
        : tab === "contar" ? <CountSheet rows={data.rows} />
        : tab === "recetas" ? <Recipes recipes={data.recipes} ingredients={data.rows} />
        : <StockTable rows={data.rows} canCount={canCount} canEdit={canEdit} />}
    </div>
  );
}
