"use server";
import { revalidatePath } from "next/cache";
import { getTab, db } from "@/lib/pos";
import { toBill, type BillData } from "@/lib/bill";
import { guardAction } from "@/lib/auth";

/** Full detail of one cuenta for the dashboard / Cuentas popup. */
export async function getBill(id: string): Promise<BillData | null> {
  await guardAction();
  const t = await getTab(id);
  return t ? (toBill(t) as unknown as BillData) : null;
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

/** Boletas SII (LibreDTE) settings. The key is only replaced when a new one is typed. */
export async function saveSii(formData: FormData): Promise<{ ok: boolean; message: string }> {
  await guardAction("ajustes");
  const { parseRut, getSiiConfig, testSii } = await import("@/lib/sii");
  const rutText = String(formData.get("rut") ?? "").trim();
  const rut = rutText ? parseRut(rutText) : null;
  if (rutText && !rut) return { ok: false, message: "El RUT no es válido (revisa el dígito verificador)." };
  const set = (k: string, v: string | null) => v == null
    ? db().query("DELETE FROM settings WHERE k=?", [k])
    : db().query("INSERT INTO settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v=VALUES(v)", [k, v]);
  await set("sii_rut", rut?.full ?? null);
  const key = String(formData.get("key") ?? "").trim();
  if (key) await set("sii_key", key);
  await set("sii_enabled", formData.get("enabled") ? "1" : "0");
  await set("sii_auto", formData.get("auto") ? "1" : "0");
  revalidatePath("/ajustes");
  if (formData.get("test")) {
    try { await testSii(await getSiiConfig()); return { ok: true, message: "Guardado ✓ · LibreDTE respondió bien." }; }
    catch (e) { return { ok: false, message: `Guardado, pero la prueba falló: ${(e as Error).message}` }; }
  }
  return { ok: true, message: "Guardado ✓" };
}
