import "server-only";
import { db, getSetting, q } from "./pos";
import { getDb } from "./db";
import { ensureColumnsOnce } from "./migrate";
import { cleanSource, isPaid, sourceLabel, type AdSource } from "./ad-source";

/** Ids of the Google and Meta tags (Marketing → Anuncios). They are public: anyone can see them in the page. */
export type AdIds = { ga: string; aw: string; awLabel: string; pixel: string };
const KEYS = { ga: "ads_ga_id", aw: "ads_aw_id", awLabel: "ads_aw_label", pixel: "ads_pixel_id" } as const;
// The ids are written into a script, so nothing else is ever accepted
const SHAPE: Record<keyof AdIds, RegExp> = { ga: /^G-[A-Z0-9]{4,20}$/, aw: /^AW-\d{6,15}$/, awLabel: /^[A-Za-z0-9_-]{5,60}$/, pixel: /^\d{8,20}$/ };
const HELP: Record<keyof AdIds, string> = {
  ga: "El ID de Google Analytics empieza con G-", aw: "El ID de conversión de Google Ads empieza con AW- y sigue con números",
  awLabel: "Revisa la etiqueta de conversión de Google Ads", pixel: "El ID del píxel de Meta son solo números",
};
const FIELDS = Object.keys(KEYS) as (keyof AdIds)[];

export async function getAdIds(): Promise<AdIds> {
  const v = await Promise.all(FIELDS.map((f) => getSetting(KEYS[f])));
  return Object.fromEntries(FIELDS.map((f, i) => [f, SHAPE[f].test(v[i] ?? "") ? v[i] : ""])) as AdIds;
}
export const hasTags = (i: AdIds) => !!(i.ga || i.aw || i.pixel);

/** Checks the ids typed by the staff. Returns the settings to save, or what is wrong. */
export function checkAdIds(input: AdIds): { save: [key: string, value: string][] } | { error: string } {
  const v = Object.fromEntries(FIELDS.map((f) => [f, String(input[f] ?? "").trim()])) as AdIds;
  // Google shows the conversion as AW-123/label
  const both = v.aw.match(/^(AW-\d+)\/(.+)$/);
  if (both) { v.aw = both[1]; v.awLabel = both[2]; }
  for (const f of FIELDS) if (v[f] && !SHAPE[f].test(v[f])) return { error: `${HELP[f]}.` };
  if (!!v.aw !== !!v.awLabel) return { error: "Google Ads necesita el ID (AW-…) y la etiqueta de conversión." };
  return { save: FIELDS.map((f) => [KEYS[f], v[f]]) };
}

/** Saves on the order where its customer came from. Never stops an order. */
export async function saveOrderSource(tabId: string, raw: unknown) {
  const s = cleanSource(raw);
  if (!s) return;
  try {
    await ensureColumnsOnce(getDb()!);
    await db().query("UPDATE tabs SET ad_data=? WHERE id=?", [JSON.stringify(s), tabId]);
  } catch (e) { console.error("saveOrderSource", e); }
}

export type SourceRow = { key: string; label: string; paid: boolean; campaign: string; content: string; orders: number; sales: number };

/** Web orders of a period by where the customer came from. Sales = dishes, without the delivery fee. */
export async function ordersBySource(from: Date, to: Date): Promise<SourceRow[]> {
  const rows = await q<{ ad_data: string | null; sales: number }>(`
    SELECT t.ad_data, COALESCE(t.channel_total,0) - COALESCE((SELECT SUM(i.quantity*i.unit_price) FROM tab_items i
        WHERE i.tab_id=t.id AND i.product_id IS NULL AND i.voided_at IS NULL AND i.name IN ('Uber Delivery','Despacho')),0) AS sales
      FROM tabs t
     WHERE t.channel='web' AND t.status<>'voided' AND (t.channel_state IS NULL OR t.channel_state NOT IN ('rejected','cancelled'))
       AND (t.pay_status IS NULL OR t.pay_status='approved') AND t.opened_at>=? AND t.opened_at<?`, [from, to]);
  const out = new Map<string, SourceRow>();
  for (const r of rows) {
    let s: AdSource | null = null;
    try { s = cleanSource(JSON.parse(r.ad_data ?? "null")); } catch { /* shown as unknown */ }
    const key = s ? JSON.stringify([s.source, s.medium, s.campaign, s.content]) : "";
    const row = out.get(key) ?? { key, label: sourceLabel(s), paid: !!s && isPaid(s), campaign: s?.campaign ?? "", content: s?.content ?? "", orders: 0, sales: 0 };
    row.orders++; row.sales += Number(r.sales);
    out.set(key, row);
  }
  return [...out.values()].sort((a, b) => Number(b.paid) - Number(a.paid) || b.sales - a.sales);
}
