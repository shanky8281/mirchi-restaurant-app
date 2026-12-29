"use server";

import { refresh } from "next/cache";
import { db } from "@/lib/pos";
import { ensureColumnsOnce } from "@/lib/migrate";
import { importJustoCustomers, type CustomerImportResult, type JustoCustomerFile } from "@/lib/customer-import";
import { guardAction } from "@/lib/auth";

/** Clientes → Importar de Justo: reads the clientes-justo.json file and adds the customers to this app's database. */
export async function importCustomersFile(form: FormData): Promise<CustomerImportResult> {
  await guardAction("clientes");
  const fail = (error: string): CustomerImportResult => ({ ok: false, created: 0, updated: 0, addresses: 0, skipped: 0, error });
  const file = form.get("file");
  if (!(file instanceof File) || !file.size) return fail("Elige el archivo clientes-justo.json.");
  if (file.size > 30 * 1024 * 1024) return fail("El archivo es demasiado grande.");
  let data: JustoCustomerFile;
  try {
    data = JSON.parse(await file.text());
  } catch {
    return fail("No se pudo leer el archivo. Sube clientes-justo.json tal como lo descargaste.");
  }
  const pool = db();
  await ensureColumnsOnce(pool);
  const conn = await pool.getConnection();
  try {
    const res = await importJustoCustomers(conn, data);
    if (res.ok) refresh();
    return res;
  } finally {
    conn.release();
  }
}
