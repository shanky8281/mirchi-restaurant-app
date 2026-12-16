// Photos live in the app's own database (table site_images, served at /img/<id>), never on Justo or other sites.
// Dishes and categories imported from Justo pointed at Justo's servers: copy each photo once and repoint it.
import { randomUUID } from "node:crypto";
import type { Pool, Connection } from "mysql2/promise";

const TYPES = /^image\/(jpeg|png|webp|gif|avif)$/;
const MAX = 6 * 1024 * 1024;

/** Downloads one external photo and stores it. Returns the local address (/img/<id>), or null if it could not be saved. */
export async function saveRemoteImage(db: Pool | Connection, url: string): Promise<string | null> {
  if (!/^https?:\/\//i.test(url)) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(20000), redirect: "follow" });
    if (!res.ok) return null;
    const mime = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (!TYPES.test(mime)) return null;
    const data = Buffer.from(await res.arrayBuffer());
    if (!data.length || data.length > MAX) return null;
    const id = randomUUID();
    await db.query("INSERT INTO site_images (id, mime, data) VALUES (?,?,?)", [id, mime, data]);
    return `/img/${id}`;
  } catch {
    return null;
  }
}

let running: Promise<{ done: number; failed: number }> | null = null;

/** Copies every external dish/category photo into the database. Safe to run again: only rows still pointing outside are touched.
 *  The same address is downloaded only once even when several dishes share it. */
export function localizeImages(db: Pool | Connection) {
  running ??= (async () => {
    let done = 0, failed = 0;
    const cache = new Map<string, Promise<string | null>>();
    for (const table of ["products", "categories"] as const) {
      const [rows] = await db.query(`SELECT id, image_url AS url FROM ${table} WHERE image_url LIKE 'http%'`) as unknown as [{ id: string; url: string }[]];
      // A few at a time, so the server and the hosting are not flooded
      for (let i = 0; i < rows.length; i += 4) {
        await Promise.all(rows.slice(i, i + 4).map(async (r) => {
          if (!cache.has(r.url)) cache.set(r.url, saveRemoteImage(db, r.url));
          const local = await cache.get(r.url);
          if (local) { await db.query(`UPDATE ${table} SET image_url=? WHERE id=?`, [local, r.id]); done++; } else failed++;
        }));
      }
    }
    await db.query("INSERT INTO settings (k, v) VALUES ('images_localized_at', ?) ON DUPLICATE KEY UPDATE v=VALUES(v)", [`${new Date().toISOString()} ok=${done} fail=${failed}`]);
    return { done, failed };
  })().finally(() => { running = null; });
  return running;
}
