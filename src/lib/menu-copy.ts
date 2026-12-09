// Copy the whole menu from one restaurant's app to another's (e.g. Casa Aji → Mirchi):
// export a JSON file in the first app (Menú → Copiar menú), import it in the second one's /setup page.
// Orders, sales, staff and website texts are never copied.
import type mysql from "mysql2/promise";

/** Tables copied, in an order that respects foreign keys. */
export const MENU_TABLES = [
  "stores", "menus", "categories", "products", "product_categories", "product_prices",
  "modifier_groups", "modifier_options", "modifier_option_prices", "product_modifier_groups",
  "sectors", "dining_tables", "payment_methods", "category_schedules",
] as const;

/** Settings that belong to the menu: price list per channel, hidden lists, one-time repairs already applied. */
const SETTING_KEYS = /^(menu_|menus_|dine_in_menu_id$|repair_|tidy_)/;

export type MenuFile = { kind: "menu-copy"; version: 1; from: string; createdAt: string; tables: Record<string, Record<string, unknown>[]>; settings: { k: string; v: string | null }[] };

type Q = Pick<mysql.Connection, "query">;

export async function exportMenu(db: Q, from: string): Promise<MenuFile> {
  const tables: MenuFile["tables"] = {};
  for (const t of MENU_TABLES) {
    const [rows] = await db.query(`SELECT * FROM ${t}`);
    tables[t] = (rows as Record<string, unknown>[]).map((r) => {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(r)) {
        if (k === "created_at") continue; // the new database sets its own
        out[k] = v instanceof Date ? v.toISOString().slice(0, 19).replace("T", " ") : v;
      }
      return out;
    });
  }
  const [s] = await db.query("SELECT k, v FROM settings");
  const settings = (s as { k: string; v: string | null }[]).filter((r) => SETTING_KEYS.test(r.k));
  return { kind: "menu-copy", version: 1, from, createdAt: new Date().toISOString(), tables, settings };
}

/** Columns that exist in the target table: a file from a newer/older version may have more or fewer. */
async function columnsOf(db: Q, table: string): Promise<Set<string>> {
  const [rows] = await db.query("SELECT COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?", [table]);
  return new Set((rows as { c: string }[]).map((r) => r.c));
}

export function parseMenuFile(text: string): MenuFile {
  const f = JSON.parse(text) as MenuFile;
  if (f?.kind !== "menu-copy" || f.version !== 1 || typeof f.tables !== "object") throw new Error("Este archivo no es una copia de menú de la app.");
  return f;
}

/** Inserts the copied menu into an empty database. Returns a summary per table. */
export async function importMenuCopy(db: mysql.Connection, file: MenuFile): Promise<string[]> {
  const log: string[] = [];
  await db.query("SET FOREIGN_KEY_CHECKS=0"); // categories point at parent categories in the same table
  await db.beginTransaction();
  try {
    for (const t of MENU_TABLES) {
      const rows = file.tables[t] ?? [];
      if (!rows.length) { log.push(`${t}: 0`); continue; }
      const have = await columnsOf(db, t);
      const cols = Object.keys(rows[0]).filter((c) => have.has(c));
      const sql = `INSERT IGNORE INTO ${t} (${cols.map((c) => `\`${c}\``).join(",")}) VALUES ?`;
      const values = rows.map((r) => cols.map((c) => {
        const v = r[c];
        return v !== null && typeof v === "object" ? JSON.stringify(v) : v;
      }));
      for (let i = 0; i < values.length; i += 500) await db.query(sql, [values.slice(i, i + 500)]);
      log.push(`${t}: ${rows.length}`);
    }
    for (const s of file.settings ?? []) await db.query("REPLACE INTO settings (k, v) VALUES (?, ?)", [s.k, s.v]);
    log.push(`ajustes del menú: ${(file.settings ?? []).length}`);
    await db.commit();
  } catch (e) {
    await db.rollback();
    throw e;
  } finally {
    await db.query("SET FOREIGN_KEY_CHECKS=1");
  }
  return log;
}
