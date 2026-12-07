import { Suspense } from "react";
import { connection } from "next/server";
import { headers } from "next/headers";
import { getDb } from "@/lib/db";
import { getSetting } from "@/lib/pos";
import { getUberConfig } from "@/lib/uber";
import { NotConnected } from "@/components/NotConnected";
import { UberSetup } from "./UberSetup";

export default function UberPage() {
  return (
    <Suspense fallback={<p className="text-stone-500">Cargando…</p>}>
      <Uber />
    </Suspense>
  );
}

async function Uber() {
  await connection();
  if (!getDb()) return <NotConnected />;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "app.casaji.cl";
  const [cfg, lastWebhook, lastError] = await Promise.all([getUberConfig(), getSetting("uber_last_webhook"), getSetting("uber_last_error")]);
  const parse = (s: string | null) => { try { return s ? JSON.parse(s) : null; } catch { return null; } };
  return (
    <UberSetup
      webhookUrl={`https://${host}/api/uber/webhook`}
      clientId={cfg.clientId} hasSecret={!!cfg.clientSecret} storeId={cfg.storeId} autoAccept={cfg.autoAccept} env={cfg.env} signingKey={cfg.signingKey}
      lastWebhook={parse(lastWebhook)} lastError={parse(lastError)}
    />
  );
}
