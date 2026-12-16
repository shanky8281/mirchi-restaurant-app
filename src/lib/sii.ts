import "server-only";
import { db, getTab, q } from "./pos";
import { lineTotal } from "./pos";

/**
 * SII electronic boletas (DTE 39) through LibreDTE (https://libredte.cl).
 * Flow: POST /dte/documentos/emitir (temporary DTE) → POST /dte/documentos/generar (real DTE, SII folio)
 * → GET /dte/dte_emitidos/pdf/39/<folio>/<rut>?papelContinuo=80 (printable boleta with the SII stamp).
 * The company, certificado digital and boleta folios (CAF) are set up inside LibreDTE.
 */
const BASE = () => (process.env.LIBREDTE_BASE || "https://libredte.cl/api").replace(/\/$/, "");
export const BOLETA = 39;

export type SiiConfig = { enabled: boolean; auto: boolean; rut: string; key: string };
export async function getSiiConfig(): Promise<SiiConfig> {
  const rows = await q<{ k: string; v: string }>("SELECT k, v FROM settings WHERE k IN ('sii_enabled','sii_auto','sii_rut','sii_key')");
  const v = Object.fromEntries(rows.map((r) => [r.k, r.v])) as Record<string, string | undefined>;
  return { enabled: v.sii_enabled === "1", auto: v.sii_auto !== "0", rut: v.sii_rut ?? "", key: v.sii_key ?? "" };
}

/** "76.123.456-9" → { num: 76123456, full: "76123456-9" } (checks the verifier digit). */
export function parseRut(rut: string) {
  const clean = rut.replace(/[.\s]/g, "").toUpperCase();
  const m = clean.match(/^(\d{7,8})-?([\dK])$/);
  if (!m) return null;
  let sum = 0, mul = 2;
  for (const d of m[1].split("").reverse()) { sum += Number(d) * mul; mul = mul === 7 ? 2 : mul + 1; }
  const dv = 11 - (sum % 11);
  const expected = dv === 11 ? "0" : dv === 10 ? "K" : String(dv);
  if (expected !== m[2]) return null;
  return { num: Number(m[1]), full: `${m[1]}-${m[2]}` };
}

/** Authorization header: the profile "API key" (already base64) or the API hash (sent as X:hash). */
function auth(key: string) {
  const k = key.trim();
  if (/^[0-9a-f]{32}$/i.test(k)) return `Basic ${Buffer.from(`X:${k}`).toString("base64")}`;
  return `Basic ${k}`;
}

async function call(cfg: SiiConfig, path: string, init: RequestInit = {}) {
  const res = await fetch(BASE() + path, {
    ...init,
    headers: { Authorization: auth(cfg.key), "Content-Type": "application/json", Accept: "application/json", ...init.headers },
    signal: AbortSignal.timeout(45000),
  });
  if (!res.ok) {
    const text = (await res.text().catch(() => "")).replace(/<[^>]+>/g, " ").trim().slice(0, 300);
    throw new Error(`LibreDTE respondió ${res.status}${text ? `: ${text}` : ""}`);
  }
  return res;
}

/** Lines of the boleta: each dish with its options (prices include IVA). Tips are not part of the sale. */
async function boletaBody(tabId: string, rutEmisor: string) {
  const tab = await getTab(tabId);
  if (!tab) throw new Error("La cuenta no existe.");
  if (!tab.items.length) throw new Error("La cuenta no tiene productos.");
  const detalle = tab.items.map((i) => {
    const unit = Math.round(lineTotal(i) / i.quantity);
    return { NmbItem: i.name.slice(0, 80), QtyItem: i.quantity, PrcItem: unit };
  });
  const body: Record<string, unknown> = {
    Encabezado: {
      IdDoc: { TipoDTE: BOLETA },
      Emisor: { RUTEmisor: rutEmisor },
      Receptor: { RUTRecep: "66666666-6" }, // consumidor final
    },
    Detalle: detalle,
  };
  if (tab.discountTotal > 0) body.DscRcgGlobal = [{ TpoMov: "D", GlosaDR: "Descuento", TpoValor: "$", ValorDR: tab.discountTotal }];
  return { body, total: tab.subtotal - tab.discountTotal, tab };
}

/** Issues the boleta for a cuenta and saves its folio. Returns the folio. Safe to call twice (keeps the first). */
export async function issueBoleta(tabId: string): Promise<number> {
  const cfg = await getSiiConfig();
  if (!cfg.enabled) throw new Error("Las boletas SII no están activadas (Ajustes → Boletas SII).");
  const rut = parseRut(cfg.rut);
  if (!rut || !cfg.key) throw new Error("Falta el RUT de la empresa o la llave de LibreDTE (Ajustes → Boletas SII).");
  const [done] = await q<{ boleta_folio: number | null }>("SELECT boleta_folio FROM tabs WHERE id=?", [tabId]);
  if (done?.boleta_folio) return done.boleta_folio;
  const { body, total } = await boletaBody(tabId, rut.full);
  await db().query("UPDATE tabs SET boleta_error=NULL WHERE id=?", [tabId]);
  try {
    const temp = await (await call(cfg, "/dte/documentos/emitir?normalizar=1&formato=json&links=0&email=0", { method: "POST", body: JSON.stringify(body) })).json();
    if (!temp?.codigo) throw new Error("LibreDTE no devolvió el documento temporal.");
    const real = await (await call(cfg, "/dte/documentos/generar?getXML=0&links=0&email=0&retry=10&gzip=0", {
      method: "POST", body: JSON.stringify({ emisor: temp.emisor ?? rut.num, receptor: temp.receptor ?? 66666666, dte: temp.dte ?? BOLETA, codigo: temp.codigo }),
    })).json();
    const folio = Number(real?.folio);
    if (!folio) throw new Error("LibreDTE no devolvió el folio de la boleta.");
    await db().query("UPDATE tabs SET boleta_dte=?, boleta_folio=?, boleta_total=?, boleta_at=NOW(), boleta_error=NULL WHERE id=?",
      [Number(real.dte ?? BOLETA), folio, Number(real.total ?? total), tabId]);
    return folio;
  } catch (e) {
    const msg = (e as Error).name === "TimeoutError" ? "LibreDTE no respondió a tiempo. Intenta de nuevo." : (e as Error).message;
    await db().query("UPDATE tabs SET boleta_error=? WHERE id=?", [msg.slice(0, 500), tabId]);
    throw new Error(msg);
  }
}

/** The printable boleta (80 mm roll) as PDF, straight from LibreDTE. */
export async function boletaPdf(tabId: string) {
  const cfg = await getSiiConfig();
  const rut = parseRut(cfg.rut);
  const [t] = await q<{ boleta_dte: number | null; boleta_folio: number | null }>("SELECT boleta_dte, boleta_folio FROM tabs WHERE id=?", [tabId]);
  if (!t?.boleta_folio || !rut) throw new Error("Esta cuenta no tiene boleta.");
  const res = await call(cfg, `/dte/dte_emitidos/pdf/${t.boleta_dte ?? BOLETA}/${t.boleta_folio}/${rut.num}?formato=general&papelContinuo=80`, { headers: { Accept: "application/pdf" } });
  return { pdf: new Uint8Array(await res.arrayBuffer()), folio: t.boleta_folio };
}

/** Quick check of the key: asks LibreDTE for this company's issued boletas. */
export async function testSii(cfg: SiiConfig) {
  const rut = parseRut(cfg.rut);
  if (!rut) throw new Error("El RUT no es válido.");
  await call(cfg, `/dte/dte_emitidos/buscar/${rut.num}`, { method: "POST", body: JSON.stringify({ dte: BOLETA, limit: 1 }) });
}
