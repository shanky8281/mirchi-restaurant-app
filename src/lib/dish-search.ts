// Finds dishes while the waiter types: "tikka", "pollo tik", "2 naan ajo", "tikka medio", also with a letter wrong.
import { oldPicanteLevel, PICANTE } from "./picante";

export const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

/** Letters to change to turn a into b, or more than `max`. */
function distance(a: string, b: string, max: number) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (Math.min(...next) > max) return max + 1;
    row = next;
  }
  return row[b.length];
}

/** How well a typed word fits one of these words (0 = not at all). */
function fit(typed: string, words: string[], loose: boolean) {
  let best = 0;
  for (const w of words) {
    if (w === typed) return 4;
    if (w.startsWith(typed)) best = Math.max(best, 3);
    else if (typed.length > 2 && w.includes(typed)) best = Math.max(best, 2);
    else if (loose && typed.length > 3) {
      const max = typed.length > 6 ? 2 : 1;
      if (w[0] === typed[0] && distance(typed, w.slice(0, typed.length), max) <= max) best = Math.max(best, 2.5); // closer than letters in the middle of another word
    }
  }
  return best;
}

export type Findable = { name: string; category: string; /** Subcategory: "lassi", "vegetarianas" */ sub?: string | null; sold?: number };

export function findDishes<T extends Findable>(dishes: T[], text: string, limit = 8): T[] {
  const typed = plain(text).split(" ").filter((w) => w && !["de", "con", "y", "el", "la", "un", "una"].includes(w));
  if (!typed.length) return [];
  const search = (loose: boolean) => dishes.map((d) => {
    const name = plain(d.name).split(" "), category = plain(`${d.category} ${d.sub ?? ""}`).split(" ");
    let score = name.join(" ") === typed.join(" ") ? 5 : 0, sure = true; // the whole name first; the rest by what sells most
    for (const t of typed) {
      const n = fit(t, name, loose), c = n ? 0 : fit(t, category, false);
      if (!n && c < 3) return null;
      if (n < 3 && c < 3) sure = false;
      score += n * 10 + c;
    }
    return { d, score, sure };
  }).filter((x) => x !== null).sort((a, b) => b.score - a.score || (b.d.sold ?? 0) - (a.d.sold ?? 0) || a.d.name.localeCompare(b.d.name));
  const exact = search(false);
  return (exact.some((x) => x.sure) ? exact : search(true)).slice(0, limit).map((x) => x.d);
}

/** "2 tikka", "2x tikka", "dos tikka" → 2 and the rest. */
const WORDS: Record<string, number> = { un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6 };
export function readQuantity(text: string): { qty: number; rest: string } {
  const t = text.trim(), n = t.match(/^(\d{1,2})\s*[x×]?\s+(?=\D)/i), w = t.match(/^(\p{L}+)\s+/u);
  if (n && Number(n[1]) > 0) return { qty: Number(n[1]), rest: t.slice(n[0].length) };
  const word = w && WORDS[w[1].toLowerCase()];
  return word ? { qty: word, rest: t.slice(w[0].length) } : { qty: 1, rest: t };
}

/** Spice level written at the end: "tikka medio", "tikka sin picante", "tikka terremoto". */
export function readPicante(text: string): { level: number | null; rest: string } {
  const m = text.trim().match(/^(.+?)\s+((?:sin|no|poco|muy|bien)\s+picante|picante\s+(?:suave|medio|full)|suave|medio|full|tierra\s+firme|temblorcito|sismo|terremoto)$/i);
  if (!m) return { level: null, rest: text };
  const word = m[2].toLowerCase().replace(/\s+/g, " ");
  const named = PICANTE.findIndex((p) => p.name.toLowerCase() === word);
  const level = named >= 0 ? named : word === "bien picante" ? 3 : oldPicanteLevel(word);
  return level < 0 ? { level: null, rest: text } : { level, rest: m[1] };
}
