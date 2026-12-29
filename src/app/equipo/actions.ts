"use server";

import { randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import { q } from "@/lib/pos";
import { guardAction, hasActiveAdmin, pinClashes, pinHash, pinPrefixHashes, saveRolePermissions, validPin } from "@/lib/auth";
import { isRole } from "@/lib/roles";

export type Result = { ok: true } | { ok: false; error: string };
async function run(fn: () => Promise<void>): Promise<Result> {
  try {
    await guardAction("equipo");
    await fn();
    refresh();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message || "No se pudo guardar." };
  }
}

export type StaffInput = { id?: string; name: string; role: string; pin?: string; active: boolean };

/** Would this change leave the restaurant without an active Administrador? */
async function lastAdmin(id: string) {
  const [r] = await q<{ n: number }>("SELECT COUNT(*) AS n FROM staff WHERE role='admin' AND active=1 AND pin_hash IS NOT NULL AND id<>?", [id]);
  return Number(r?.n ?? 0) === 0;
}

export async function saveStaffAction(input: StaffInput) { return run(async () => {
  const name = input.name.trim();
  if (!name) throw new Error("Escribe el nombre.");
  if (!isRole(input.role)) throw new Error("Elige un rol.");
  const pin = (input.pin ?? "").trim();
  if (pin && !validPin(pin)) throw new Error("El PIN debe tener de 4 a 8 números.");
  if (!input.id && !pin) throw new Error("Elige un PIN para esta persona.");
  const hash = pin ? await pinHash(pin) : null;
  if (hash) {
    // Also refused when one PIN starts the other (1234 and 12345): the login signs in as soon as a PIN is complete
    if (await pinClashes(pin, input.id ?? "")) throw new Error("Ese PIN ya lo usa otra persona. Elige otro.");
  }
  if (input.id) {
    const [old] = await q<{ role: string; active: number }>("SELECT role, active FROM staff WHERE id=?", [input.id]);
    if (!old) throw new Error("Esa persona ya no existe.");
    const stopsBeingAdmin = old.role === "admin" && old.active && (input.role !== "admin" || !input.active);
    if (stopsBeingAdmin && (await hasActiveAdmin()) && (await lastAdmin(input.id))) throw new Error("Debe quedar al menos un Administrador activo.");
    await q("UPDATE staff SET name=?, role=?, active=? WHERE id=?", [name, input.role, input.active ? 1 : 0, input.id]);
    if (hash) await q("UPDATE staff SET pin_hash=?, pin_len=?, pin_prefixes=?, sister_id=NULL WHERE id=?", [hash, pin.length, await pinPrefixHashes(pin), input.id]);
  } else {
    await q("INSERT INTO staff (id, name, role, pin_hash, pin_len, pin_prefixes, active, created_at) VALUES (?,?,?,?,?,?,?,NOW())",
      [randomUUID(), name, input.role, hash, pin.length, await pinPrefixHashes(pin), input.active ? 1 : 0]);
  }
}); }

export async function deleteStaffAction(id: string) { return run(async () => {
  const me = await guardAction("equipo");
  if (me.id === id) throw new Error("No puedes borrar tu propio usuario.");
  const [old] = await q<{ role: string; active: number }>("SELECT role, active FROM staff WHERE id=?", [id]);
  if (!old) return;
  if (old.role === "admin" && old.active && (await lastAdmin(id))) throw new Error("Debe quedar al menos un Administrador activo.");
  await q("DELETE FROM staff WHERE id=?", [id]);
}); }

export async function saveRolesAction(map: Record<string, string[]>) { return run(async () => {
  await saveRolePermissions(map);
}); }
