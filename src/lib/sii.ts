import "server-only";
import { db, getTab, lineTotal, q } from "./pos";
import { BRAND } from "./brand";
import { chileYmd } from "./time";
import { NS_XSI, el, esc, inNamespace, latin1, lines, loadCert, parseCaf, signature, siiTimestamp, ted, xmlTag, type Cert } from "./sii-xml";

/**
 * SII electronic boletas (DTE 39), issued by the app itself straight with the SII (no middleman).
 * 1. Closing a cuenta takes the next folio of an uploaded CAF, builds the boleta with its timbre (TED)
 *    and signs it with the company's digital certificate. This is local and instant, so the boleta
 *    can be printed right away.
 * 2. The boleta is then sent to the SII (REST API for boletas: semilla → token → envío) and its
 *    status is checked later. Failed sends are retried in the background (sendPendingBoletas).
 * Environments: "cert" (SII certification, while the software is being approved) and "prod".
 */
export const BOLETA = 39;
export type SiiEnv = "cert" | "prod";

const HOSTS: Record<SiiEnv, { api: string; envio: string }> = {
  cert: { api: "https://apicert.sii.cl", envio: "https://pangal.sii.cl" },
  prod: { api: "https://api.sii.cl", envio: "https://rahue.sii.cl" },
};
/** For tests against a simulated SII: SII_BASE=http://localhost:4010 */
const host = (env: SiiEnv, kind: "api" | "envio") => process.env.SII_BASE?.replace(/\/$/, "") || HOSTS[env][kind];

const KEYS = ["sii_enabled", "sii_auto", "sii_env", "sii_rut", "sii_razon", "sii_giro", "sii_dir", "sii_comuna", "sii_res_nro", "sii_res_fecha",
  "sii_cert", "sii_cert_pass", "sii_cert_info", "sii_rut_envia", "sii_web"] as const;

export type SiiConfig = {
  enabled: boolean; auto: boolean; env: SiiEnv;
  rut: string; razon: string; giro: string; dir: string; comuna: string;
  resNro: string; resFecha: string; rutEnvia: string; web: string;
  cert: string; certPass: string; certInfo: { name: string; rut: string | null; validTo: string } | null;
};

export async function getSiiConfig(): Promise<SiiConfig> {
  const rows = await q<{ k: string; v: string }>(`SELECT k, v FROM settings WHERE k IN (${KEYS.map(() => "?").join(",")})`, [...KEYS]);
  const v = Object.fromEntries(rows.map((r) => [r.k, r.v])) as Partial<Record<(typeof KEYS)[number], string>>;
  let certInfo = null;
  try { certInfo = v.sii_cert_info ? JSON.parse(v.sii_cert_info) : null; } catch { /* ignore */ }
  return {
    enabled: v.sii_enabled === "1", auto: v.sii_auto !== "0", env: v.sii_env === "prod" ? "prod" : "cert",
    rut: v.sii_rut ?? "", razon: v.sii_razon ?? "", giro: v.sii_giro ?? "", dir: v.sii_dir ?? "", comuna: v.sii_comuna ?? "",
    resNro: v.sii_res_nro ?? "", resFecha: v.sii_res_fecha ?? "", rutEnvia: v.sii_rut_envia ?? "",
    web: v.sii_web || `${BRAND.domain}/boleta`,
    cert: v.sii_cert ?? "", certPass: v.sii_cert_pass ?? "", certInfo,
  };
}

/** "76.123.456-9" → { num: 76123456, dv: "9", full: "76123456-9" } (checks the verifier digit). */
export function parseRut(rut: string) {
  const clean = rut.replace(/[.\s]/g, "").toUpperCase();
  const m = clean.match(/^(\d{7,8})-?([\dK])$/);
  if (!m) return null;
  let sum = 0, mul = 2;
  for (const d of m[1].split("").reverse()) { sum += Number(d) * mul; mul = mul === 7 ? 2 : mul + 1; }
  const dv = 11 - (sum % 11);
  const expected = dv === 11 ? "0" : dv === 10 ? "K" : String(dv);
  if (expected !== m[2]) return null;
  return { num: Number(m[1]), dv: m[2], full: `${m[1]}-${m[2]}` };
}

/** What is still missing before boletas can be issued (empty = ready). */
export async function siiMissing(cfg: SiiConfig) {
  const miss: string[] = [];
  if (!parseRut(cfg.rut)) miss.push("RUT de la empresa");
  if (!cfg.razon) miss.push("razón social");
  if (!cfg.giro) miss.push("giro");
  if (!cfg.dir || !cfg.comuna) miss.push("dirección y comuna");
  if (!cfg.resFecha) miss.push("fecha de resolución");
  if (cfg.env === "prod" && !cfg.resNro) miss.push("número de resolución");
  if (!cfg.cert) miss.push("certificado digital");
  if (!parseRut(cfg.rutEnvia)) miss.push("RUT del titular del certificado");
  const [f] = await q<{ n: number }>("SELECT COALESCE(SUM(hasta - next_folio + 1), 0) AS n FROM sii_caf WHERE env=? AND active=1 AND next_folio<=hasta", [cfg.env]);
  if (!Number(f?.n)) miss.push(`folios (CAF) de ${cfg.env === "prod" ? "producción" : "certificación"}`);
  return miss;
}

let certCache: { key: string; cert: Cert } | null = null;
function certOf(cfg: SiiConfig) {
  if (!cfg.cert) throw new Error("Falta el certificado digital (Ajustes → Boletas SII).");
  const key = cfg.cert.slice(-40) + cfg.certPass;
  if (certCache?.key !== key) certCache = { key, cert: loadCert(cfg.cert, cfg.certPass) };
  return certCache.cert;
}

// ───────── Folios ─────────
export async function addCaf(xml: string, env: SiiEnv, companyRut: string) {
  const caf = parseCaf(xml);
  if (caf.tipo !== BOLETA) throw new Error(`Este CAF es para el documento tipo ${caf.tipo}; se necesita el tipo 39 (boleta electrónica).`);
  const rut = parseRut(companyRut);
  if (rut && caf.rut !== rut.full) throw new Error(`Este CAF es del RUT ${caf.rut}, pero la empresa en Ajustes es ${rut.full}.`);
  const [dup] = await q<{ id: number }>("SELECT id FROM sii_caf WHERE env=? AND desde<=? AND hasta>=?", [env, caf.hasta, caf.desde]);
  if (dup) throw new Error(`Los folios ${caf.desde}–${caf.hasta} ya están cargados (o se cruzan con otro CAF).`);
  // A folio already used in this app (e.g. a CAF uploaded again after deleting it) is skipped
  const [used] = await q<{ m: number | null }>("SELECT MAX(folio) AS m FROM sii_boletas WHERE env=? AND folio BETWEEN ? AND ?", [env, caf.desde, caf.hasta]);
  await db().query("INSERT INTO sii_caf (env, desde, hasta, next_folio, fecha_aut, xml, active) VALUES (?, ?, ?, ?, ?, ?, 1)",
    [env, caf.desde, caf.hasta, used?.m ? used.m + 1 : caf.desde, caf.fecha || null, xml]);
  return caf;
}

export async function listCafs() {
  return q<{ id: number; env: SiiEnv; desde: number; hasta: number; next_folio: number; fecha_aut: string | null; active: number }>(
    "SELECT id, env, desde, hasta, next_folio, DATE_FORMAT(fecha_aut, '%Y-%m-%d') AS fecha_aut, active FROM sii_caf ORDER BY env, desde");
}

/** Takes the next free folio (one transaction, so two cashiers never get the same one). */
async function takeFolio(env: SiiEnv) {
  const conn = await db().getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query("SELECT id, next_folio, xml FROM sii_caf WHERE env=? AND active=1 AND next_folio<=hasta ORDER BY desde LIMIT 1 FOR UPDATE", [env]);
    const row = (rows as { id: number; next_folio: number; xml: string }[])[0];
    if (!row) throw new Error(`No quedan folios de boleta (${env === "prod" ? "producción" : "certificación"}). Sube un CAF nuevo en Ajustes → Boletas SII.`);
    await conn.query("UPDATE sii_caf SET next_folio=next_folio+1 WHERE id=?", [row.id]);
    await conn.commit();
    return { folio: row.next_folio, caf: parseCaf(row.xml) };
  } catch (e) {
    await conn.rollback().catch(() => {});
    throw e;
  } finally {
    conn.release();
  }
}

// ───────── Boleta ─────────
type Line = { name: string; qty: number; price: number; amount: number; exempt?: boolean; unit?: string };
type BoletaData = { lines: Line[]; gross: number; discount: number; total: number; refs?: { cod: string; razon: string }[] };

/** Each dish with its options, prices with IVA included. Tips are not part of the sale. */
async function boletaLines(tabId: string) {
  const tab = await getTab(tabId);
  if (!tab) throw new Error("La cuenta no existe.");
  const lines: Line[] = [];
  for (const i of tab.items) {
    const amount = lineTotal(i);
    if (amount <= 0) continue;
    const name = latin1(i.name).slice(0, 80) || "Producto";
    // Whole-peso unit price, or the line as one unit when it doesn't divide evenly
    if (amount % i.quantity === 0) lines.push({ name, qty: i.quantity, price: amount / i.quantity, amount });
    else lines.push({ name: `${i.quantity} x ${name}`.slice(0, 80), qty: 1, price: amount, amount });
  }
  if (!lines.length) throw new Error("La cuenta no tiene productos con precio.");
  const gross = lines.reduce((s, l) => s + l.amount, 0);
  const discount = Math.min(tab.discountTotal, gross);
  return { lines, gross, discount, total: gross - discount };
}

/** The signed <DTE> of one boleta. */
function buildDte(cfg: SiiConfig, cert: Cert, caf: ReturnType<typeof parseCaf>, folio: number, data: BoletaData) {
  const rut = parseRut(cfg.rut)!;
  const fecha = chileYmd();
  const ts = siiTimestamp();
  // Exempt lines (IndExe=1) carry no IVA; the discount applies to the taxed part
  const exento = data.lines.filter((l) => l.exempt).reduce((t, l) => t + l.amount, 0);
  const afecto = data.total - exento;
  const neto = Math.round(afecto / 1.19);
  const iva = afecto - neto;
  const id = `B39F${folio}`;
  const timbre = ted(caf, { folio, fecha, receptor: "66666666-6", razonReceptor: "Sin RUT", total: data.total, item1: data.lines[0].name, ts });
  const doc = `<Documento ID="${id}"><Encabezado>`
    + `<IdDoc>${el("TipoDTE", BOLETA)}${el("Folio", folio)}${el("FchEmis", fecha)}${el("IndServicio", 3)}</IdDoc>`
    + `<Emisor>${el("RUTEmisor", rut.full)}${el("RznSocEmisor", latin1(cfg.razon).slice(0, 100))}${el("GiroEmisor", latin1(cfg.giro).slice(0, 80))}`
    + `${el("DirOrigen", latin1(cfg.dir).slice(0, 70))}${el("CmnaOrigen", latin1(cfg.comuna).slice(0, 20))}</Emisor>`
    + `<Receptor>${el("RUTRecep", "66666666-6")}</Receptor>`
    + `<Totales>${afecto > 0 ? el("MntNeto", neto) : ""}${exento > 0 ? el("MntExe", exento) : ""}${afecto > 0 ? el("IVA", iva) : ""}${el("MntTotal", data.total)}</Totales></Encabezado>`
    + data.lines.map((l, n) => `<Detalle>${el("NroLinDet", n + 1)}${l.exempt ? el("IndExe", 1) : ""}${el("NmbItem", l.name)}${el("QtyItem", l.qty)}`
      + `${el("UnmdItem", l.unit)}${el("PrcItem", l.price)}${el("MontoItem", l.amount)}</Detalle>`).join("")
    + (data.discount > 0 ? `<DscRcgGlobal>${el("NroLinDR", 1)}${el("TpoMov", "D")}${el("GlosaDR", "Descuento")}${el("TpoValor", "$")}${el("ValorDR", data.discount)}</DscRcgGlobal>` : "")
    + (data.refs ?? []).map((r, n) => `<Referencia>${el("NroLinRef", n + 1)}${el("CodRef", r.cod)}${el("RazonRef", r.razon)}</Referencia>`).join("")
    + timbre + el("TmstFirma", ts) + `</Documento>`;
  const dte = signDte(cert, doc);
  return { dte, ted: timbre, fecha, iva, neto };
}

/** <DTE> with the Documento signed as it reads inside the envelope (default namespace + inherited xmlns:xsi). */
function signDte(cert: Cert, raw: string) {
  const doc = lines(raw);
  const id = doc.match(/^<Documento ID="([^"]+)"/)![1];
  return `<DTE version="1.0">\n${doc}\n${signature(cert, inNamespace(doc, undefined, true), `#${id}`, false, true)}\n</DTE>`;
}

/** The envelope sent to the SII with one or more boletas. Each one is signed again here, so boletas
 *  saved by older versions (signed without the xsi context) are valid too. */
function buildEnvio(cfg: SiiConfig, cert: Cert, dtes: string[]) {
  const rut = parseRut(cfg.rut)!;
  const signed = dtes.map((d) => signDte(cert, d.match(/<Documento [\s\S]*<\/Documento>/)![0]));
  const set = lines(`<SetDTE ID="SetDoc"><Caratula version="1.0">${el("RutEmisor", rut.full)}${el("RutEnvia", parseRut(cfg.rutEnvia)?.full ?? cfg.rutEnvia)}`
    + `${el("RutReceptor", "60803000-K")}${el("FchResol", cfg.resFecha)}${el("NroResol", cfg.env === "prod" ? Number(cfg.resNro) || 0 : 0)}`
    + `${el("TmstFirmaEnv", siiTimestamp())}<SubTotDTE>${el("TpoDTE", BOLETA)}${el("NroDTE", signed.length)}</SubTotDTE></Caratula>`) + `\n${signed.join("\n")}\n</SetDTE>`;
  return `<?xml version="1.0" encoding="ISO-8859-1"?>\n<EnvioBOLETA xmlns="http://www.sii.cl/SiiDte" xmlns:xsi="${NS_XSI}" xsi:schemaLocation="http://www.sii.cl/SiiDte EnvioBOLETA_v11.xsd" version="1.0">\n`
    + `${set}\n${signature(cert, inNamespace(set, undefined, true), "#SetDoc", false, true)}\n</EnvioBOLETA>\n`;
}

/**
 * Issues the boleta of a cuenta: takes a folio, builds and signs it, saves it. Returns the folio.
 * Safe to call twice (keeps the first). Sending to the SII happens right after, without blocking.
 */
export async function issueBoleta(tabId: string): Promise<number> {
  const cfg = await getSiiConfig();
  if (!cfg.enabled) throw new Error("Las boletas SII no están activadas (Ajustes → Boletas SII).");
  const [done] = await q<{ boleta_folio: number | null; justo_tab_id: string | null }>("SELECT boleta_folio, justo_tab_id FROM tabs WHERE id=?", [tabId]);
  if (done?.boleta_folio) return done.boleta_folio;
  if (done?.justo_tab_id) throw new Error("La boleta de este pedido la emite Justo.");
  try {
    const missing = await siiMissing(cfg);
    if (missing.length) throw new Error(`Falta configurar: ${missing.join(", ")} (Ajustes → Boletas SII).`);
    const cert = certOf(cfg);
    const data = await boletaLines(tabId);
    const { folio, caf } = await takeFolio(cfg.env);
    const b = buildDte(cfg, cert, caf, folio, data);
    await db().query("INSERT INTO sii_boletas (env, folio, tab_id, fecha, total, iva, dte, ted, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pendiente')",
      [cfg.env, folio, tabId, b.fecha, data.total, b.iva, b.dte, b.ted]);
    await db().query("UPDATE tabs SET boleta_dte=?, boleta_folio=?, boleta_total=?, boleta_at=NOW(), boleta_error=NULL WHERE id=?", [BOLETA, folio, data.total, tabId]);
    void sendPendingBoletas().catch((e) => console.error("SII envío", e));
    return folio;
  } catch (e) {
    const msg = (e as Error).message;
    await db().query("UPDATE tabs SET boleta_error=? WHERE id=?", [msg.slice(0, 500), tabId]);
    throw new Error(msg);
  }
}

/** Data the printed boleta needs (timbre for the PDF417 barcode, resolution, IVA). */
export async function boletaPrint(tabId: string) {
  const [b] = await q<{ folio: number; env: SiiEnv; fecha: string; total: number; iva: number; ted: string; status: string }>(
    "SELECT folio, env, DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha, total, iva, ted, status FROM sii_boletas WHERE tab_id=? ORDER BY created_at DESC LIMIT 1", [tabId]);
  if (!b) return null;
  const cfg = await getSiiConfig();
  return {
    folio: b.folio, fecha: b.fecha, total: b.total, iva: b.iva, ted: b.ted, cert: b.env === "cert",
    rut: parseRut(cfg.rut)?.full ?? cfg.rut, razon: cfg.razon, giro: cfg.giro, dir: [cfg.dir, cfg.comuna].filter(Boolean).join(", "),
    resNro: b.env === "prod" ? cfg.resNro || "0" : "0", resYear: (cfg.resFecha || "").slice(0, 4), web: cfg.web,
  };
}
export type BoletaPrint = NonNullable<Awaited<ReturnType<typeof boletaPrint>>>;

/** The signed boleta XML (for the accountant or an SII check). */
export async function boletaXml(tabId: string) {
  const [b] = await q<{ folio: number; dte: string }>("SELECT folio, dte FROM sii_boletas WHERE tab_id=? ORDER BY created_at DESC LIMIT 1", [tabId]);
  if (!b) throw new Error("Esta cuenta no tiene boleta.");
  return { folio: b.folio, xml: `<?xml version="1.0" encoding="ISO-8859-1"?>\n${b.dte.replace(/^<DTE /, `<DTE xmlns="http://www.sii.cl/SiiDte" xmlns:xsi="${NS_XSI}" `)}` };
}

// ───────── SII web services (boletas REST API) ─────────
const tokens: Partial<Record<SiiEnv, { token: string; at: number }>> = {};

async function siiFetch(url: string, init: RequestInit = {}) {
  const res = await fetch(url, { ...init, headers: { "User-Agent": "Mozilla/4.0 ( compatible; PROG 1.0; Windows NT)", ...init.headers }, signal: AbortSignal.timeout(30000) });
  const text = await res.text();
  if (!res.ok) throw new Error(`El SII respondió ${res.status}${text ? `: ${text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 200)}` : ""}`);
  return text;
}

/** Semilla → signed getToken → TOKEN (valid about an hour; reused for 50 minutes). */
export async function siiToken(cfg: SiiConfig, fresh = false) {
  const cached = tokens[cfg.env];
  if (!fresh && cached && Date.now() - cached.at < 50 * 60_000) return cached.token;
  const cert = certOf(cfg);
  const seedXml = await siiFetch(`${host(cfg.env, "api")}/recursos/v1/boleta.electronica.semilla`, { headers: { Accept: "application/xml" } });
  const seed = xmlTag(seedXml, "SEMILLA");
  if (!seed) throw new Error(`El SII no entregó la semilla: ${seedXml.slice(0, 200)}`);
  const body = `<getToken><item><Semilla>${esc(seed.trim())}</Semilla></item></getToken>`;
  const signed = body.replace("</getToken>", `${signature(cert, body, "", true)}</getToken>`);
  const tokXml = await siiFetch(`${host(cfg.env, "api")}/recursos/v1/boleta.electronica.token`, {
    method: "POST", headers: { "Content-Type": "application/xml", Accept: "application/xml" }, body: `<?xml version="1.0" encoding="UTF-8"?>\n${signed}`,
  });
  const token = xmlTag(tokXml, "TOKEN");
  if (!token) throw new Error(`El SII no entregó el token: ${(xmlTag(tokXml, "GLOSA") ?? tokXml).slice(0, 200)}`);
  tokens[cfg.env] = { token: token.trim(), at: Date.now() };
  return token.trim();
}

async function upload(cfg: SiiConfig, xml: string) {
  const company = parseRut(cfg.rut)!, sender = parseRut(cfg.rutEnvia)!;
  const send = async (token: string) => {
    const form = new FormData();
    form.set("rutSender", String(sender.num)); form.set("dvSender", sender.dv);
    form.set("rutCompany", String(company.num)); form.set("dvCompany", company.dv);
    form.set("archivo", new Blob([Buffer.from(xml, "latin1")], { type: "text/xml" }), "EnvioBOLETA.xml");
    return siiFetch(`${host(cfg.env, "envio")}/recursos/v1/boleta.electronica.envio`, { method: "POST", headers: { Accept: "application/json", Cookie: `TOKEN=${token}` }, body: form });
  };
  let text: string;
  try { text = await send(await siiToken(cfg)); }
  catch (e) { if (!/ 401/.test((e as Error).message)) throw e; text = await send(await siiToken(cfg, true)); }
  const r = JSON.parse(text) as { trackid?: number; estado?: string };
  if (!r.trackid) throw new Error(`El SII no entregó el número de envío: ${text.slice(0, 200)}`);
  return r.trackid;
}

/** Status of an envío: "EPR" processed, "RCT"/"RFR"… rejected. Accepted/rejected boletas come in the estadistica/detalle. */
async function envioStatus(cfg: SiiConfig, trackid: number) {
  const company = parseRut(cfg.rut)!;
  const text = await siiFetch(`${host(cfg.env, "api")}/recursos/v1/boleta.electronica.envio/${company.num}-${company.dv}-${trackid}`, {
    headers: { Accept: "application/json", Cookie: `TOKEN=${await siiToken(cfg)}` },
  });
  return { ...(JSON.parse(text) as object), raw: text } as {
    raw: string; estado?: string; estadistica?: { tipo: number; aceptados: number; rechazados: number; reparos?: number }[];
    detalle_rep_rech?: { tipo: number; folio: number; estado: string; error?: { descripcion?: string; detalle?: string }[] }[];
  };
}

const ESTADOS: Record<string, string> = {
  RSC: "error en el formato (schema) del XML", RFR: "error en la firma", RCT: "error en la carátula", RCH: "rechazado",
  RPT: "repetido", RCO: "rechazado por consistencia", VOF: "archivo no válido",
};

/** The envelope of an envío as it was sent (same boletas, signed again), to download and check. */
export async function envioXml(trackid: number) {
  const cfg = await getSiiConfig();
  const rows = await q<{ dte: string }>("SELECT dte FROM sii_boletas WHERE env=? AND trackid=? ORDER BY folio", [cfg.env, trackid]);
  if (!rows.length) throw new Error("No hay boletas de ese envío.");
  return buildEnvio(cfg, certOf(cfg), rows.map((r) => r.dte));
}

/** Boletas whose whole envío was refused (format, signature, carátula) were never recorded by the SII:
 *  they go back to the queue to be sent again with the same folios. */
export async function requeueRejectedEnvios() {
  const cfg = await getSiiConfig();
  // Only the latest refused envío: in certification an older copy of the test set must not go again
  const [last] = await q<{ t: number | null }>("SELECT MAX(trackid) AS t FROM sii_boletas WHERE env=? AND status='rechazado' AND detail LIKE 'Envío rechazado%'", [cfg.env]);
  if (!last?.t) return;
  if (cfg.env === "cert") await db().query("UPDATE sii_boletas SET detail=CONCAT('Reemplazada · ', detail) WHERE env='cert' AND status='rechazado' AND detail LIKE 'Envío rechazado%' AND trackid<>?", [last.t]);
  await db().query("UPDATE sii_boletas SET status='pendiente', tries=0, trackid=NULL WHERE env=? AND status='rechazado' AND trackid=?", [cfg.env, last.t]);
}

let running = false;
let lastRun = 0;

/**
 * Sends boletas not yet sent (in envelopes of up to 50) and checks the status of sent ones.
 * Called right after each boleta and, at most every 2 minutes, from the app's regular polling.
 */
export async function sendPendingBoletas(force = false) {
  if (running || (!force && Date.now() - lastRun < 2 * 60_000)) return { sent: 0, checked: 0 };
  running = true; lastRun = Date.now();
  let sent = 0, checked = 0;
  try {
    const cfg = await getSiiConfig();
    if (!cfg.enabled || !cfg.cert || !parseRut(cfg.rut) || !parseRut(cfg.rutEnvia)) return { sent, checked };
    const cert = certOf(cfg);
    const pending = await q<{ folio: number; dte: string }>(
      "SELECT folio, dte FROM sii_boletas WHERE env=? AND status IN ('pendiente','error') AND tries < 20 ORDER BY folio LIMIT 50", [cfg.env]);
    if (pending.length) {
      const folios = pending.map((p) => p.folio);
      try {
        const trackid = await upload(cfg, buildEnvio(cfg, cert, pending.map((p) => p.dte)));
        await db().query(`UPDATE sii_boletas SET status='enviado', trackid=?, detail=NULL, sent_at=NOW(), tries=tries+1 WHERE env=? AND folio IN (${folios.map(() => "?").join(",")})`, [trackid, cfg.env, ...folios]);
        sent = folios.length;
      } catch (e) {
        await db().query(`UPDATE sii_boletas SET status='error', detail=?, tries=tries+1 WHERE env=? AND folio IN (${folios.map(() => "?").join(",")})`, [(e as Error).message.slice(0, 500), cfg.env, ...folios]);
      }
    }
    // Status of envíos sent more than a minute ago
    const tracks = await q<{ trackid: number }>("SELECT DISTINCT trackid FROM sii_boletas WHERE env=? AND sent_at < NOW() - INTERVAL 1 MINUTE AND (status='enviado' OR (status='rechazado' AND detail REGEXP '^Envío rechazado [(]R[A-Z]+[)]$')) LIMIT 10", [cfg.env]);
    for (const { trackid } of tracks) {
      try {
        const st = await envioStatus(cfg, trackid);
        checked++;
        if (st.estado !== "EPR") {
          if (!/^R/.test(st.estado ?? "")) continue; // still being processed
          // Whole envío rejected: keep SII's full answer so the reason can be read
          const why = `Envío rechazado (${st.estado}${ESTADOS[st.estado ?? ""] ? `: ${ESTADOS[st.estado!]}` : ""}) · ${st.raw.replace(/\s+/g, " ")}`;
          await db().query("UPDATE sii_boletas SET status='rechazado', detail=? WHERE env=? AND trackid=?", [why.slice(0, 1500), cfg.env, trackid]);
        } else await db().query("UPDATE sii_boletas SET status='aceptado', detail=NULL WHERE env=? AND trackid=?", [cfg.env, trackid]);
        for (const d of st.detalle_rep_rech ?? []) {
          const why = (d.error ?? []).map((x) => [x.descripcion, x.detalle].filter(Boolean).join(": ")).join(" · ").slice(0, 500);
          await db().query("UPDATE sii_boletas SET status=?, detail=? WHERE env=? AND folio=?", [d.estado === "RPR" ? "reparo" : "rechazado", why || d.estado, cfg.env, d.folio]);
        }
      } catch (e) { console.error("SII estado", trackid, e); }
    }
  } finally {
    running = false;
  }
  return { sent, checked };
}

/** Counts per status, for Ajustes. */
export async function boletaStats(env: SiiEnv) {
  const rows = await q<{ status: string; n: number }>("SELECT status, COUNT(*) AS n FROM sii_boletas WHERE env=? GROUP BY status", [env]);
  const last = await q<{ folio: number; status: string; detail: string | null; trackid: number | null; fecha: string; total: number }>(
    "SELECT folio, status, detail, trackid, DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha, total FROM sii_boletas WHERE env=? AND status IN ('error','rechazado','reparo') ORDER BY folio DESC LIMIT 5", [env]);
  return { counts: Object.fromEntries(rows.map((r) => [r.status, Number(r.n)])) as Record<string, number>, problems: last };
}

/** Connection check: gets a token from the SII with the certificate. */
export async function testSii(cfg: SiiConfig) {
  certOf(cfg);
  await siiToken(cfg, true);
}

/** Public check of a boleta (the "verifique documento" page): folio + date + total must match. */
export async function findBoleta(folio: number, fecha: string, total: number) {
  const [b] = await q<{ folio: number; fecha: string; total: number; iva: number; ted: string; tab_id: string }>(
    "SELECT folio, DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha, total, iva, ted, tab_id FROM sii_boletas WHERE folio=? AND fecha=? AND total=? ORDER BY env='prod' DESC LIMIT 1", [folio, fecha, total]);
  return b ?? null;
}

// ───────── SII certification: Set de Pruebas ─────────
export type TestCase = { caso: string; lines: { name: string; qty: number; price: number; exempt: boolean; unit: string | null }[] };

/** Reads the "Set de Prueba de Boleta Electrónica" text the SII gives (CASO-n blocks with item, quantity, unit price). */
export function parseTestSet(text: string): TestCase[] {
  const blocks = text.replace(/\r/g, "").split(/^(?=CASO-\d+)/m).filter((b) => /^CASO-\d+/.test(b));
  return blocks.map((b) => {
    const caso = b.match(/^(CASO-\d+)/)![1];
    const body = b.split(/^={5,}\s*$/m).slice(0, 2).join("\n");
    const kg = /unidad de medida en (\w+)/i.exec(b)?.[1] ?? null;
    const lines: TestCase["lines"] = [];
    for (const raw of body.split("\n")) {
      const m = raw.match(/^(.+?)\s+(\d+(?:[.,]\d+)?)\s+(\d+(?:[.,]\d+)?)\s*$/);
      if (!m || /^item\b/i.test(raw.trim()) && /cantidad/i.test(raw)) continue;
      const name = m[1].replace(/\t/g, " ").trim();
      lines.push({ name, qty: Number(m[2].replace(",", ".")), price: Number(m[3].replace(/[.,]/g, "")), exempt: /exento/i.test(name), unit: kg });
    }
    return { caso, lines };
  }).filter((c) => c.lines.length);
}

/** Issues the set's boletas (certification only) with Referencia SET / CASO-n and sends them to the SII in one envío. */
export async function issueTestSet(cases: TestCase[]) {
  const cfg = await getSiiConfig();
  if (cfg.env !== "cert") throw new Error("El set de pruebas se emite solo en ambiente de Certificación.");
  const missing = await siiMissing(cfg);
  if (missing.length) throw new Error(`Falta configurar: ${missing.join(", ")}.`);
  const [busy] = await q<{ n: number }>("SELECT COUNT(*) AS n FROM sii_boletas WHERE env='cert' AND status IN ('pendiente','error')", []);
  if (Number(busy?.n)) throw new Error("Hay boletas de certificación sin enviar. Envíalas primero (Enviar pendientes ahora).");
  const cert = certOf(cfg);
  const folios: number[] = [];
  for (const c of cases) {
    const lines: Line[] = c.lines.map((l) => ({ name: latin1(l.name).slice(0, 80), qty: l.qty, price: l.price, amount: Math.round(l.qty * l.price), exempt: l.exempt, unit: l.unit ?? undefined }));
    const gross = lines.reduce((t, l) => t + l.amount, 0);
    const data: BoletaData = { lines, gross, discount: 0, total: gross, refs: [{ cod: "SET", razon: c.caso }] };
    const { folio, caf } = await takeFolio("cert");
    const b = buildDte(cfg, cert, caf, folio, data);
    await db().query("INSERT INTO sii_boletas (env, folio, tab_id, ref, fecha, total, iva, dte, ted, status) VALUES ('cert', ?, NULL, ?, ?, ?, ?, ?, ?, 'pendiente')",
      [folio, c.caso, b.fecha, data.total, b.iva, b.dte, b.ted]);
    folios.push(folio);
  }
  lastRun = 0;
  await sendPendingBoletas(true);
  const rows = await q<{ folio: number; status: string; trackid: number | null; detail: string | null }>(
    `SELECT folio, status, trackid, detail FROM sii_boletas WHERE env='cert' AND folio IN (${folios.map(() => "?").join(",")}) ORDER BY folio`, folios);
  return rows;
}

/** Last boletas of the set, for Ajustes (status + link to the printed sample). */
export async function listTestSet() {
  return q<{ folio: number; ref: string; status: string; trackid: number | null; detail: string | null; total: number }>(
    "SELECT folio, ref, status, trackid, detail, total FROM sii_boletas WHERE env='cert' AND ref IS NOT NULL ORDER BY created_at DESC, folio DESC LIMIT 10");
}

/** A certification boleta by folio, with its lines read back from the signed XML (for the printed sample). */
export async function testBoleta(folio: number) {
  const [b] = await q<{ folio: number; ref: string | null; fecha: string; total: number; iva: number; ted: string; dte: string }>(
    "SELECT folio, ref, DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha, total, iva, ted, dte FROM sii_boletas WHERE env='cert' AND folio=?", [folio]);
  if (!b) return null;
  const cfg = await getSiiConfig();
  const lines = [...b.dte.matchAll(/<Detalle>([\s\S]*?)<\/Detalle>/g)].map((m) => ({
    name: (xmlTag(m[1], "NmbItem") ?? "").replace(/&amp;/g, "&"), qty: Number(xmlTag(m[1], "QtyItem")), unit: xmlTag(m[1], "UnmdItem"),
    price: Number(xmlTag(m[1], "PrcItem")), amount: Number(xmlTag(m[1], "MontoItem")), exempt: !!xmlTag(m[1], "IndExe"),
  }));
  return {
    folio: b.folio, ref: b.ref, fecha: b.fecha, total: b.total, iva: b.iva, ted: b.ted, lines, cert: true,
    rut: parseRut(cfg.rut)?.full ?? cfg.rut, razon: cfg.razon, giro: cfg.giro, dir: [cfg.dir, cfg.comuna].filter(Boolean).join(", "),
    resNro: "0", resYear: (cfg.resFecha || "").slice(0, 4), web: cfg.web,
  };
}
