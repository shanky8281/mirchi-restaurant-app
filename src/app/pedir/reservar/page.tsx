import { getT } from "@/lib/lang";
import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { BRAND } from "@/lib/brand";
import { getDb } from "@/lib/db";
import { getSiteInfo } from "@/lib/site";
import { reservaDays } from "../reserva-actions";
import { StorePageShell } from "../StoreHeader";
import { ReserveScreen } from "./ReserveScreen";

export const metadata: Metadata = { title: `Reserva tu mesa · ${BRAND.name}`, description: `Reserva una mesa en ${BRAND.name}: elige el día, la hora y cuántos vienen.` };

export default async function Page() {
  const tr = await getT();
  return <StorePageShell page="reservar" title={tr("Reserva tu mesa")}><Suspense fallback={<p className="py-10 text-center text-stone-500">{tr("Cargando…")}</p>}><Reserve /></Suspense></StorePageShell>;
}

async function Reserve() {
  const tr = await getT();
  await connection();
  if (!getDb()) return <p className="text-stone-600">{tr("Las reservas no están disponibles en este momento.")}</p>;
  const [data, site] = await Promise.all([reservaDays(), getSiteInfo()]);
  return <ReserveScreen data={data} phone={site.phone || site.whatsapp || BRAND.phone} />;
}
