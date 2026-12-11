"use server";
import { revalidatePath } from "next/cache";
import { getTab, db } from "@/lib/pos";
import { toBill, type BillData } from "@/lib/bill";

/** Full detail of one cuenta for the dashboard / Cuentas popup. */
export async function getBill(id: string): Promise<BillData | null> {
  const t = await getTab(id);
  return t ? (toBill(t) as unknown as BillData) : null;
}

export async function saveBillSettings(formData: FormData) {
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
  const clean = Object.fromEntries(Object.entries(map).filter(([k, v]) => /^[a-z_]+$/.test(k) && /^(none|[a-z]+|custom:[0-9a-f-]{36})$/.test(v)));
  await db().query("INSERT INTO settings (k, v) VALUES ('sound_map', ?) ON DUPLICATE KEY UPDATE v=VALUES(v)", [JSON.stringify(clean)]);
  revalidatePath("/ajustes");
}

export async function deleteCustomSound(id: string) {
  const { getSoundSettings } = await import("@/lib/sound-settings");
  const { custom, map } = await getSoundSettings();
  await db().query("INSERT INTO settings (k, v) VALUES ('sound_custom', ?) ON DUPLICATE KEY UPDATE v=VALUES(v)", [JSON.stringify(custom.filter((c) => c.id !== id))]);
  const fixed = Object.fromEntries(Object.entries(map).map(([k, v]) => [k, v === `custom:${id}` ? "none" : v]));
  await db().query("INSERT INTO settings (k, v) VALUES ('sound_map', ?) ON DUPLICATE KEY UPDATE v=VALUES(v)", [JSON.stringify(fixed)]);
  await db().query("DELETE FROM site_images WHERE id=?", [id]);
  revalidatePath("/ajustes");
}
