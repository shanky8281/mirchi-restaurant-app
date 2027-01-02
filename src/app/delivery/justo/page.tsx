import { getT } from "@/lib/lang";
import { Suspense } from "react";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { getJustoConfig, justoStatus } from "@/lib/justo";
import { NotConnected } from "@/components/NotConnected";
import { BRAND } from "@/lib/brand";
import { guardPage } from "@/lib/auth";
import { JustoSetup } from "./JustoSetup";

export default async function JustoPage() {
  const tr = await getT();
  return (
    <Suspense fallback={<p className="text-stone-500">{tr("Cargando…")}</p>}>
      <Justo />
    </Suspense>
  );
}

async function Justo() {
  await connection();
  await guardPage("ajustes");
  if (!getDb()) return <NotConnected />;
  const [cfg, status] = await Promise.all([getJustoConfig(), justoStatus()]);
  return <JustoSetup restaurant={BRAND.name} on={cfg.on} hasUserKey={!!cfg.userKey} hasAppToken={!!cfg.appToken} storeId={cfg.storeId} closeInJusto={cfg.closeInJusto} skip={cfg.skip}
    lastOk={status.lastOk} error={status.error} used={status.used} />;
}
