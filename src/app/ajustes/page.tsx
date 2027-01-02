import { getT } from "@/lib/lang";
import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { getDb } from "@/lib/db";
import { BRAND } from "@/lib/brand";
import { getBillSettings } from "@/lib/bill-settings";
import { getSoundSettings } from "@/lib/sound-settings";
import { NotConnected } from "@/components/NotConnected";
import { Settings } from "./Settings";
import { boletaStats, getSiiConfig, listCafs, listTestSet, siiMissing } from "@/lib/sii";
import { guardPage } from "@/lib/auth";

export const metadata: Metadata = { title: `Ajustes · ${BRAND.name}` };

/** Printing, printed bill, notification sounds and SII boletas. */
export default async function AjustesPage() {
  const tr = await getT();
  return <Suspense fallback={<p className="text-stone-500">{tr("Cargando…")}</p>}><Ajustes /></Suspense>;
}

async function Ajustes() {
  await connection();
  // Everyone may set printing on their own device; the shared settings need the Ajustes permission
  const staff = await guardPage();
  if (!staff.perms.includes("ajustes")) return <Settings device />;
  if (!getDb()) return <NotConnected />;
  const [bill, sound, sii, cafs] = await Promise.all([getBillSettings(), getSoundSettings(), getSiiConfig(), listCafs()]);
  const [missing, stats, testSet] = await Promise.all([siiMissing(sii), boletaStats(sii.env), listTestSet()]);
  // The certificate itself and its password never go to the browser
  const { cert, certPass, ...pub } = sii;
  return <Settings reviewUrl={bill.reviewUrl} footer={bill.footer} soundMap={sound.map} custom={sound.custom}
    sii={{ ...pub, hasCert: !!cert && !!certPass, missing, cafs, stats, testSet }} />;
}
