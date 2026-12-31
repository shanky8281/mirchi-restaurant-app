import { getT } from "@/lib/lang";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { getTab, getPosMenu, menuForTab, listPaymentMethods, floorPlan } from "@/lib/pos";
import { NotConnected } from "@/components/NotConnected";
import { TabScreen } from "./TabScreen";
import { getSiiConfig } from "@/lib/sii";
import { guardPage } from "@/lib/auth";
import { seesPrices } from "@/lib/roles";
import { PricesProvider } from "@/components/Prices";
import { BRAND, SISTER } from "@/lib/brand";
import { getSisterMenu, syncSisterSoon } from "@/lib/sister";
import { AutoRefresh } from "@/components/AutoRefresh";

export default async function CuentaPage({ params, searchParams }: PageProps<"/cuenta/[id]">) {
  const tr = await getT();
  return (
    <Suspense fallback={<p>{tr("Cargando cuenta…")}</p>}>
      <Cuenta params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Cuenta({ params, searchParams }: Pick<PageProps<"/cuenta/[id]">, "params" | "searchParams">) {
  await connection();
  const staff = await guardPage("mesas", "delivery", "cobrar", "cuentas");
  if (!getDb()) return <NotConnected />;
  const [{ id }, { cobrar, desde }] = await Promise.all([params, searchParams]);
  const tab = await getTab(id);
  if (!tab) notFound();
  // Tables use the Mesa price list; delivery orders the Delivery list
  const { menuId, channel } = await menuForTab(tab);
  const shared = tab.items.some((i) => i.brand);
  if (shared) syncSisterSoon();
  const [menu, methods, floor, sii, sister] = await Promise.all([
    menuId ? getPosMenu(menuId, channel) : Promise.resolve({ categories: [], products: [], groups: {} }),
    listPaymentMethods(),
    floorPlan(),
    getSiiConfig(),
    // Dishes of the other restaurant can go on the same bill
    tab.status === "open" ? getSisterMenu(channel) : null,
  ]);
  const freeTables = floor.filter((t) => !t.tab_id).map((t) => ({ id: t.id, name: t.name }));
  return <PricesProvider show={seesPrices(staff)}>
    {shared && <AutoRefresh seconds={10} />}
    <TabScreen tab={JSON.parse(JSON.stringify(tab))} menu={menu} own={BRAND.name} sister={{ name: SISTER.name, menu: sister?.menu ?? null, error: sister?.error ?? null }} methods={methods} freeTables={freeTables} sii={{ enabled: sii.enabled && !tab.justo_tab_id /* Justo issues that boleta */, auto: sii.auto }} perms={staff.perms} plain={staff.role === "garzon"}
      startPay={cobrar === "1"} fromHome={desde === "inicio"} />
  </PricesProvider>;
}
