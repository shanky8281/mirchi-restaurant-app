import { BRAND } from "@/lib/brand";
import { Suspense } from "react";
import { connection } from "next/server";
import { headers } from "next/headers";
import { getDb } from "@/lib/db";
import { q } from "@/lib/pos";
import { getWebStoreConfig } from "@/lib/webstore";
import { getGetnetConfig } from "@/lib/getnet";
import { getWebpayConfig, WEBPAY_TEST } from "@/lib/webpay";
import { getSiteInfo } from "@/lib/site";
import { NotConnected } from "@/components/NotConnected";
import { WebSetup } from "./WebSetup";

export default function WebStorePage() {
  return (
    <Suspense fallback={<p className="text-stone-500">Cargando…</p>}>
      <Page />
    </Suspense>
  );
}

async function Page() {
  await connection();
  if (!getDb()) return <NotConnected />;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? new URL(BRAND.staffOrigin).host;
  const origin = `${/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? "http" : "https"}://${host}`;
  const [web, getnet, webpay, rawDelivery, payLocal, site, googleId, accounts] = await Promise.all([
    getWebStoreConfig(), getGetnetConfig(), getWebpayConfig(),
    q<{ v: string }>("SELECT v FROM settings WHERE k='web_delivery'"), q<{ v: string }>("SELECT v FROM settings WHERE k='web_pay_local'"), getSiteInfo(),
    q<{ v: string }>("SELECT v FROM settings WHERE k='google_client_id'"), q<{ n: number }>("SELECT COUNT(*) n FROM customers WHERE google_sub IS NOT NULL"),
  ]);
  // Every address that shows /pedir: the main website and the staff app
  const origins = [...new Set([`https://${BRAND.domain}`, `https://www.${BRAND.domain}`, BRAND.staffOrigin, origin])].filter((o) => o.startsWith("https://"));
  return (
    <WebSetup
      storeUrl={`${origin}/pedir`} notifyUrl={`${origin}/api/getnet/notify`}
      web={{ ...web, delivery: rawDelivery[0]?.v !== "0", payAtPickup: payLocal[0]?.v !== "0" }}
      getnet={{ login: getnet.login ?? "", hasSecret: !!getnet.secret, env: getnet.env }}
      webpay={{ code: webpay.code ?? "", hasKey: !!webpay.key, env: webpay.env, isTest: webpay.code === WEBPAY_TEST.code }}
      site={site}
      google={{ clientId: googleId[0]?.v ?? "", origins, customers: Number(accounts[0]?.n ?? 0) }}
    />
  );
}
