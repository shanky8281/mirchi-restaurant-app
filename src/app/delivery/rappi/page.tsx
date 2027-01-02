import { getT } from "@/lib/lang";
import { BRAND } from "@/lib/brand";
import { Suspense } from "react";
import { connection } from "next/server";
import { headers } from "next/headers";
import { getDb } from "@/lib/db";
import { getSetting } from "@/lib/pos";
import { getRappiConfig, RAPPI_EVENTS } from "@/lib/rappi";
import { NotConnected } from "@/components/NotConnected";
import { RappiSetup } from "./RappiSetup";
import { guardPage } from "@/lib/auth";

export default async function RappiPage() {
  const tr = await getT();
  return (
    <Suspense fallback={<p className="text-stone-500">{tr("Cargando…")}</p>}>
      <Rappi />
    </Suspense>
  );
}

async function Rappi() {
  await connection();
  await guardPage("ajustes");
  if (!getDb()) return <NotConnected />;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? new URL(BRAND.staffOrigin).host;
  const [cfg, lastWebhook, lastError, lastRejected, manualSecret, domain, ...eventSecrets] = await Promise.all([getRappiConfig(), getSetting("rappi_last_webhook"),
    getSetting("rappi_last_error"), getSetting("rappi_last_rejected"), getSetting("rappi_webhook_secret"), getSetting("rappi_domain"),
    ...RAPPI_EVENTS.map((e) => getSetting(`rappi_secret_${e}`))]);
  const parse = (s: string | null) => { try { return s ? JSON.parse(s) : null; } catch { return null; } };
  return (
    <RappiSetup
      webhookUrl={`https://${host}/api/rappi/webhook`}
      clientId={cfg.clientId} hasSecret={!!cfg.clientSecret} storeId={cfg.storeId} autoAccept={cfg.autoAccept} env={cfg.env}
      domain={domain ?? ""} webhookSecret={manualSecret ?? ""} registered={RAPPI_EVENTS.filter((_, i) => !!eventSecrets[i])}
      lastWebhook={parse(lastWebhook)} lastError={parse(lastError)} lastRejected={parse(lastRejected)}
    />
  );
}
