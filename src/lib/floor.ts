import "server-only";
import { db, getSetting, getStoreId, q } from "./pos";
import type { RowDataPacket } from "mysql2";
import { chileYmd } from "./time";
import { cleanRoom, clamp, ROOM, SEATS, STYLES, type FloorDesign, type Room } from "./floor-rules";

const KEY = "floor_design";
/** Tables that have no sector are drawn in one of their own. */
export const NO_SECTOR = "none";

export async function getFloorDesign(): Promise<FloorDesign | null> {
  const v = await getSetting(KEY);
  try { return v ? JSON.parse(v) as FloorDesign : null; } catch { return null; }
}

export type EditorTable = { id: string; name: string; seats: number; /** Has an open cuenta: cannot be removed. */ busy: boolean };
export type EditorSector = { id: string; name: string; tables: EditorTable[] };

export async function floorForEditor(): Promise<EditorSector[]> {
  const [sectors, tables] = await Promise.all([
    q<{ id: string; name: string }>("SELECT id, name FROM sectors ORDER BY sort_index, name"),
    q<{ id: string; name: string; sector_id: string | null; seats: number; busy: number }>(`SELECT dt.id, dt.name, dt.sector_id, dt.max_capacity AS seats,
      EXISTS(SELECT 1 FROM tab_tables tt JOIN tabs t ON t.id=tt.tab_id AND t.status='open' WHERE tt.table_id=dt.id) AS busy
      FROM dining_tables dt WHERE dt.active=1 ORDER BY CAST(dt.name AS UNSIGNED), dt.name`),
  ]);
  const of = (id: string | null) => tables.filter((t) => (t.sector_id ?? null) === id).map((t) => ({ id: t.id, name: t.name, seats: Number(t.seats) || 4, busy: !!Number(t.busy) }));
  const out = sectors.map((s) => ({ id: s.id, name: s.name, tables: of(s.id) }));
  const loose = of(null);
  if (loose.length || !out.length) out.unshift({ id: NO_SECTOR, name: "Salón", tables: loose });
  return out;
}

export type FloorSave = {
  /** The version the person started from. */ at: number; style: string;
  /** Tables the person had on the screen: only these can be removed. */ known: string[];
  sectors: { id: string; name: string; room: Room; tables: { id: string; name: string; seats: number }[] }[];
};
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Saves the drawing together with the tables: numbers, seats, new ones and removed ones. */
export async function saveFloor(input: FloorSave): Promise<void> {
  const all = input.sectors.flatMap((s) => s.tables);
  if (!input.sectors.length || input.sectors.length > 20 || all.length > 300) throw new Error("El plano no es válido.");
  const seen = new Map<string, string>();
  for (const t of all) {
    t.name = String(t.name).trim().slice(0, 20);
    if (!UUID.test(t.id)) throw new Error("El plano no es válido.");
    if (!t.name) throw new Error("Hay una mesa sin número.");
    const same = t.name.toLocaleLowerCase("es");
    if (seen.has(same)) throw new Error(`Hay dos mesas con el número ${t.name}.`);
    seen.set(same, t.id);
    t.seats = clamp(Math.round(Number(t.seats) || 1), SEATS.min, SEATS.max);
  }
  if (new Set(all.map((t) => t.id)).size !== all.length) throw new Error("El plano no es válido.");
  for (const s of input.sectors) {
    s.name = String(s.name).trim().slice(0, 60);
    if (!s.name) throw new Error("Hay un sector sin nombre.");
    if (s.id === NO_SECTOR) s.id = crypto.randomUUID();
    if (!UUID.test(s.id)) throw new Error("El plano no es válido.");
  }
  const storeId = await getStoreId();
  const c = await db().getConnection();
  try {
    await c.beginTransaction();
    const rows = async <T,>(sql: string, p: unknown[] = []) => (await c.query<(T & RowDataPacket)[]>(sql, p))[0];
    // The row has to exist to be locked: two people saving at once go one after the other
    await c.query("INSERT IGNORE INTO settings (k, v) VALUES (?, NULL)", [KEY]);
    const [old] = await rows<{ v: string | null }>("SELECT v FROM settings WHERE k=? FOR UPDATE", [KEY]);
    if (((old?.v ? (JSON.parse(old.v) as FloorDesign).at : 0) || 0) !== input.at) throw new Error("Otra persona cambió el plano mientras lo editabas. Vuelve a abrirlo para no borrar su trabajo.");

    const ids = new Set(all.map((t) => t.id));
    const known = input.known.filter((id) => UUID.test(id)), gone = known.filter((id) => !ids.has(id));
    if (gone.length) {
      const open = await rows<{ name: string }>("SELECT DISTINCT dt.name FROM dining_tables dt JOIN tab_tables tt ON tt.table_id=dt.id JOIN tabs t ON t.id=tt.tab_id AND t.status='open' WHERE dt.id IN (?)", [gone]);
      if (open.length) throw new Error(`La mesa ${open.map((o) => o.name).join(", ")} tiene una cuenta abierta: ciérrala antes de quitarla.`);
      const booked = await rows<{ table_ids: string }>("SELECT table_ids FROM reservations WHERE day>=? AND status IN ('pending','confirmed') AND table_ids<>''", [chileYmd()]);
      const hit = gone.filter((id) => booked.some((b) => b.table_ids.includes(id)));
      if (hit.length) {
        const names = await rows<{ name: string }>("SELECT name FROM dining_tables WHERE id IN (?)", [hit]);
        throw new Error(`La mesa ${names.map((n) => n.name).join(", ")} tiene una reserva: cámbiala de mesa en Reservas antes de quitarla.`);
      }
      // Hidden, not deleted: old cuentas and reports still point at it
      await c.query("UPDATE dining_tables SET active=0 WHERE id IN (?)", [gone]);
    }
    for (const [i, s] of input.sectors.entries()) {
      await c.query("INSERT INTO sectors (id, store_id, name, sort_index) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE name=VALUES(name), sort_index=VALUES(sort_index)", [s.id, storeId, s.name, i]);
      for (const t of s.tables) await c.query(
        "INSERT INTO dining_tables (id, store_id, sector_id, name, max_capacity) VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE sector_id=VALUES(sector_id), name=VALUES(name), max_capacity=VALUES(max_capacity), active=1", [t.id, storeId, s.id, t.name, t.seats]);
    }
    // Sectors taken off the plan, unless somebody put a table there meanwhile
    await c.query("DELETE FROM sectors WHERE id NOT IN (?) AND id NOT IN (SELECT sector_id FROM dining_tables WHERE active=1 AND sector_id IS NOT NULL)", [input.sectors.map((s) => s.id)]);

    const design: FloorDesign = {
      at: Date.now(), style: STYLES.find((s) => s.key === input.style)?.key ?? "real",
      rooms: Object.fromEntries(input.sectors.map((s) => {
        const mine = new Set(s.tables.map((t) => t.id));
        const room = cleanRoom({ w: s.room.w ?? ROOM.w, h: s.room.h ?? ROOM.minH, tables: Object.fromEntries(Object.entries(s.room.tables).filter(([id]) => mine.has(id))), decor: s.room.decor });
        return [s.id, room];
      })),
    };
    const v = JSON.stringify(design);
    if (v.length > 60_000) throw new Error("El plano tiene demasiadas piezas.");
    await c.query("UPDATE settings SET v=? WHERE k=?", [v, KEY]);
    await c.commit();
  } catch (e) { await c.rollback(); throw e; } finally { c.release(); }
}
