"use server";

import { randomInt, randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { guardAction } from "@/lib/auth";
import { db, getDineInMenuId, getStoreId, q } from "@/lib/pos";
import type { ReservaConfig } from "@/lib/reserva-rules";
import { ReservaError, addBlock, bookLocal, changeReserva, markReservasSeen, removeBlock, reservaById, saveReservaConfig, setReservaStatus, setReservaTables, type ReservaInput } from "@/lib/reservas";

export type Res = { ok: true; message: string } | { ok: false; error: string };
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

async function done(run: () => Promise<unknown>, message: string): Promise<Res> {
  try { await run(); refresh(); return { ok: true, message }; }
  catch (e) {
    if (e instanceof ReservaError) return { ok: false, error: e.message };
    console.error("reservas", (e as Error).message);
    return { ok: false, error: "No se pudo guardar. Intenta de nuevo." };
  }
}

export async function saveReserva(id: string | null, input: ReservaInput): Promise<Res> {
  const s = await guardAction("mesas", "cobrar");
  return done(() => (id ? changeReserva(id, input) : bookLocal(input, s.name)), id ? "Reserva cambiada" : "Reserva guardada");
}
export async function markReserva(id: string, status: "confirmed" | "noshow" | "cancelled"): Promise<Res> {
  await guardAction("mesas", "cobrar");
  return done(() => setReservaStatus(id, status), "Listo");
}
export async function assignTables(id: string, tables: string[]): Promise<Res> {
  await guardAction("mesas", "cobrar");
  return done(() => setReservaTables(id, tables.map(String).slice(0, 20)), "Mesas guardadas");
}
export async function seenReservas(ids: string[]) {
  await guardAction("mesas", "cobrar");
  await markReservasSeen(ids.map(String).slice(0, 200));
}

/** The guests are here: opens the bill of their tables, with their name and how many they are. */
export async function seatReserva(id: string): Promise<Res> {
  await guardAction("mesas");
  const r = await reservaById(id);
  if (!r || !["pending", "confirmed"].includes(r.status)) return { ok: false, error: "Esta reserva ya no está activa." };
  if (!r.tables.length) return { ok: false, error: "Elige primero la mesa." };
  const busy = await q<{ name: string }>("SELECT dt.name FROM tab_tables tt JOIN tabs t ON t.id=tt.tab_id AND t.status='open' JOIN dining_tables dt ON dt.id=tt.table_id WHERE tt.table_id IN (?)", [r.tables]);
  if (busy.length) return { ok: false, error: `La mesa ${busy.map((b) => b.name).join(", ")} tiene una cuenta abierta. Ciérrala o elige otra mesa.` };
  const storeId = await getStoreId();
  if (!storeId) return { ok: false, error: "No hay local configurado." };
  const tab = randomUUID(), code = Array.from({ length: 4 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join("");
  // Claimed first, so two devices never open two bills for the same guests
  const [claim] = await db().query("UPDATE reservations SET status='seated', tab_id=?, seen_at=COALESCE(seen_at, NOW()) WHERE id=? AND status IN ('pending','confirmed')", [tab, id]);
  if (!(claim as { affectedRows: number }).affectedRows) return { ok: false, error: "Esta reserva ya no está activa." };
  try {
    await db().query("INSERT INTO tabs (id, store_id, code, type, origin, service, menu_id, customer_name, customer_phone, guests) VALUES (?,?,?,'mesa','pos','enMesa',?,?,?,?)",
      [tab, storeId, code, await getDineInMenuId(), r.name, r.phone || null, r.party]);
    for (const t of r.tables) await db().query("INSERT INTO tab_tables (tab_id, table_id) VALUES (?,?)", [tab, t]);
  } catch (e) {
    console.error("seatReserva", (e as Error).message);
    await db().query("UPDATE reservations SET status=?, tab_id=NULL WHERE id=?", [r.status, id]);
    return { ok: false, error: "No se pudo abrir la mesa. Intenta de nuevo." };
  }
  redirect(`/cuenta/${tab}`);
}

export async function closeDay(day: string, from: number | null, to: number | null, reason: string): Promise<Res> {
  await guardAction("mesas", "cobrar");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { ok: false, error: "Elige el día." };
  if (from != null && !(Number(to) > from)) return { ok: false, error: "La hora de término debe ser después de la de inicio." };
  return done(() => addBlock(day, from, to, String(reason)), "Reservas cerradas");
}
export async function openDay(blockId: string): Promise<Res> {
  await guardAction("mesas", "cobrar");
  return done(() => removeBlock(String(blockId)), "Reservas abiertas");
}
export async function saveReservaRules(c: ReservaConfig): Promise<Res> {
  await guardAction("ajustes");
  return done(() => saveReservaConfig(c), "Reglas guardadas");
}
