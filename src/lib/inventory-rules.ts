// Inventory shared by Casa Aji and Mirchi: names, units and types used by the server and the screens.

/** Restaurant whose database keeps the inventory; the other app asks it (src/lib/inventory.ts). */
export const STOCK_HOME = "casaji";

export type Unit = "g" | "ml" | "un";
export type RecipeKind = "dish" | "option";
/** How each unit is counted and shown: grams in kilos, millilitres in litres. */
export const UNITS: Record<Unit, { big: string; per: number; label: string }> = {
  g: { big: "kg", per: 1000, label: "Peso (kg)" },
  ml: { big: "L", per: 1000, label: "Líquido (L)" },
  un: { big: "un", per: 1, label: "Unidades" },
};
export const isUnit = (u: unknown): u is Unit => u === "g" || u === "ml" || u === "un";

const cl = (n: number, digits: number) => n.toLocaleString("es-CL", { maximumFractionDigits: digits });
/** 12500 g → "12,5 kg" */
export const amount = (n: number, unit: Unit) => `${cl(n / UNITS[unit].per, unit === "un" ? 1 : 2)} ${UNITS[unit].big}`;
/** The same with its sign: "+1,2 kg", "−3 un" */
export const signed = (n: number, unit: Unit) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${amount(Math.abs(n), unit)}`;
/** "12,5" or "12.5" (in kilos, litres or units) → grams, millilitres or units; null when it is not a number. */
export function parseAmount(text: string, unit: Unit): number | null {
  const t = text.trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$|^\.\d+$/.test(t)) return null;
  const n = Math.round(Number(t) * UNITS[unit].per * 100) / 100;
  return n <= 9_999_999 ? n : null;
}
/** For an input: 12500 g → "12,5" */
export const asInput = (n: number | null, unit: Unit) => (n == null ? "" : String(Math.round((n / UNITS[unit].per) * 1000) / 1000).replace(".", ","));

/** Dishes and choices are matched to their recipe by name, without accents, signs or capitals. */
export const stockKey = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 190);
/** "Palta 2nd Gohan", "Palta Extra", "Coca Cola Zero 350ml Free" → the choice itself */
export const optionStockKey = (s: string) => stockKey(s.replace(/\s+\d+\s*(st|nd|rd|th)\s+gohan\s*$/i, "").replace(/\s+(extra|free|combo promo)\s*$/i, ""));

export type StockRow = {
  id: string; name: string; nameEn: string | null; category: string; unit: Unit; min: number | null;
  /** Projected stock now. null = not counted yet, so only what was used is known. */ projected: number | null;
  /** Used by sales in the last 7 days */ used7: number;
  /** Last hand count; expected = what the projection said at that moment */
  count: { qty: number; expected: number | null; at: string; by: string | null } | null;
  /** The projection already starts from the last count */ based: boolean;
};
export type RecipeRow = {
  kind: RecipeKind; key: string; name: string; /** Restaurants that sell it */ brands: string[]; category: string | null;
  /** null = no recipe yet */ lines: { id: string; qty: number }[] | null; approx: boolean; by: string | null;
  /** Units sold without a recipe in the last 30 days */ missed: number;
};
export type StockData = { rows: StockRow[]; recipes: RecipeRow[]; startedAt: string | null };
export type StockMove = { id: string; kind: string; qty: number; brand: string; note: string | null; by: string | null; at: string };
