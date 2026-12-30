import "server-only";
import { db, q } from "./pos";
import { BRAND } from "./brand";
import { ensureColumnsOnce } from "./migrate";
import type { Feedback, GuestInfo } from "./guest-rules";

/** The address inside the printed QR codes. Never change it: codes already on the tables would stop working. */
export const GUEST_URL = `https://${BRAND.domain}/qr`;
export const tableUrl = (table: string) => `${GUEST_URL}?mesa=${encodeURIComponent(table)}`;

const KEYS = ["guest_wifi_name", "guest_wifi_password", "guest_review_url"];

export async function getGuestInfo(): Promise<GuestInfo> {
  const rows = await q<{ k: string; v: string }>("SELECT k, v FROM settings WHERE k IN (?)", [KEYS]);
  const v = Object.fromEntries(rows.map((r) => [r.k, r.v])) as Record<string, string | undefined>;
  return { wifiName: v.guest_wifi_name ?? "", wifiPassword: v.guest_wifi_password ?? "", reviewUrl: v.guest_review_url ?? "" };
}

/** The table named in the QR code, only if it exists (the address can be typed by anyone). */
export async function realTable(name: unknown): Promise<string | null> {
  if (typeof name !== "string" || !name || name.length > 100) return null;
  return (await q<{ name: string }>("SELECT name FROM dining_tables WHERE name=? AND active=1 LIMIT 1", [name]))[0]?.name ?? null;
}

export const listTables = async () => (await q<{ name: string }>("SELECT name FROM dining_tables WHERE active=1 ORDER BY CAST(name AS UNSIGNED), name")).map((t) => t.name);

export async function addFeedback(rating: number, comment: string | null, table: string | null) {
  await ensureColumnsOnce(db());
  await db().query("INSERT INTO guest_feedback (rating, comment, table_name) VALUES (?, ?, ?)", [rating, comment, table]);
}

export async function listFeedback(): Promise<Feedback[]> {
  await ensureColumnsOnce(db());
  return q<Feedback>("SELECT id, rating, comment, table_name, created_at FROM guest_feedback ORDER BY id DESC LIMIT 50");
}
