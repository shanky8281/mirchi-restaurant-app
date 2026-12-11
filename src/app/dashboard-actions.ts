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
