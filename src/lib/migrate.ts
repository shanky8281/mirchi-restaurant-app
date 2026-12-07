import "server-only";
import { randomUUID } from "node:crypto";
import type { Pool, Connection } from "mysql2/promise";
import snapshot from "./justo-options-snapshot.json";
import { cleanOptionName } from "./modifiers";

/** Columns added after the first release. Each is added only if missing, so this is safe to run any time. */
export const EXTRA_COLUMNS: [table: string, column: string, ddl: string][] = [
  ["products", "local_edit", "TINYINT(1) DEFAULT 0"],
  ["categories", "local_edit", "TINYINT(1) DEFAULT 0"],
  ["tabs", "channel_total", "INT NULL"],
  ["tabs", "channel_data", "MEDIUMTEXT NULL"],
  ["tabs", "state_changed_at", "TIMESTAMP NULL"],
  ["modifier_groups", "local_edit", "TINYINT(1) DEFAULT 0"],
  ["modifier_groups", "active", "TINYINT(1) DEFAULT 1"],
  ["modifier_options", "local_edit", "TINYINT(1) DEFAULT 0"],
  ["modifier_options", "active", "TINYINT(1) DEFAULT 1"],
  ["tab_item_modifiers", "group_name", "VARCHAR(255) NULL"],
  ["tabs", "pay_status", "VARCHAR(20) NULL"],
  ["tabs", "pay_request_id", "VARCHAR(40) NULL"],
  ["tabs", "pay_url", "VARCHAR(500) NULL"],
  ["tab_item_modifiers", "group_sort", "INT NULL"],
];

/** Tables added after the first release. */
const EXTRA_TABLES = [
  `CREATE TABLE IF NOT EXISTS site_images (
    id CHAR(36) PRIMARY KEY,
    mime VARCHAR(50) NOT NULL,
    data MEDIUMBLOB NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
];

export async function ensureColumns(db: Pool | Connection) {
  for (const sql of EXTRA_TABLES) await db.query(sql);
  for (const [table, column, ddl] of EXTRA_COLUMNS) {
    const [cols] = await db.query("SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME=?", [table, column]);
    if (!(cols as unknown[]).length) await db.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
  }
}

type Snap = { g: string; o: { id: string; n: string; m: number; p: [menu: string, price: number, available: number][] }[] }[];

/**
 * One-time repair (2026-12-07): the first Justo import stored an option shared by several groups only once,
 * so groups like "Gohan 1" showed no choices. Justo is no longer imported, so the choices come from a
 * snapshot of Justo's groups taken that day. Groups edited in the app are left alone. Runs once.
 */
export async function repairSharedOptions(db: Pool | Connection) {
  const [done] = await db.query("SELECT v FROM settings WHERE k='repair_shared_options_v1'") as unknown as [{ v: string }[]];
  if (done.length) return;
  const rows = async <T>(sql: string, params: unknown[] = []) => ((await db.query(sql, params)) as unknown as [T[]])[0];
  const groups = new Map((await rows<{ id: string; justo_id: string; local_edit: number }>(
    "SELECT id, justo_id, local_edit FROM modifier_groups WHERE justo_id IS NOT NULL")).map((g) => [g.justo_id, g]));
  const menus = new Map((await rows<{ id: string; justo_id: string }>("SELECT id, justo_id FROM menus WHERE justo_id IS NOT NULL")).map((m) => [m.justo_id, m.id]));
  const options = await rows<{ id: string; justo_id: string; group_id: string }>("SELECT id, justo_id, group_id FROM modifier_options WHERE justo_id IS NOT NULL");
  const byKey = new Map(options.map((o) => [o.justo_id, o]));
  const used = new Set<string>();
  for (const sg of snapshot as Snap) {
    const g = groups.get(sg.g);
    if (!g || g.local_edit) continue;
    for (let i = 0; i < sg.o.length; i++) {
      const o = sg.o[i], key = `${sg.g}:${o.id}`;
      if (byKey.has(key)) { used.add(byKey.get(key)!.id); continue; }
      const old = byKey.get(o.id);
      if (old && old.group_id === g.id && !used.has(old.id)) {
        // The old row already belongs to this group: keep it (old bills keep pointing at it).
        await db.query("UPDATE modifier_options SET justo_id=? WHERE id=?", [key, old.id]);
        used.add(old.id);
        continue;
      }
      const id = randomUUID();
      await db.query("INSERT INTO modifier_options (id, justo_id, group_id, name, max_qty, sort_index, active) VALUES (?,?,?,?,?,?,1)",
        [id, key, g.id, o.n, o.m || 1, i]);
      used.add(id);
      for (const [menu, price, available] of o.p) {
        const menuId = menus.get(menu);
        if (menuId) await db.query("INSERT IGNORE INTO modifier_option_prices (option_id, menu_id, price, available) VALUES (?,?,?,?)", [id, menuId, price ?? 0, available]);
      }
    }
  }
  // Old rows that moved to another group are hidden (not deleted, old bills may point at them).
  await db.query("UPDATE modifier_options SET active=0 WHERE justo_id IS NOT NULL AND justo_id NOT LIKE '%:%' AND local_edit=0");
  await db.query("INSERT INTO settings (k, v) VALUES ('repair_shared_options_v1', NOW())");
}

/** One-time tidy-up (2026-12-07): "Palta 2nd Gohan" → "Palta"; the group already says which Gohan. */
export async function tidyOptionNames(db: Pool | Connection) {
  const [done] = await db.query("SELECT v FROM settings WHERE k='tidy_option_names_v1'") as unknown as [{ v: string }[]];
  if (done.length) return;
  const [opts] = await db.query("SELECT id, name FROM modifier_options WHERE local_edit=0 AND name REGEXP '[0-9] *(st|nd|rd|th) +gohan *$'") as unknown as [{ id: string; name: string }[]];
  for (const o of opts) await db.query("UPDATE modifier_options SET name=? WHERE id=?", [cleanOptionName(o.name), o.id]);
  await db.query("INSERT INTO settings (k, v) VALUES ('tidy_option_names_v1', NOW())");
}

let once: Promise<void> | null = null;
/** Runs ensureColumns once per server process (after an update, no need to click "Crear tablas"). */
export function ensureColumnsOnce(db: Pool) {
  once ??= ensureColumns(db).then(() => repairSharedOptions(db)).then(() => tidyOptionNames(db)).catch((e) => { once = null; throw e; });
  return once;
}
