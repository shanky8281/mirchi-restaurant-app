import { getT } from "@/lib/lang";
import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { getMenuRoles, getPosMenu } from "@/lib/pos";
import { getSiteInfo, type SiteInfo } from "@/lib/site";
import { getWebStoreConfig } from "@/lib/webstore";
import { getShopHours } from "@/lib/hours";
import { getDirectConfig } from "@/lib/uber-direct";
import { BRAND, WEBSITE_ICONS } from "@/lib/brand";
import { HomeView } from "./HomeView";

export const metadata: Metadata = { ...WEBSITE_ICONS,
  title: `${BRAND.name} · ${BRAND.about}`,
  description: `${BRAND.name}: ${BRAND.about}. Pide online para retiro o delivery, o mira nuestra carta.`,
};

/** Home page of the public website (casaji.cl / mirchi.cl show this at "/"): boxes of different sizes ("bento"). */
export default function InicioPage() {
  return (
    <Suspense fallback={<div data-public className="-m-4 min-h-screen bg-page" />}>
      <Inicio />
    </Suspense>
  );
}

const EMPTY_SITE: SiteInfo = { heroTitle: BRAND.name, tagline: "", heroImage: "", about: "", hours: "", phone: "", whatsapp: "", instagram: "", facebook: "", tiktok: "", address: "", promos: [] };

async function Inicio() {
  const tr = await getT();
  await connection();
  const ok = !!getDb();
  const [site, cfg, roles, hours, direct] = await Promise.all([
    ok ? getSiteInfo(tr.lang).catch(() => EMPTY_SITE) : EMPTY_SITE,
    ok ? getWebStoreConfig().catch(() => null) : null,
    ok ? getMenuRoles().catch(() => null) : null,
    ok ? getShopHours().catch(() => null) : null,
    ok ? getDirectConfig().catch(() => null) : null,
  ]);
  const menu = roles?.delivery ? await getPosMenu(roles.delivery, "delivery", tr.lang).catch(() => null) : null;
  const at: [number, number] | null = direct?.pickupLat != null && direct.pickupLng != null ? [direct.pickupLat, direct.pickupLng] : null;
  return <HomeView site={site} cfg={cfg} menu={menu} hours={hours} at={at} />;
}

