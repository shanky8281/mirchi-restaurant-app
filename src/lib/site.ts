import "server-only";
import { q } from "./pos";

/** Texts of the public website (casaji.cl), edited in Pedidos → Integraciones → Tienda web. */
export type SiteInfo = { tagline: string; about: string; hours: string; phone: string; whatsapp: string; instagram: string; address: string };
export const SITE_KEYS = ["site_tagline", "site_about", "site_hours", "site_phone", "site_whatsapp", "site_instagram", "web_address"] as const;

export async function getSiteInfo(): Promise<SiteInfo> {
  const rows = await q<{ k: string; v: string }>("SELECT k, v FROM settings WHERE k IN (?)", [SITE_KEYS]);
  const v = Object.fromEntries(rows.map((r) => [r.k, r.v])) as Record<string, string | undefined>;
  return {
    tagline: v.site_tagline ?? "Sabores que se comparten",
    about: v.site_about ?? "",
    hours: v.site_hours ?? "",
    phone: v.site_phone ?? "",
    whatsapp: v.site_whatsapp ?? "",
    instagram: v.site_instagram ?? "",
    address: v.web_address ?? "",
  };
}
