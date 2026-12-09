"use server";

import { ensureColumns } from "@/lib/migrate";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { timingSafeEqual } from "node:crypto";
import mysql from "mysql2/promise";
import { importJusto, parseJsonl } from "@/lib/justo-import.mjs";
import { importMenuCopy, parseMenuFile } from "@/lib/menu-copy";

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
    await ensureColumns(db);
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
  // The Justo import is only for the first setup: after that the menu is managed in the app (owner's decision).
  try {
    const c = await connect();
    try {
      const [rows] = await c.query("SELECT COUNT(*) AS n FROM products") as unknown as [{ n: number }[]];
      if (Number(rows[0]?.n) > 0) return { ok: false, log: "El menú ya fue importado. Desde ahora el menú se edita solo en la app (Menú), y no se vuelve a importar desde Justo." };
    } finally { await c.end(); }
  } catch { /* tables not created yet: let the import below report it */ }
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

/** Loads a menu copied from another restaurant's app (Menú → Copiar menú). Only into an empty menu. */
export async function importMenuFile(_: SetupState, formData: FormData): Promise<SetupState> {
  const err = checkKey(formData);
  if (err) return { ok: false, log: err };
  const f = formData.get("file");
  if (!(f instanceof File) || !f.size) return { ok: false, log: "Elige el archivo del menú (.json)." };
  let file;
  try { file = parseMenuFile(await f.text()); } catch (e) { return { ok: false, log: (e as Error).message }; }
  const db = await connect();
  try {
    await ensureColumns(db);
    const [rows] = await db.query("SELECT COUNT(*) AS n FROM products") as unknown as [{ n: number }[]];
    if (Number(rows[0]?.n) > 0) return { ok: false, log: "Esta app ya tiene un menú. La copia solo se puede cargar en una app nueva, con el menú vacío." };
    const log = await importMenuCopy(db, file);
    return { ok: true, log: [`Menú copiado desde ${file.from}:`, ...log].join("\n") };
  } catch (e) {
    return { ok: false, log: `Error: ${(e as Error).message}. Primero usa "Crear tablas".` };
  } finally {
    await db.end();
  }
}
