"use server";

import { refresh } from "next/cache";
import { db } from "@/lib/pos";
import { setSetting } from "@/lib/uber";
import { getGetnetConfig, getnetReady } from "@/lib/getnet";
import type { SiteInfo } from "@/lib/site";

export type Result = { ok: true; message: string } | { ok: false; error: string };

export async function saveWebStore(formData: FormData): Promise<Result> {
  try {
    const s = (k: string) => String(formData.get(k) ?? "").trim();
    const on = (k: string) => (formData.get(k) === "on" ? "1" : "0");
    const num = (k: string) => String(Math.max(0, Number(s(k).replace(/\D/g, "")) || 0));
    await setSetting("web_open", on("open"));
    await setSetting("web_pickup", on("pickup"));
    await setSetting("web_delivery", on("delivery"));
    await setSetting("web_pay_local", on("payLocal"));
    await setSetting("web_delivery_fee", num("deliveryFee"));
    await setSetting("web_min_order", num("minOrder"));
    await setSetting("web_eta_pickup", s("etaPickup").slice(0, 40));
    await setSetting("web_eta_delivery", s("etaDelivery").slice(0, 40));
    await setSetting("web_message", s("message").slice(0, 300) || null);
    refresh();
    return { ok: true, message: "Tienda guardada" };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** Quick switch from the top of the page: open / close the web store. */
export async function setWebOpen(open: boolean): Promise<Result> {
  await setSetting("web_open", open ? "1" : "0");
  refresh();
  return { ok: true, message: open ? "Tienda abierta: ya pueden pedir" : "Tienda cerrada: no se reciben pedidos web" };
}

export async function saveSite(site: SiteInfo): Promise<Result> {
  try {
    const t = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max) || null;
    const url = (v: unknown) => { const u = String(v ?? "").trim(); return /^(\/img\/[0-9a-f-]{36}|https:\/\/[^\s"']+)$/.test(u) ? u : null; };
    const link = (v: unknown) => (["/pedir", "/carta", "/#local"].includes(String(v)) ? String(v) : "/pedir");
    await setSetting("site_hero_title", t(site.heroTitle, 80));
    await setSetting("site_tagline", t(site.tagline, 160));
    await setSetting("site_hero_image", url(site.heroImage));
    await setSetting("site_about", t(site.about, 1000));
    await setSetting("site_hours", t(site.hours, 400));
    await setSetting("site_phone", t(site.phone, 40));
    await setSetting("site_whatsapp", t(site.whatsapp, 40));
    await setSetting("site_instagram", t(site.instagram, 100));
    await setSetting("site_facebook", t(site.facebook, 150));
    await setSetting("site_tiktok", t(site.tiktok, 100));
    await setSetting("web_address", t(site.address, 200));
    const promos = (Array.isArray(site.promos) ? site.promos : []).slice(0, 8)
      .map((p) => ({ title: t(p.title, 80) ?? "", text: t(p.text, 300) ?? "", image: url(p.image) ?? "", button: t(p.button, 30) ?? "", link: link(p.link) }))
      .filter((p) => p.title);
    await setSetting("site_promos", JSON.stringify(promos));
    refresh();
    return { ok: true, message: "Sitio web guardado" };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function saveGoogleLogin(formData: FormData): Promise<Result> {
  try {
    const id = String(formData.get("clientId") ?? "").trim();
    if (id && !/^[\w.-]+\.apps\.googleusercontent\.com$/.test(id)) return { ok: false, error: "El Client ID termina en .apps.googleusercontent.com. Revisa que lo copiaste completo." };
    await setSetting("google_client_id", id || null);
    refresh();
    return { ok: true, message: id ? "Ingreso con Google activado. Pruébalo en la tienda." : "Ingreso con Google apagado" };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function saveGetnet(formData: FormData): Promise<Result> {
  try {
    const s = (k: string) => String(formData.get(k) ?? "").trim();
    await setSetting("getnet_login", s("login") || null);
    // Empty secret = keep the saved one (it is never sent back to the browser)
    if (s("secret")) await setSetting("getnet_secret", s("secret"));
    await setSetting("getnet_env", s("env") === "production" ? "production" : "test");
    refresh();
    return { ok: true, message: getnetReady(await getGetnetConfig()) ? "Getnet guardado. Haz un pedido de prueba." : "Guardado. Falta el login o la clave secreta." };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function disconnectGetnet(): Promise<Result> {
  await db().query("DELETE FROM settings WHERE k IN ('getnet_login','getnet_secret')");
  refresh();
  return { ok: true, message: "Getnet desconectado. Los pedidos con delivery por la web quedan pausados." };
}
