/** Where a store visitor came from (an ad, a search, a link...). Used in the browser and on the server. */
export type AdSource = { source: string; medium: string; campaign?: string; content?: string };

/** Marks of a click on an ad or a tagged link. Kept in the address given to Google and Meta, everything else is removed. */
export const CLICK_PARAMS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "gclid", "gbraid", "wbraid", "fbclid"];

const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max) : "");

/** Checks what the browser sent. Null when there is nothing usable. */
export function cleanSource(v: unknown): AdSource | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const source = text(o.source, 60).toLowerCase(), medium = text(o.medium, 40).toLowerCase();
  if (!source) return null;
  const campaign = text(o.campaign, 120), content = text(o.content, 120);
  return { source, medium, ...(campaign && { campaign }), ...(content && { content }) };
}

// Coming back from paying or signing in is not a new visit
const OWN_STEPS = /(^|\.)(mercadopago\.[a-z.]+|mercadolibre\.[a-z.]+|transbank\.cl|getnet\.cl|placetopay\.[a-z.]+)$|^accounts\.google\./;

/**
 * Reads the source of a visit from its address and the page before it.
 * `tagged` = the link itself says where it is from (an ad or a campaign), so it replaces an earlier source.
 */
export function sourceOfVisit(url: URL, referrer: string): { from: AdSource; tagged: boolean } | null {
  const p = url.searchParams;
  const utm = cleanSource({ source: p.get("utm_source"), medium: p.get("utm_medium"), campaign: p.get("utm_campaign"), content: p.get("utm_content") });
  if (utm) return { from: utm, tagged: true };
  if (p.has("gclid") || p.has("gbraid") || p.has("wbraid")) return { from: { source: "google", medium: "cpc" }, tagged: true };
  let host = "";
  try { host = new URL(referrer).hostname.toLowerCase().replace(/^www\./, ""); } catch { /* no page before */ }
  // Meta adds fbclid to every link, also to normal posts, so it does not prove that the visit was paid
  if (/(^|\.)instagram\.com$/.test(host)) return { from: { source: "instagram", medium: "social" }, tagged: false };
  if (p.has("fbclid") || /(^|\.)facebook\.com$/.test(host)) return { from: { source: "facebook", medium: "social" }, tagged: false };
  if (!host || host === url.hostname.replace(/^www\./, "") || OWN_STEPS.test(host)) return null;
  if (/^google\.[a-z.]+$/.test(host)) return { from: { source: "google", medium: "organic" }, tagged: false };
  return { from: { source: host.slice(0, 60), medium: "referral" }, tagged: false };
}

const PAID = /^(cpc|ppc|paid|paid[-_ ]?social|ads?|cpm)$/;
export const isPaid = (s: AdSource) => PAID.test(s.medium);

const NAMES: Record<string, string> = { google: "Google", facebook: "Facebook", instagram: "Instagram", meta: "Facebook / Instagram", fb: "Facebook", ig: "Instagram" };
/** Name shown to the staff. */
export function sourceLabel(s: AdSource | null): string {
  if (!s) return "Directo o sin dato";
  const name = NAMES[s.source] ?? s.source;
  return isPaid(s) ? `Anuncio en ${name}` : s.medium === "organic" ? `Búsqueda en ${name}` : s.medium === "social" ? `${name} (sin anuncio)` : name;
}

/** Page address without order or reservation codes, which would let others open them. */
export function publicPath(pathname: string) {
  return "/" + pathname.split("/").filter(Boolean).slice(0, 2).join("/");
}
