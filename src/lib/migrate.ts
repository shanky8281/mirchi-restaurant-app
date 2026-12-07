import "server-only";
import type { Pool, Connection } from "mysql2/promise";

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
];

export async function ensureColumns(db: Pool | Connection) {
  for (const [table, column, ddl] of EXTRA_COLUMNS) {
    const [cols] = await db.query("SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME=?", [table, column]);
    if (!(cols as unknown[]).length) await db.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
  }
}

let once: Promise<void> | null = null;
/** Runs ensureColumns once per server process (after an update, no need to click "Crear tablas"). */
export function ensureColumnsOnce(db: Pool) {
  once ??= ensureColumns(db).catch((e) => { once = null; throw e; });
  return once;
}
