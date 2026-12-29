"use server";

import { refresh } from "next/cache";
import { getDirectConfig, directConnected, directReady, quoteDelivery, saveDirectSetting as set } from "@/lib/uber-direct";
import { guardAction } from "@/lib/auth";

export type Result = { ok: true; message: string } | { ok: false; error: string };

export async function saveDirect(formData: FormData): Promise<Result> {
  await guardAction("ajustes");
  try {
    const s = (k: string) => String(formData.get(k) ?? "").trim();
    const keepSecret = async (k: string, v: string) => { if (v) await set(k, v); }; // empty = keep the saved one
    const coord = (k: string) => { const v = s(k).replace(",", "."); return v && Number.isFinite(Number(v)) ? v : null; };
    await set("udirect_client_id", s("clientId") || null);
    await keepSecret("udirect_client_secret", s("clientSecret"));
    await set("udirect_customer_id", s("customerId") || null);
    await keepSecret("udirect_signing_key", s("signingKey"));
    await set("udirect_pickup_name", s("pickupName").slice(0, 80) || null);
    await set("udirect_pickup_phone", s("pickupPhone").slice(0, 30) || null);
    await set("udirect_pickup_street", s("pickupStreet").slice(0, 200) || null);
    await set("udirect_pickup_comuna", s("pickupComuna").slice(0, 60) || null);
    await set("udirect_pickup_region", s("pickupRegion").slice(0, 60) || null);
    await set("udirect_pickup_lat", coord("pickupLat"));
    await set("udirect_pickup_lng", coord("pickupLng"));
    await set("udirect_pickup_notes", s("pickupNotes").slice(0, 200) || null);
    await set("udirect_prep_minutes", String(Math.min(120, Math.max(0, Number(s("prepMinutes")) || 0))));
    await set("udirect_fee_mode", s("feeMode") === "fixed" ? "fixed" : "uber");
    await set("udirect_fee_scale", ["1", "100"].includes(s("feeScale")) ? s("feeScale") : "auto");
    await set("udirect_robo", formData.get("robo") === "on" ? "1" : "0");
    await set("udirect_enabled", formData.get("enabled") === "on" ? "1" : "0");
    refresh();
    const cfg = await getDirectConfig();
    if (!directConnected(cfg)) return { ok: true, message: "Guardado. Faltan el Client ID, el Client Secret o el Customer ID." };
    if (!directReady(cfg)) return { ok: true, message: "Guardado. Falta la dirección o el teléfono del local." };
    return { ok: true, message: cfg.enabled ? "Guardado. Los pedidos web con delivery usan Uber Direct." : "Guardado. Activa “Usar Uber Direct” cuando quieras." };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** "Probar cotización": asks Uber the price to a test address, without booking anything. */
export async function testQuote(street: string, comuna: string): Promise<Result & { raw?: number }> {
  await guardAction("ajustes");
  try {
    const cfg = await getDirectConfig();
    if (!directReady(cfg)) return { ok: false, error: "Primero guarda las credenciales y la dirección del local." };
    const q = await quoteDelivery(cfg, { street, comuna });
    return {
      ok: true, raw: q.rawFee,
      message: `Uber cobra $${q.fee.toLocaleString("es-CL")} (Uber envió ${q.rawFee} ${q.currency || ""})${q.etaMinutes ? `, llega en unos ${q.etaMinutes} min` : ""}. Cotización ${q.id}.`,
    };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function disconnectDirect(): Promise<Result> {
  await guardAction("ajustes");
  for (const k of ["udirect_enabled", "udirect_client_id", "udirect_client_secret", "udirect_customer_id", "udirect_signing_key", "udirect_token", "udirect_token_exp"]) await set(k, null);
  refresh();
  return { ok: true, message: "Uber Direct desconectado. El delivery web vuelve al costo fijo." };
}
