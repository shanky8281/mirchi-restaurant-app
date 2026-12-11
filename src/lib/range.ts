import { addDays, chileDayStart, chileYmd } from "./time";

/** Date range from ?desde=YYYY-MM-DD&hasta=YYYY-MM-DD or ?p=hoy|ayer|semana|mes|mespasado (Chile days, "hasta" included). */
export type Range = { desde: string; hasta: string; preset: string; from: Date; to: Date };
const ymd = /^\d{4}-\d{2}-\d{2}$/;

export function parseRange(sp: Record<string, string | string[] | undefined>, fallback = "hoy"): Range {
  const today = chileYmd();
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  let preset = one("p") || (one("desde") ? "" : fallback);
  let desde = today, hasta = today;
  const dow = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
  switch (preset) {
    case "ayer": desde = hasta = addDays(today, -1); break;
    case "semana": desde = addDays(today, -dow); break;
    case "7d": desde = addDays(today, -6); break;
    case "mes": desde = `${today.slice(0, 8)}01`; break;
    case "mespasado": { const first = `${today.slice(0, 8)}01`; hasta = addDays(first, -1); desde = `${hasta.slice(0, 8)}01`; break; }
    case "hoy": break;
    default:
      preset = "";
      if (ymd.test(one("desde"))) desde = one("desde");
      hasta = ymd.test(one("hasta")) ? one("hasta") : desde;
      if (hasta < desde) [desde, hasta] = [hasta, desde];
  }
  return { desde, hasta, preset, from: chileDayStart(desde), to: chileDayStart(addDays(hasta, 1)) };
}

export const PRESETS: [string, string][] = [["hoy", "Hoy"], ["ayer", "Ayer"], ["semana", "Esta semana"], ["7d", "Últimos 7 días"], ["mes", "Este mes"], ["mespasado", "Mes pasado"]];
