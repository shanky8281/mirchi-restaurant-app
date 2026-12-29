import "server-only";
import { randomUUID } from "node:crypto";
import type { PoolConnection } from "mysql2/promise";
import { q } from "./pos";

/** One customer, as the Clientes page shows it. */
export type CustomerRow = {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  source: string;
  orders_count: number;
  total_spent: number;
  last_order_at: string | null;
  created_at: string;
  addresses: number;
  address: string | null; // most recent address
};

export async function listCustomers(search = "", limit = 500) {
  const where: string[] = [];
  const params: unknown[] = [];
  for (const word of search.trim().split(/\s+/).filter(Boolean).slice(0, 5)) {
    where.push("(c.name LIKE ? OR c.email LIKE ? OR c.phone LIKE ?)");
    const like = `%${word}%`;
    params.push(like, like, like);
  }
  const rows = await q<CustomerRow & { last_order_at: Date | null; created_at: Date }>(
    `SELECT c.id, c.name, c.email, c.phone, c.source, c.orders_count, c.total_spent, c.last_order_at, c.created_at,
       (SELECT COUNT(*) FROM customer_addresses a WHERE a.customer_id = c.id) AS addresses,
       (SELECT CONCAT_WS(', ', a.street, a.extra, a.locality) FROM customer_addresses a WHERE a.customer_id = c.id
          ORDER BY a.last_used_at DESC LIMIT 1) AS address
     FROM customers c ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
     ORDER BY GREATEST(COALESCE(c.last_order_at, c.created_at), IF(c.source='justo', COALESCE(c.last_login_at, 0), GREATEST(c.created_at, COALESCE(c.last_login_at, 0)))) DESC LIMIT ${Number(limit) || 500}`, params);
  const [{ total }] = await q<{ total: number }>("SELECT COUNT(*) AS total FROM customers");
  return {
    total: Number(total),
    rows: rows.map((r) => ({
      ...r, orders_count: Number(r.orders_count), total_spent: Number(r.total_spent), addresses: Number(r.addresses),
      last_order_at: r.last_order_at ? new Date(r.last_order_at).toISOString() : null, created_at: new Date(r.created_at).toISOString(),
    })),
  };
}

/** The file made from Justo's customer list (CRM clients + web store buyers), format "justo-customers-v1". */
export type JustoCustomerFile = {
  format: string;
  customers: {
    name: string | null; email: string | null; phone: string | null;
    justo_client_id: string | null; justo_user_id: string | null;
    orders_count: number; total_spent: number;
    first_order_at: string | null; last_order_at: string | null; last_login_at: string | null; created_at: string | null;
    marketing_ok: boolean;
    addresses: { street: string; extra: string | null; locality: string | null; region: string | null; lat: number | null; lng: number | null; comment: string | null; last_used_at: string | null }[];
  }[];
};

export type CustomerImportResult = { ok: boolean; created: number; updated: number; addresses: number; skipped: number; error?: string };

const cut = (s: string | null | undefined, n: number) => (s ? String(s).trim().slice(0, n) || null : null);
const when = (s: string | null | undefined) => {
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
};
const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();

/**
 * Adds Justo's customers to the customers table. Safe to run again: a customer is matched by Justo id, then email,
 * then phone, and only empty fields are filled in (never overwrites what Google login or the web store saved).
 * Order counts and totals keep the larger value. Addresses already saved are not added twice.
 */
export async function importJustoCustomers(conn: PoolConnection, file: JustoCustomerFile): Promise<CustomerImportResult> {
  const res: CustomerImportResult = { ok: true, created: 0, updated: 0, addresses: 0, skipped: 0 };
  if (file?.format !== "justo-customers-v1" || !Array.isArray(file.customers)) {
    return { ...res, ok: false, error: "Este archivo no es la lista de clientes de Justo (clientes-justo.json)." };
  }
  type Existing = { id: string; email: string | null; phone: string | null; justo_client_id: string | null };
  const [rows] = await conn.query("SELECT id, email, phone, justo_client_id FROM customers") as unknown as [Existing[]];
  const byJusto = new Map<string, Existing>(), byEmail = new Map<string, Existing>(), byPhone = new Map<string, Existing>();
  const index = (c: Existing) => {
    if (c.justo_client_id) byJusto.set(c.justo_client_id, c);
    if (c.email) byEmail.set(norm(c.email), c);
    if (c.phone) byPhone.set(c.phone.replace(/\s/g, ""), c);
  };
  rows.forEach(index);
  const [addrRows] = await conn.query("SELECT customer_id, street, extra FROM customer_addresses") as unknown as [{ customer_id: string; street: string | null; extra: string | null }[]];
  const addrKey = (id: string, street: string | null, extra: string | null) => `${id}|${norm(street)}|${norm(extra)}`;
  const haveAddr = new Set(addrRows.map((a) => addrKey(a.customer_id, a.street, a.extra)));

  await conn.beginTransaction();
  try {
    for (const c of file.customers) {
      const email = cut(norm(c.email), 255), phone = cut((c.phone ?? "").replace(/\s/g, ""), 40), justoId = cut(c.justo_client_id, 64);
      if (!email && !phone) { res.skipped++; continue; }
      let found = (justoId && byJusto.get(justoId)) || (email && byEmail.get(email)) || (phone && byPhone.get(phone)) || null;
      // Another customer may already use this email or Justo id (unique): then don't write it again
      const safeEmail = email && (!byEmail.has(email) || byEmail.get(email) === found) ? email : null;
      const safeJusto = justoId && (!byJusto.has(justoId) || byJusto.get(justoId) === found) ? justoId : null;
      const values = [cut(c.name, 255), safeEmail, phone, safeJusto, cut(c.justo_user_id, 64), Math.max(0, Number(c.orders_count) || 0),
        Math.max(0, Math.round(Number(c.total_spent) || 0)), when(c.first_order_at), when(c.last_order_at), when(c.last_login_at), c.marketing_ok === false ? 0 : 1];
      if (found) {
        await conn.query(
          `UPDATE customers SET name = COALESCE(name, ?), email = COALESCE(email, ?), phone = COALESCE(phone, ?),
             justo_client_id = COALESCE(justo_client_id, ?), justo_user_id = COALESCE(justo_user_id, ?),
             orders_count = GREATEST(orders_count, ?), total_spent = GREATEST(total_spent, ?),
             first_order_at = CASE WHEN first_order_at IS NULL OR first_order_at > ? THEN COALESCE(?, first_order_at) ELSE first_order_at END,
             last_order_at = CASE WHEN last_order_at IS NULL OR last_order_at < ? THEN COALESCE(?, last_order_at) ELSE last_order_at END,
             last_login_at = COALESCE(last_login_at, ?), marketing_ok = LEAST(marketing_ok, ?), updated_at = NOW()
           WHERE id = ?`,
          [...values.slice(0, 7), values[7], values[7], values[8], values[8], values[9], values[10], found.id]);
        res.updated++;
      } else {
        const id = randomUUID();
        await conn.query(
          `INSERT INTO customers (id, name, email, phone, justo_client_id, justo_user_id, orders_count, total_spent,
             first_order_at, last_order_at, last_login_at, marketing_ok, source, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'justo', COALESCE(?, NOW()))`,
          [id, ...values, when(c.created_at)]);
        found = { id, email: safeEmail, phone, justo_client_id: safeJusto };
        res.created++;
      }
      index(found);
      for (const a of c.addresses ?? []) {
        const street = cut(a.street, 255), extra = cut(a.extra, 255);
        if (!street || haveAddr.has(addrKey(found.id, street, extra))) continue;
        haveAddr.add(addrKey(found.id, street, extra));
        await conn.query(
          `INSERT INTO customer_addresses (id, customer_id, street, extra, locality, region, lat, lng, comment, last_used_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [randomUUID(), found.id, street, extra, cut(a.locality, 100), cut(a.region, 100),
            Number.isFinite(a.lat) ? a.lat : null, Number.isFinite(a.lng) ? a.lng : null, cut(a.comment, 500), when(a.last_used_at)]);
        res.addresses++;
      }
    }
    await conn.commit();
    return res;
  } catch (e) {
    await conn.rollback();
    return { ok: false, created: 0, updated: 0, addresses: 0, skipped: 0, error: (e as Error).message || "No se pudo importar." };
  }
}
