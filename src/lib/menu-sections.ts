/** How a category's dishes are shown when adding to a cuenta (Shanky, 2026-12-31): best sellers first, then the others from the lowest to the highest price. */
export const BEST_MAX = 3, BEST_MIN_SOLD = 5;

export function menuSections<T extends { name: string; price: number; sold?: number }>(dishes: T[]): { best: T[]; rest: T[] } {
  const best = dishes.filter((d) => (d.sold ?? 0) >= BEST_MIN_SOLD).sort((a, b) => b.sold! - a.sold!)
    .slice(0, Math.min(BEST_MAX, Math.ceil(dishes.length / 2))); // never more than half: with two dishes, one is the best seller
  const rest = dishes.filter((d) => !best.includes(d)).sort((a, b) => a.price - b.price || a.name.localeCompare(b.name, "es"));
  return { best, rest };
}
