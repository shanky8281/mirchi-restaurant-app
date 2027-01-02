"use server";
import { revalidatePath } from "next/cache";
import { getTab, floorPlan, db, type TabDetail } from "@/lib/pos";
import { toBill, type BillData } from "@/lib/bill";
import { guardAction } from "@/lib/auth";

/** Full detail of one cuenta for the Cuentas popup. */
export async function getBill(id: string): Promise<BillData | null> {
  await guardAction();
  const t = await getTab(id);
  return t ? (toBill(t) as unknown as BillData) : null;
}

export type CuentaDetail = { tab: TabDetail; freeTables: { id: string; name: string }[]; sii: { enabled: boolean; auto: boolean } };

/** One cuenta with what its side panel in Inicio needs. */
export async function getCuenta(id: string): Promise<CuentaDetail | null> {
  await guardAction("mesas", "delivery", "cobrar");
  const { getSiiConfig } = await import("@/lib/sii");
  const [tab, floor, sii] = await Promise.all([getTab(id), floorPlan(), getSiiConfig()]);
  if (!tab) return null;
  return {
    tab: JSON.parse(JSON.stringify(tab)),
    freeTables: floor.filter((t) => !t.tab_id).map((t) => ({ id: t.id, name: t.name })),
    sii: { enabled: sii.enabled && !tab.justo_tab_id /* Justo issues that boleta */, auto: sii.auto },
  };
}

export async function saveBillSettings(formData: FormData) {
  await guardAction("ajustes");
  for (const k of ["bill_review_url", "bill_footer"] as const) {
    const v = String(formData.get(k) ?? "").trim().slice(0, 500);
    if (k === "bill_review_url" && v && !/^https:\/\//i.test(v)) throw new Error("El link de reseñas debe empezar con https://");
    if (v) await db().query("INSERT INTO settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v=VALUES(v)", [k, v]);
    else await db().query("DELETE FROM settings WHERE k=?", [k]);
  }
  revalidatePath("/");
}

/** Which sound plays for each event (all devices). */
export async function saveSoundMap(map: Record<string, string>) {
  await guardAction("ajustes");
  const clean = Object.fromEntries(Object.entries(map).filter(([k, v]) => /^[a-z_]+$/.test(k) && /^(none|[a-z]+|custom:[0-9a-f-]{36})$/.test(v)));
  await db().query("INSERT INTO settings (k, v) VALUES ('sound_map', ?) ON DUPLICATE KEY UPDATE v=VALUES(v)", [JSON.stringify(clean)]);
  revalidatePath("/ajustes");
}

export async function deleteCustomSound(id: string) {
  await guardAction("ajustes");
  const { getSoundSettings } = await import("@/lib/sound-settings");
  const { custom, map } = await getSoundSettings();
  await db().query("INSERT INTO settings (k, v) VALUES ('sound_custom', ?) ON DUPLICATE KEY UPDATE v=VALUES(v)", [JSON.stringify(custom.filter((c) => c.id !== id))]);
  const fixed = Object.fromEntries(Object.entries(map).map(([k, v]) => [k, v === `custom:${id}` ? "none" : v]));
  await db().query("INSERT INTO settings (k, v) VALUES ('sound_map', ?) ON DUPLICATE KEY UPDATE v=VALUES(v)", [JSON.stringify(fixed)]);
  await db().query("DELETE FROM site_images WHERE id=?", [id]);
  revalidatePath("/ajustes");
}

/** Boletas SII settings (company data, resolution, digital certificate). The certificate is only replaced when a new file is chosen. */
export async function saveSii(formData: FormData): Promise<{ ok: boolean; message: string }> {
  await guardAction("ajustes");
  const { parseRut, getSiiConfig, testSii } = await import("@/lib/sii");
  const { loadCert } = await import("@/lib/sii-xml");
  const text = (k: string) => String(formData.get(k) ?? "").trim();
  const set = (k: string, v: string | null) => v == null
    ? db().query("DELETE FROM settings WHERE k=?", [k])
    : db().query("INSERT INTO settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v=VALUES(v)", [k, v]);
  const rutText = text("rut");
  const rut = rutText ? parseRut(rutText) : null;
  if (rutText && !rut) return { ok: false, message: "El RUT de la empresa no es válido (revisa el dígito verificador)." };
  const envText = text("rut_envia");
  const envia = envText ? parseRut(envText) : null;
  if (envText && !envia) return { ok: false, message: "El RUT del titular del certificado no es válido." };
  // New certificate: must open with its password before it is saved
  const file = formData.get("cert");
  const pass = String(formData.get("cert_pass") ?? "");
  let certRut: string | null = null;
  if (file instanceof File && file.size > 0) {
    if (file.size > 100_000) return { ok: false, message: "El archivo del certificado es demasiado grande (debe ser .pfx o .p12)." };
    const b64 = Buffer.from(await file.arrayBuffer()).toString("base64");
    try {
      const c = loadCert(b64, pass);
      certRut = c.rut;
      await set("sii_cert", b64);
      await set("sii_cert_pass", pass);
      await set("sii_cert_info", JSON.stringify({ name: c.name, rut: c.rut, validTo: c.validTo.toISOString().slice(0, 10) }));
    } catch (e) { return { ok: false, message: (e as Error).message }; }
  } else if (pass) {
    const cur = await getSiiConfig();
    if (cur.cert) {
      try { loadCert(cur.cert, pass); await set("sii_cert_pass", pass); } catch (e) { return { ok: false, message: (e as Error).message }; }
    }
  }
  await set("sii_rut", rut?.full ?? null);
  await set("sii_rut_envia", envia?.full ?? certRut ?? null);
  for (const k of ["razon", "giro", "dir", "comuna", "res_nro", "web"]) await set(`sii_${k}`, text(k) || null);
  const fecha = text("res_fecha");
  await set("sii_res_fecha", /^\d{4}-\d{2}-\d{2}$/.test(fecha) ? fecha : null);
  await set("sii_env", text("env") === "prod" ? "prod" : "cert");
  await set("sii_enabled", formData.get("enabled") ? "1" : "0");
  await set("sii_auto", formData.get("auto") ? "1" : "0");
  revalidatePath("/ajustes");
  if (formData.get("test")) {
    try { await testSii(await getSiiConfig()); return { ok: true, message: "Guardado ✓ · El SII aceptó el certificado (token recibido)." }; }
    catch (e) { return { ok: false, message: `Guardado, pero la prueba con el SII falló: ${(e as Error).message}` }; }
  }
  return { ok: true, message: "Guardado ✓" };
}

/** Uploads a CAF (folios) file downloaded from sii.cl. */
export async function uploadCaf(formData: FormData): Promise<{ ok: boolean; message: string }> {
  await guardAction("ajustes");
  const { addCaf, getSiiConfig } = await import("@/lib/sii");
  const file = formData.get("caf");
  if (!(file instanceof File) || !file.size) return { ok: false, message: "Elige el archivo XML del CAF." };
  if (file.size > 50_000) return { ok: false, message: "El archivo es demasiado grande para ser un CAF." };
  const cfg = await getSiiConfig();
  try {
    const caf = await addCaf(Buffer.from(await file.arrayBuffer()).toString("latin1"), formData.get("env") === "prod" ? "prod" : "cert", cfg.rut);
    revalidatePath("/ajustes");
    return { ok: true, message: `Folios ${caf.desde} a ${caf.hasta} cargados ✓` };
  } catch (e) { return { ok: false, message: (e as Error).message }; }
}

/** Stops using a CAF (folios left in it are not used). */
export async function disableCaf(id: number) {
  await guardAction("ajustes");
  await db().query("UPDATE sii_caf SET active=0 WHERE id=?", [id]);
  revalidatePath("/ajustes");
}

/** Sends boletas waiting for the SII and checks sent ones, now. */
export async function sendBoletasNow(resend = false): Promise<{ ok: boolean; message: string }> {
  await guardAction("ajustes");
  const { sendPendingBoletas, requeueRejectedEnvios } = await import("@/lib/sii");
  try {
    if (resend) await requeueRejectedEnvios();
    const r = await sendPendingBoletas(true);
    revalidatePath("/ajustes");
    return { ok: true, message: `Enviadas ${r.sent} · revisados ${r.checked} envíos` };
  } catch (e) { return { ok: false, message: (e as Error).message }; }
}

/** SII certification: issues the Set de Pruebas boletas (pasted text from the SII) and sends them in one envío. */
export async function runTestSet(text: string, dryRun: boolean): Promise<{ ok: boolean; message: string; cases?: { caso: string; lines: string[] }[] }> {
  await guardAction("ajustes");
  const { parseTestSet, issueTestSet } = await import("@/lib/sii");
  const cases = parseTestSet(text);
  if (!cases.length) return { ok: false, message: "No encontré casos (CASO-1, CASO-2…) en el texto. Pega el archivo completo del SII." };
  const preview = cases.map((c) => ({ caso: c.caso, lines: c.lines.map((l) => `${l.qty}${l.unit ? ` ${l.unit}` : ""} × ${l.name} a $${l.price}${l.exempt ? " (exento)" : ""}`) }));
  if (dryRun) return { ok: true, message: `${cases.length} casos leídos. Revisa y presiona Emitir y enviar.`, cases: preview };
  try {
    const rows = await issueTestSet(cases);
    revalidatePath("/ajustes");
    const sent = rows.filter((r) => r.status === "enviado");
    return sent.length === rows.length
      ? { ok: true, message: `Set enviado al SII ✓ (folios ${rows[0].folio}–${rows[rows.length - 1].folio}, envío N° ${rows[0].trackid}). El SII lo revisa en unos minutos.`, cases: preview }
      : { ok: false, message: `Boletas emitidas, pero el envío falló: ${rows.find((r) => r.detail)?.detail ?? "sin detalle"}. Usa "Enviar pendientes ahora" para reintentar.`, cases: preview };
  } catch (e) { return { ok: false, message: (e as Error).message, cases: preview }; }
}
