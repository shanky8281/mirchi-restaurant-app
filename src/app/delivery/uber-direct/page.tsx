import { getT } from "@/lib/lang";
import { Suspense } from "react";
import { connection } from "next/server";
import { headers } from "next/headers";
import { getDb } from "@/lib/db";
import { ensureColumnsOnce } from "@/lib/migrate";
import { getSetting } from "@/lib/pos";
import { BRAND } from "@/lib/brand";
import { getDirectConfig } from "@/lib/uber-direct";
import { getWebStoreConfig } from "@/lib/webstore";
import { NotConnected } from "@/components/NotConnected";
import { DirectSetup } from "./DirectSetup";
import { guardPage } from "@/lib/auth";

export default async function UberDirectPage() {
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
  const db = getDb();
  if (!db) return <NotConnected />;
  await ensureColumnsOnce(db);
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? new URL(BRAND.staffOrigin).host;
  const origin = `${/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? "http" : "https"}://${host}`;
  const [cfg, web, last, address] = await Promise.all([getDirectConfig(), getWebStoreConfig(), getSetting("udirect_last_webhook"), getSetting("web_address")]);
  let lastWebhook: { at: string; kind: string; ok: boolean } | null = null;
  try { lastWebhook = last ? JSON.parse(last) : null; } catch { /* ignore */ }
  const { clientSecret, signingKey, ...rest } = cfg;
  return (
    <DirectSetup
      cfg={{ ...rest, hasSecret: !!clientSecret, hasSigningKey: !!signingKey }}
      webhookUrl={`${origin}/api/uber/webhook`} webOnline={web.online} lastWebhook={lastWebhook} storeAddress={address ?? ""}
    />
  );
}
