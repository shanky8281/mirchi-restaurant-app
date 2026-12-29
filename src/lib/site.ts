import "server-only";
import { q } from "./pos";
import { getShopHours } from "./hours";
import { hoursText } from "./hours-rules";
import type { Lang } from "./i18n";

/** A promotion card on the home page (title, short text, photo and a button). */
export type Promo = { title: string; text: string; image: string; button: string; link: string };

/** Texts and photos of the public website (casaji.cl), edited in Pedidos → Integraciones → Tienda web. */
export type SiteInfo = {
  heroTitle: string; tagline: string; heroImage: string; about: string; hours: string;
  /** The hours come from Horario (not typed here). */ hoursAuto?: boolean;
  phone: string; whatsapp: string; instagram: string; facebook: string; tiktok: string; address: string;
  promos: Promo[];
};
export const SITE_KEYS = ["site_hero_title", "site_tagline", "site_hero_image", "site_about", "site_hours", "site_phone", "site_whatsapp",
  "site_instagram", "site_facebook", "site_tiktok", "site_promos", "web_address"] as const;

export async function getSiteInfo(lang: Lang = "es"): Promise<SiteInfo> {
  const [rows, shop] = await Promise.all([q<{ k: string; v: string }>("SELECT k, v FROM settings WHERE k IN (?)", [SITE_KEYS]), getShopHours()]);
  const v = Object.fromEntries(rows.map((r) => [r.k, r.v])) as Record<string, string | undefined>;
  let promos: Promo[] = [];
  try { promos = JSON.parse(v.site_promos ?? "[]"); } catch { /* ignore */ }
  return {
    heroTitle: v.site_hero_title ?? "Pide online",
    tagline: v.site_tagline ?? "Pide online para retiro o delivery.",
    heroImage: v.site_hero_image ?? "",
    about: v.site_about ?? "",
    hours: shop ? hoursText(shop, lang) : v.site_hours ?? "",
    hoursAuto: !!shop,
    phone: v.site_phone ?? "",
    whatsapp: v.site_whatsapp ?? "",
    instagram: v.site_instagram ?? "",
    facebook: v.site_facebook ?? "",
    tiktok: v.site_tiktok ?? "",
    address: v.web_address ?? "",
    promos: Array.isArray(promos) ? promos.filter((p) => p && p.title) : [],
  };
}

/** Links for the footer and contact block, from what the owner typed (handle or full address). */
export function socialLinks(s: SiteInfo) {
  const handle = (x: string, site: string) => x.trim().replace(/^@/, "").replace(new RegExp(`^https?://(www\\.)?${site}/`), "").replace(/\/$/, "");
  const wa = s.whatsapp.replace(/\D/g, "");
  return [
    s.instagram && { key: "instagram", label: "Instagram", href: `https://instagram.com/${handle(s.instagram, "instagram\\.com")}` },
    s.facebook && { key: "facebook", label: "Facebook", href: /^https?:/.test(s.facebook) ? s.facebook : `https://facebook.com/${handle(s.facebook, "facebook\\.com")}` },
    s.tiktok && { key: "tiktok", label: "TikTok", href: `https://tiktok.com/@${handle(s.tiktok, "tiktok\\.com").replace(/^@/, "")}` },
    wa && { key: "whatsapp", label: "WhatsApp", href: `https://wa.me/${wa}` },
  ].filter(Boolean) as { key: string; label: string; href: string }[];
}
