import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { getMenuRoles, getPosMenu } from "@/lib/pos";
import { getWebStoreConfig, getStoreHighlights, WEB_PAYMENTS } from "@/lib/webstore";
import { BRAND, SISTER } from "@/lib/brand";
import { currentCustomer, storeGoogleClientId } from "@/lib/customers";
import { WebStore } from "./WebStore";

export const metadata: Metadata = { title: `Pide online · ${BRAND.name}`, description: `Pide a ${BRAND.name} para retiro o delivery.` };

/** Public online store: customers order for pickup or delivery with the Delivery price list. */
export default function PedirPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <Suspense fallback={<p className="p-6 text-center text-stone-500">Cargando…</p>}>
      <Store searchParams={searchParams} />
    </Suspense>
  );
}

async function Store({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const modo = (await searchParams).modo;
  const closed = (text: string) => <p className="p-10 text-center text-stone-500">{text}</p>;
  if (!getDb()) return closed("Tienda no disponible.");
  const { delivery } = await getMenuRoles();
  if (!delivery) return closed("Tienda no disponible.");
  const [menu, cfg, googleClientId] = await Promise.all([getPosMenu(delivery, "delivery"), getWebStoreConfig(), storeGoogleClientId()]);
  const [highlights, account] = await Promise.all([getStoreHighlights(menu.products), googleClientId ? currentCustomer() : null]);
  return <WebStore menu={menu} cfg={cfg} googleClientId={googleClientId} account={account} highlights={highlights} sister={SISTER} payments={WEB_PAYMENTS} brand={{ name: BRAND.name, logo: BRAND.logo, logoWide: BRAND.logoWide, about: BRAND.about, headline: BRAND.headline }} initialService={modo === "retiro" ? "pickup" : modo === "delivery" ? "delivery" : undefined} />;
}
