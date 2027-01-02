// English and Spanish. The app is written in Spanish: tr("Cobrar") gives the English text from src/i18n/ when the
// person chose English, and the same Spanish text otherwise (also when a text has no translation yet).

export type Lang = "es" | "en";
export const LANG_COOKIE = "lang";
export const isLang = (x: unknown): x is Lang => x === "es" || x === "en";

export type Dict = {
  /** Spanish → English. {0}, {1}… are the values, in the order they are passed. */ texts: Record<string, string>;
  /** Messages that arrive already written (errors from the server, "Mesa 4"): found by their shape. */ patterns: [es: string, en: string][];
};
type Value = string | number | null | undefined;
export type Tr = {
  (es: string, ...values: Value[]): string;
  (es: Value, ...values: Value[]): string;
  lang: Lang;
  /** For dates. Prices always use the Chilean format. */ locale: "es-CL" | "en-GB";
};

const fill = (s: string, v: Value[]) => (v.length ? s.replace(/\{(\d+)\}/g, (_, i) => String(v[Number(i)] ?? "")) : s);
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const compiled = new WeakMap<Dict, { re: RegExp; order: number[]; en: string }[]>();

function shapes(d: Dict) {
  let r = compiled.get(d);
  if (!r) {
    r = d.patterns.map(([es, en]) => ({
      re: new RegExp(`^${es.split(/\{\d+\}/).map(escape).join("([\\s\\S]+?)")}$`),
      order: [...es.matchAll(/\{(\d+)\}/g)].map((m) => Number(m[1])), en,
    }));
    compiled.set(d, r);
  }
  return r;
}

/** Notes of an order, one per line: those the app writes ("Pago: online…") are translated, the customer's words are not. */
export const notesText = (tr: Tr, notes: string) => notes.split("\n").map((l) => (/^(Pago|Nota|Depto\/indicaciones): /.test(l) ? tr(l) : l)).join("\n");

export function makeTr(lang: Lang, dict: Dict | null): Tr {
  const tr = (es: Value, ...values: Value[]): string => {
    if (es == null) return "";
    const s = String(es);
    if (lang === "es" || !dict) return fill(s, values);
    const known = dict.texts[s];
    if (known != null) return fill(known, values);
    if (!values.length && s.length < 600) for (const p of shapes(dict)) {
      const m = p.re.exec(s);
      if (!m) continue;
      const v: string[] = [];
      p.order.forEach((n, i) => { v[n] = dict.texts[m[i + 1]] ?? m[i + 1]; });
      return fill(p.en, v);
    }
    return fill(s, values);
  };
  return Object.assign(tr, { lang, locale: lang === "en" ? "en-GB" as const : "es-CL" as const });
}
