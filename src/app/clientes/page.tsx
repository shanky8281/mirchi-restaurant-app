import { getT } from "@/lib/lang";
import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { getDb } from "@/lib/db";
import { BRAND } from "@/lib/brand";
import { listCustomers } from "@/lib/customer-import";
import { NotConnected } from "@/components/NotConnected";
import { ClientesTabs } from "./ClientesTabs";
import { ClientesList } from "./ClientesList";
import { copyMembersToCustomers } from "@/lib/club";
import { guardPage } from "@/lib/auth";

export const metadata: Metadata = { title: `Clientes · ${BRAND.name}` };

/** Customers: the ones imported from Justo and the ones who log in on the web store. */
export default async function ClientesPage(props: PageProps<"/clientes">) {
  const tr = await getT();
  return <Suspense fallback={<p className="text-stone-500">{tr("Cargando clientes…")}</p>}><Clientes {...props} /></Suspense>;
}

async function Clientes({ searchParams }: PageProps<"/clientes">) {
  const tr = await getT();
  await connection();
  await guardPage("clientes");
  if (!getDb()) return <NotConnected />;
  const sp = await searchParams;
  const search = typeof sp.q === "string" ? sp.q : "";
  void copyMembersToCustomers();
  const { total, rows } = await listCustomers(search);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-stone-900">{tr("Clientes")}</h1>
      <ClientesTabs />
      <ClientesList rows={rows} total={total} search={search} />
    </div>
  );
}
