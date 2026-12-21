import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { headers } from "next/headers";
import { getDb } from "@/lib/db";
import { getMenuRoles, getPosMenu } from "@/lib/pos";
import { getWebStoreConfig, getStoreHighlights, WEB_PAYMENTS } from "@/lib/webstore";
import { BRAND, SISTER } from "@/lib/brand";
import { currentCustomer, getGoogleClientId } from "@/lib/customers";
import { getChatbotConfig } from "@/lib/chatbot";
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
  // Google login is for customers on the public website only (casaji.cl/pedir), not on the staff app's copy of the page
  const h = await headers();
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "").split(",")[0].trim().replace(/:\d+$/, "").toLowerCase();
  const onStaffApp = host === new URL(BRAND.staffOrigin).host;
  const [menu, cfg, googleClientId, bot] = await Promise.all([getPosMenu(delivery, "delivery"), getWebStoreConfig(), onStaffApp ? null : getGoogleClientId().catch(() => null), getChatbotConfig()]);
  const [highlights, account] = await Promise.all([getStoreHighlights(menu.products), googleClientId ? currentCustomer() : null]);
  return <WebStore chat={bot.web && bot.key ? { greeting: bot.greeting } : null} menu={menu} cfg={cfg} googleClientId={googleClientId} account={account} highlights={highlights} sister={SISTER} payments={WEB_PAYMENTS} brand={{ name: BRAND.name, logo: BRAND.logo, about: BRAND.about }} initialService={modo === "retiro" ? "pickup" : modo === "delivery" ? "delivery" : undefined} />;
}
