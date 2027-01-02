import { getT } from "@/lib/lang";
import { BRAND } from "@/lib/brand";
import { Suspense } from "react";
import { connection } from "next/server";
import { headers } from "next/headers";
import { getDb } from "@/lib/db";
import { q } from "@/lib/pos";
import { getWebStoreConfig } from "@/lib/webstore";
import { getGetnetConfig } from "@/lib/getnet";
import { getCardConfig, getCardOffer } from "@/lib/cards";
import { getWebpayConfig, WEBPAY_TEST } from "@/lib/webpay";
import { getMercadoPagoConfig } from "@/lib/mercadopago";
import { getSiteInfo } from "@/lib/site";
import { NotConnected } from "@/components/NotConnected";
import { WebSetup } from "./WebSetup";
import { guardPage } from "@/lib/auth";

export default async function WebStorePage() {
  const tr = await getT();
  return (
    <Suspense fallback={<p className="text-stone-500">{tr("Cargando…")}</p>}>
      <Page />
    </Suspense>
  );
}

async function Page() {
  await connection();
  await guardPage("ajustes");
  if (!getDb()) return <NotConnected />;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? new URL(BRAND.staffOrigin).host;
  const origin = `${/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? "http" : "https"}://${host}`;
  const [web, mercadopago, getnet, webpay, rawDelivery, payLocal, site, googleId, accounts, click, offer] = await Promise.all([
    getWebStoreConfig(), getMercadoPagoConfig(), getGetnetConfig(), getWebpayConfig(),
    q<{ v: string }>("SELECT v FROM settings WHERE k='web_delivery'"), q<{ v: string }>("SELECT v FROM settings WHERE k='web_pay_local'"), getSiteInfo(),
    q<{ v: string }>("SELECT v FROM settings WHERE k='google_client_id'"), q<{ n: number }>("SELECT COUNT(*) n FROM customers WHERE google_sub IS NOT NULL"), getCardConfig(), getCardOffer(),
  ]);
  // Google login only shows on the main website's /pedir (not on the staff app)
  const origins = [`https://${BRAND.domain}`, `https://www.${BRAND.domain}`];
  return (
    <WebSetup
      storeUrl={`https://${BRAND.domain}/pedir`} previewUrl={`${origin}/inicio`} notifyUrl={`${origin}/api/getnet/notify`}
      web={{ ...web, delivery: rawDelivery[0]?.v !== "0", payAtPickup: payLocal[0]?.v !== "0" }}
      mercadopago={{ on: mercadopago.on, hasToken: !!mercadopago.token, account: mercadopago.account, test: mercadopago.test, notifyUrl: `https://${BRAND.domain}/api/mercadopago/notify` }}
      getnet={{ on: getnet.on, login: getnet.login ?? "", hasSecret: !!getnet.secret, env: getnet.env }}
      click={{ on: click.on, login: click.login ?? "", hasSecret: !!click.secret, env: click.env, offer }}
      webpay={{ on: webpay.on, code: webpay.code ?? "", hasKey: !!webpay.key, env: webpay.env, isTest: webpay.code === WEBPAY_TEST.code }}
      site={site}
      google={{ clientId: googleId[0]?.v ?? "", origins, customers: Number(accounts[0]?.n ?? 0) }}
    />
  );
}
