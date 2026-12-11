import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { getDb } from "@/lib/db";
import { BRAND } from "@/lib/brand";
import { getBillSettings } from "@/lib/bill-settings";
import { getSoundSettings } from "@/lib/sound-settings";
import { NotConnected } from "@/components/NotConnected";
import { Settings } from "./Settings";

export const metadata: Metadata = { title: `Ajustes · ${BRAND.name}` };

/** Printing, printed bill and notification sounds. */
export default function AjustesPage() {
  return <Suspense fallback={<p className="text-stone-500">Cargando…</p>}><Ajustes /></Suspense>;
}

async function Ajustes() {
  await connection();
  if (!getDb()) return <NotConnected />;
  const [bill, sound] = await Promise.all([getBillSettings(), getSoundSettings()]);
  return <Settings reviewUrl={bill.reviewUrl} footer={bill.footer} soundMap={sound.map} custom={sound.custom} />;
}
