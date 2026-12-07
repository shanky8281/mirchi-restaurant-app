import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { getMenuRoles, getPosMenu } from "@/lib/pos";
import { getWebStoreConfig, WEB_PAYMENTS } from "@/lib/webstore";
import { BRAND } from "@/lib/brand";
import { WebStore } from "./WebStore";

export const metadata: Metadata = { title: `Pide online · ${BRAND.name}`, description: `Pide a ${BRAND.name} para retiro o delivery.` };

/** Public online store: customers order for pickup or delivery with the Delivery price list. */
export default function PedirPage() {
  return (
    <Suspense fallback={<p className="p-6 text-center text-stone-500">Cargando…</p>}>
      <Store />
    </Suspense>
  );
}

async function Store() {
  await connection();
  const closed = (text: string) => <p className="p-10 text-center text-stone-500">{text}</p>;
  if (!getDb()) return closed("Tienda no disponible.");
  const { delivery } = await getMenuRoles();
  if (!delivery) return closed("Tienda no disponible.");
  const [menu, cfg] = await Promise.all([getPosMenu(delivery, "delivery"), getWebStoreConfig()]);
  return <WebStore menu={menu} cfg={cfg} payments={WEB_PAYMENTS} brand={{ name: BRAND.name, logo: BRAND.logo }} />;
}
