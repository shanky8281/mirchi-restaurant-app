import { getT } from "@/lib/lang";
import { BRAND } from "@/lib/brand";
import { Suspense } from "react";
import { connection } from "next/server";
import { headers } from "next/headers";
import type { MerchantStore } from "@/lib/uber";
import { getDb } from "@/lib/db";
import { getSetting } from "@/lib/pos";
import { getUberConfig } from "@/lib/uber";
import { NotConnected } from "@/components/NotConnected";
import { UberSetup } from "./UberSetup";
import { getUberHours } from "@/lib/uber-menu";
import { guardPage } from "@/lib/auth";

export default async function UberPage({ searchParams }: PageProps<"/delivery/uber">) {
  const tr = await getT();
  return (
    <Suspense fallback={<p className="text-stone-500">{tr("Cargando…")}</p>}>
      <Uber searchParams={searchParams} />
    </Suspense>
  );
}

async function Uber({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const tr = await getT();
  await connection();
  await guardPage("ajustes");
  if (!getDb()) return <NotConnected />;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? new URL(BRAND.staffOrigin).host;
  const sp = await searchParams;
  const [cfg, lastWebhook, lastError, stores, merchantToken, lastRejected, hours, scale, menuLast, storeStatus] = await Promise.all([getUberConfig(), getSetting("uber_last_webhook"), getSetting("uber_last_error"),
    getSetting("uber_merchant_stores"), getSetting("uber_merchant_token"), getSetting("uber_last_rejected"), getUberHours(), getSetting("uber_price_scale"), getSetting("uber_menu_last"), getSetting("uber_store_status")]);
  const parse = (s: string | null) => { try { return s ? JSON.parse(s) : null; } catch { return null; } };
  return (
    <UberSetup
      webhookUrl={`https://${host}/api/uber/webhook`}
      clientId={cfg.clientId} hasSecret={!!cfg.clientSecret} storeId={cfg.storeId} autoAccept={cfg.autoAccept} env={cfg.env} signingKey={cfg.signingKey}
      lastWebhook={parse(lastWebhook)} lastError={parse(lastError)} lastRejected={parse(lastRejected)}
      hours={hours} priceScale={scale ?? ""} menuLast={parse(menuLast)} storeStatus={parse(storeStatus)}
      stores={(parse(stores) as MerchantStore[] | null) ?? []} merchantLinked={!!merchantToken}
      notice={typeof sp.error === "string" ? { text: sp.error, error: true } : typeof sp.linked === "string" ? { text: tr("Cuenta de Uber conectada. Locales encontrados: {0}.", sp.linked) } : null}
    />
  );
}
