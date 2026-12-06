"use server";

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { timingSafeEqual } from "node:crypto";
import mysql from "mysql2/promise";
import { importJusto, parseJsonl } from "@/lib/justo-import.mjs";

export type SetupState = { ok: boolean; log: string } | null;

function checkKey(formData: FormData): string | null {
  const expected = process.env.SETUP_KEY;
  if (!expected) return "La configuración está desactivada: falta la variable SETUP_KEY.";
  const given = String(formData.get("key") ?? "");
  const a = Buffer.from(given), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return "Clave incorrecta.";
  if (!process.env.DATABASE_URL) return "Falta la variable DATABASE_URL.";
  return null;
}

async function connect() {
  return mysql.createConnection({ uri: process.env.DATABASE_URL!, charset: "utf8mb4", multipleStatements: true });
}

export async function createTables(_: SetupState, formData: FormData): Promise<SetupState> {
  const err = checkKey(formData);
  if (err) return { ok: false, log: err };
  const db = await connect();
  try {
    const sql = await readFile(join(process.cwd(), "db", "schema.sql"), "utf8");
    await db.query(sql);
    // Upgrades for databases created by earlier versions
    for (const [table, column, ddl] of [
      ["products", "local_edit", "TINYINT(1) DEFAULT 0"],
      ["categories", "local_edit", "TINYINT(1) DEFAULT 0"],
    ]) {
      const [cols] = await db.query("SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME=?", [table, column]);
      if (!(cols as unknown[]).length) await db.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
    }
    // Promo price lists are not used by the restaurant: remove them (and their prices)
    // Bills opened with a promo list keep their item prices; they just stop pointing at the list.
    await db.query("UPDATE tabs SET menu_id = NULL WHERE menu_id IN (SELECT id FROM (SELECT id FROM menus WHERE name LIKE '%promo%') x)");
    await db.query("DELETE FROM menus WHERE name LIKE '%promo%'");
    const [rows] = await db.query("SHOW TABLES");
    return { ok: true, log: `Listo. La base de datos tiene ${(rows as unknown[]).length} tablas.` };
  } catch (e) {
    return { ok: false, log: `Error: ${(e as Error).message}` };
  } finally {
    await db.end();
  }
}

export async function importMenu(_: SetupState, formData: FormData): Promise<SetupState> {
  const err = checkKey(formData);
  if (err) return { ok: false, log: err };
  let urls: Record<string, string>;
  try {
    urls = JSON.parse(await readFile(join(process.cwd(), "data", "justo-urls.json"), "utf8"));
  } catch {
    return { ok: false, log: "No se encontró data/justo-urls.json con los enlaces de exportación de Justo." };
  }
  const lines: string[] = [];
  const db = await connect();
  try {
    await importJusto(
      db,
      async (collection: string) => {
        const url = urls[collection];
        if (!url) { lines.push(`(sin enlace para ${collection})`); return []; }
        const res = await fetch(url);
        if (!res.ok) throw new Error(`No se pudo descargar ${collection} de Justo (HTTP ${res.status}). Los enlaces vencen a los 7 días.`);
        return parseJsonl(await res.text());
      },
      (m: string) => lines.push(m),
    );
    return { ok: true, log: lines.join("\n") };
  } catch (e) {
    lines.push(`Error: ${(e as Error).message}`);
    return { ok: false, log: lines.join("\n") };
  } finally {
    await db.end();
  }
}
