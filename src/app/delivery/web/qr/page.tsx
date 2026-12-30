import { Suspense } from "react";
import { connection } from "next/server";
import { getT } from "@/lib/lang";
import { getDb } from "@/lib/db";
import { getGuestInfo, GUEST_URL, listFeedback } from "@/lib/guest";
import { NotConnected } from "@/components/NotConnected";
import { guardPage } from "@/lib/auth";
import { GuestEditor } from "./GuestEditor";

export default async function GuestQrPage() {
  const tr = await getT();
  return <Suspense fallback={<p className="text-stone-500">{tr("Cargando…")}</p>}><Page /></Suspense>;
}

async function Page() {
  await connection();
  await guardPage("ajustes");
  if (!getDb()) return <NotConnected />;
  const [guest, feedback] = await Promise.all([getGuestInfo(), listFeedback()]);
  return <GuestEditor guest={guest} url={GUEST_URL} feedback={feedback} />;
}
