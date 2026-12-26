import { getT } from "@/lib/lang";
import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { NotConnected } from "@/components/NotConnected";
import { guardPage } from "@/lib/auth";
import { BRAND } from "@/lib/brand";
import { getDb } from "@/lib/db";
import { getShopHours, uberLink } from "@/lib/hours";
import { HOURS_START, chileHolidays, openState } from "@/lib/hours-rules";
import { getSetting } from "@/lib/pos";
import { chileYmd } from "@/lib/time";
import { HoursEditor } from "./HoursEditor";

export const metadata: Metadata = { title: `Horario · ${BRAND.name}` };

/** Opening hours: each weekday, holidays and special days. */
export default async function Page() {
  const tr = await getT();
  return <Suspense fallback={<p className="text-stone-500">{tr("Cargando…")}</p>}><Horario /></Suspense>;
}

async function Horario() {
  await connection();
  await guardPage("menu", "ajustes");
  if (!getDb()) return <NotConnected />;
  const [saved, uber, last, webOpen] = await Promise.all([getShopHours(), uberLink(), getSetting("uber_hours_last"), getSetting("web_open")]);
  const today = chileYmd();
  return <HoursEditor saved={!!saved} hours={saved ?? HOURS_START} now={saved ? openState(saved) : null} today={today} holidays={chileHolidays(today, 8)}
    webOn={webOpen !== "0"} uber={{ link: uber, last: last ? JSON.parse(last) : null }} />;
}
