import { getT } from "@/lib/lang";
import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { AutoRefresh } from "@/components/AutoRefresh";
import { NotConnected } from "@/components/NotConnected";
import { guardPage } from "@/lib/auth";
import { BRAND } from "@/lib/brand";
import { getDb } from "@/lib/db";
import { getShopHours } from "@/lib/hours";
import { getEmailConfig } from "@/lib/marketing";
import { floorPlan } from "@/lib/pos";
import { blocksOf, countsByDay, findReservas, reservaConfig, reservasOf, totalSeats } from "@/lib/reservas";
import { canAny } from "@/lib/roles";
import { addDays, chileYmd } from "@/lib/time";
import { ReservasBoard } from "./ReservasBoard";

export const metadata: Metadata = { title: `Reservas · ${BRAND.name}` };

export default async function Page(props: PageProps<"/reservas">) {
  const tr = await getT();
  return <Suspense fallback={<p className="text-stone-500">{tr("Cargando reservas…")}</p>}><Reservas {...props} /></Suspense>;
}

async function Reservas({ searchParams }: PageProps<"/reservas">) {
  await connection();
  const staff = await guardPage("mesas", "cobrar");
  if (!getDb()) return <NotConnected />;
  const sp = await searchParams, today = chileYmd();
  const day = typeof sp.dia === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.dia) && !Number.isNaN(Date.parse(sp.dia)) ? sp.dia : today;
  const search = typeof sp.q === "string" ? sp.q.trim() : "";
  const first = day < today || day > addDays(today, 13) ? day : today;
  const strip = Array.from({ length: 14 }, (_, i) => addDays(first, i));
  const [list, blocks, counts, floor, config, seats, mail, shop] = await Promise.all([
    search ? findReservas(search) : reservasOf(day), blocksOf(day), countsByDay(strip[0], strip[13]), floorPlan(), reservaConfig(), totalSeats(), getEmailConfig(), getShopHours()]);
  return (
    <div className="space-y-5">
      <AutoRefresh seconds={15} />
      <ReservasBoard key={`${day}${search}`} list={list} day={day} today={today} strip={strip.map((d) => ({ day: d, n: counts[d] ?? 0 }))} search={search} blocks={blocks}
        tables={floor.map((t) => ({ id: t.id, name: t.name, sector: t.sector, seats: t.max_capacity, busy: !!t.tab_id }))}
        config={config} shop={shop} seats={seats} email={!!(mail.apiKey && mail.fromEmail)} brand={{ name: BRAND.name, link: `https://${BRAND.domain}/pedir/reservar` }} canEditRules={canAny(staff.perms, ["ajustes"])} canSeat={canAny(staff.perms, ["mesas"])} />
    </div>
  );
}
