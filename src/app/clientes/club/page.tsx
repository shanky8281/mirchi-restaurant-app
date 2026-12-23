import { getT } from "@/lib/lang";
import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { NotConnected } from "@/components/NotConnected";
import { canAny } from "@/lib/roles";
import { guardPage } from "@/lib/auth";
import { BRAND } from "@/lib/brand";
import { club, copyMembersToCustomers, type ClubList } from "@/lib/club";
import { CLUB, type Division } from "@/lib/club-rules";
import { getDb } from "@/lib/db";
import { ClientesTabs } from "../ClientesTabs";
import { ClubAdmin } from "./ClubAdmin";

export const metadata: Metadata = { title: `${CLUB.name} · ${BRAND.name}` };

/** Members of the club of both restaurants, its rules and prizes. The same list in both apps. */
export default async function Page(props: PageProps<"/clientes/club">) {
  const tr = await getT();
  return <Suspense fallback={<p className="text-stone-500">{tr("Cargando socios…")}</p>}><Club {...props} /></Suspense>;
}

async function Club({ searchParams }: PageProps<"/clientes/club">) {
  const tr = await getT();
  await connection();
  const staff = await guardPage("clientes");
  if (!getDb()) return <NotConnected />;
  const sp = await searchParams;
  const search = typeof sp.q === "string" ? sp.q : "";
  const division = (["casaji", "mirchi", "both"] as const).find((d) => d === sp.de) ?? null;
  const data = await club<ClubList>({ do: "list", search, division: division as Division | null }).catch((e: Error) => { console.error("club list", e.message); return null; });
  void copyMembersToCustomers();
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-stone-900">{tr("Clientes")}</h1>
      <ClientesTabs />
      {data ? <ClubAdmin key={JSON.stringify(data.config)} data={data} search={search} division={division} canEditRules={canAny(staff.perms, ["ajustes"])} canAdjust={canAny(staff.perms, ["descuentos"])} />
        : <p className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-900">{tr("{0} se guarda en la app de Casa Aji y ahora no responde. Intenta de nuevo en unos minutos. Las {1} de las cuentas que cierres se suman solas después.", CLUB.name, CLUB.points)}</p>}
    </div>
  );
}
