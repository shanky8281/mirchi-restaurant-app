import { getT } from "@/lib/lang";
import { Suspense } from "react";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { q } from "@/lib/pos";
import { guardPage, hasActiveAdmin, rolePermissions } from "@/lib/auth";
import { NotConnected } from "@/components/NotConnected";
import { Team, type StaffRow } from "./Team";

/** Staff accounts (own PIN each) and what each role may do. Administrador only. */
export default async function EquipoPage() {
  const tr = await getT();
  return <Suspense fallback={<p className="text-stone-500">{tr("Cargando…")}</p>}><Equipo /></Suspense>;
}

async function Equipo() {
  await connection();
  const me = await guardPage("equipo");
  if (!getDb()) return <NotConnected />;
  const [rows, roles, admin] = await Promise.all([
    q<{ id: string; name: string; role: string; active: number; has_pin: number; last_login_at: Date | null }>(
      "SELECT id, name, role, active, pin_hash IS NOT NULL AS has_pin, last_login_at FROM staff ORDER BY active DESC, FIELD(role,'admin','encargado','cajero','garzon','cocina'), name"),
    rolePermissions(),
    hasActiveAdmin(),
  ]);
  const staff: StaffRow[] = rows.map((r) => ({
    id: r.id, name: r.name, role: r.role, active: !!r.active, hasPin: !!Number(r.has_pin),
    lastLogin: r.last_login_at ? new Date(r.last_login_at).toISOString() : null,
  }));
  return <Team staff={staff} roles={roles} hasAdmin={admin} meId={me.id} master={me.master} />;
}
