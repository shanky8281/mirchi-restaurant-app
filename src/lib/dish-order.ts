import "server-only";
import { q } from "./pos";

/**
 * Order of the dishes inside each kitchen ticket (Shanky, 2026-12-31): combos, currys, sides, desserts and drinks always last.
 * What has none of those names (starters, dosas, sushi…) goes after the currys, in the order of the menu.
 */
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

const COMBO = 0, CURRY = 1, OTHER = 2, SIDE = 3, DESSERT = 4, DRINK = 5;
/** Drinks first: "Tragos en Promo" is not a combo, "Pullingo Cocktails (Sabor India)" is not food. */
export function dishGroup(category: string, sub: string | null): number {
  const c = plain(category), s = plain(sub ?? "");
  if (/bebida|bebestible|jugo|cerveza|vino|cocktail|coctel|trago|spirit|licor|limonada|\bcafe|\bte\b/.test(c)) return DRINK;
  if (/^combo|^raita|^salsas/.test(s)) return s.startsWith("combo") ? COMBO : SIDE;
  if (/combo|promo/.test(c)) return COMBO;
  if (/postre|helado/.test(c)) return DESSERT;
  if (/^(complementario|acompanamiento|panes|naan|extras|salsas)/.test(c)) return SIDE;
  if (/\bcurr(y|ys|ies)\b/.test(c)) return CURRY;
  return OTHER;
}

type Places = { ids: Map<string, number>; names: Map<string, number> };
let cache: { at: number; places: Places } | null = null;

/** Place of every dish of the menu. Read at most once a minute: the kitchen screens refresh every 5 seconds. */
async function places(): Promise<Places> {
  if (cache && Date.now() - cache.at < 60_000) return cache.places;
  const rows = await q<{ id: string; name: string; sub: string | null; category: string; sort: number }>(`
    SELECT p.id, p.name, p.sub, c.name AS category, c.sort_index AS sort
    FROM products p JOIN product_categories pc ON pc.product_id=p.id JOIN categories c ON c.id=pc.category_id
    ORDER BY c.active DESC, c.sort_index`);
  const ids = new Map<string, number>(), names = new Map<string, number>();
  for (const r of rows) {
    const place = dishGroup(r.category, r.sub) * 1000 + Math.min(999, Math.max(0, r.sort));
    if (!ids.has(r.id)) ids.set(r.id, place);
    if (!names.has(plain(r.name))) names.set(plain(r.name), place);
  }
  cache = { at: Date.now(), places: { ids, names } };
  return cache.places;
}

/** Orders from delivery apps can come without our product: those are found by their name. */
export async function sortDishes<T extends { name: string; product_id: string | null }>(items: T[]): Promise<T[]> {
  const { ids, names } = await places();
  const place = (i: T) => (i.product_id ? ids.get(i.product_id) : undefined) ?? names.get(plain(i.name)) ?? OTHER * 1000 + 999;
  return items.map((i) => ({ i, p: place(i) })).sort((a, b) => a.p - b.p).map((x) => x.i);
}
