import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { getDb } from "@/lib/db";
import { BRAND } from "@/lib/brand";
import { getBillSettings } from "@/lib/bill-settings";
import { getSoundSettings } from "@/lib/sound-settings";
import { NotConnected } from "@/components/NotConnected";
import { Settings } from "./Settings";
import { getSiiConfig } from "@/lib/sii";
import { guardPage } from "@/lib/auth";

export const metadata: Metadata = { title: `Ajustes · ${BRAND.name}` };

/** Printing, printed bill, notification sounds and SII boletas. */
export default function AjustesPage() {
  return <Suspense fallback={<p className="text-stone-500">Cargando…</p>}><Ajustes /></Suspense>;
}

async function Ajustes() {
  await connection();
  // Everyone may set printing on their own device; the shared settings need the Ajustes permission
  const staff = await guardPage();
  if (!staff.perms.includes("ajustes")) return <Settings device />;
  if (!getDb()) return <NotConnected />;
  const [bill, sound, sii] = await Promise.all([getBillSettings(), getSoundSettings(), getSiiConfig()]);
  return <Settings reviewUrl={bill.reviewUrl} footer={bill.footer} soundMap={sound.map} custom={sound.custom}
    sii={{ enabled: sii.enabled, auto: sii.auto, rut: sii.rut, hasKey: !!sii.key }} />;
}
