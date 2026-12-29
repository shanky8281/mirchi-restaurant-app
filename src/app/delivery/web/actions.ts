"use server";

import { refresh } from "next/cache";
import { db } from "@/lib/pos";
import { setSetting } from "@/lib/uber";
import { getWebStoreConfig } from "@/lib/webstore";
import { getGetnetConfig, getnetReady } from "@/lib/getnet";
import { getCardConfig } from "@/lib/cards";
import { getWebpayConfig, webpayReady, WEBPAY_TEST } from "@/lib/webpay";
import { checkMercadoPagoToken } from "@/lib/mercadopago";
import type { SiteInfo } from "@/lib/site";
import { getShopHours } from "@/lib/hours";
import { BRAND } from "@/lib/brand";
import { guardAction } from "@/lib/auth";

export type Result = { ok: true; message: string } | { ok: false; error: string };

export async function saveWebStore(formData: FormData): Promise<Result> {
  await guardAction("ajustes");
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
  await guardAction("ajustes");
  await setSetting("web_open", open ? "1" : "0");
  refresh();
  return { ok: true, message: open ? "Tienda abierta: ya pueden pedir" : "Tienda cerrada: no se reciben pedidos web" };
}

export async function saveSite(site: SiteInfo): Promise<Result> {
  await guardAction("ajustes");
  try {
    const t = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max) || null;
    const url = (v: unknown) => { const u = String(v ?? "").trim(); return /^(\/img\/[0-9a-f-]{36}|https:\/\/[^\s"']+)$/.test(u) ? u : null; };
    const link = (v: unknown) => (["/pedir", "/carta", "/#local"].includes(String(v)) ? String(v) : "/pedir");
    await setSetting("site_hero_title", t(site.heroTitle, 80));
    await setSetting("site_tagline", t(site.tagline, 160));
    await setSetting("site_hero_image", url(site.heroImage));
    await setSetting("site_about", t(site.about, 1000));
    if (!(await getShopHours())) await setSetting("site_hours", t(site.hours, 400));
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
  await guardAction("ajustes");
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
  await guardAction("ajustes");
  try {
    const s = (k: string) => String(formData.get(k) ?? "").trim();
    await setSetting("getnet_login", s("login") || null);
    // Empty secret = keep the saved one (it is never sent back to the browser)
    if (s("secret")) await setSetting("getnet_secret", s("secret"));
    const before = await getGetnetConfig();
    const env = s("env") === "production" ? "production" : "test";
    await setSetting("getnet_env", env);
    // Pasting the production keys means wanting to charge with them: offer it right away
    if (env === "production" && (s("secret") || before.env !== "production") && getnetReady(before)) await setSetting("getnet_on", "1");
    refresh();
    return { ok: true, message: getnetReady(await getGetnetConfig()) ? `Getnet guardado. ${(await getGetnetConfig()).on ? "Ya aparece en la tienda: haz un pedido de prueba." : "Falta activarlo en la tienda."}` : "Guardado. Falta el login o la clave secreta." };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function disconnectGetnet(): Promise<Result> {
  await guardAction("ajustes");
  await db().query("DELETE FROM settings WHERE k IN ('getnet_login','getnet_secret')");
  refresh();
  return { ok: true, message: `Getnet desconectado.${await pausedNote()}` };
}

/** Getnet Click: customers save a card and pay with one tap. Its keys are not the ones of Web Checkout. */
export async function saveCardKeys(formData: FormData): Promise<Result> {
  await guardAction("ajustes");
  try {
    const s = (k: string) => String(formData.get(k) ?? "").trim();
    await setSetting("getnet_click_login", s("login") || null);
    if (s("secret")) await setSetting("getnet_click_secret", s("secret"));
    await setSetting("getnet_click_env", s("env") === "production" ? "production" : "test");
    const pesos = (k: string) => String(Number(s(k).replace(/\D/g, "")) || 0);
    await setSetting("card_discount", pesos("discount"));
    await setSetting("card_discount_min", pesos("discountMin"));
    await setSetting("card_discount_once", formData.get("discountOnce") === "on" ? "1" : "0");
    refresh();
    const c = await getCardConfig();
    return { ok: true, message: !getnetReady(c) ? "Guardado. Falta el login o la clave secreta." : c.on ? "Getnet Click guardado." : "Getnet Click guardado. Falta activarlo en la tienda." };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function disconnectCards(): Promise<Result> {
  await guardAction("ajustes");
  await db().query("DELETE FROM settings WHERE k IN ('getnet_click_login','getnet_click_secret','getnet_click_on')");
  refresh();
  return { ok: true, message: "Getnet Click desconectado." };
}

/** Offers a gateway to customers, or hides it and keeps its keys for later. */
export async function setGatewayOn(gateway: "mercadopago" | "webpay" | "getnet" | "getnet_click", on: boolean): Promise<Result> {
  await guardAction("ajustes");
  if (gateway !== "mercadopago" && gateway !== "webpay" && gateway !== "getnet" && gateway !== "getnet_click") return { ok: false, error: "Medio de pago desconocido." };
  // Kept as "1" / "0": without a choice Mercado Pago is on and the other two are off
  await setSetting(gateway === "mercadopago" ? "mp_on" : `${gateway}_on`, on ? "1" : "0");
  refresh();
  const name = gateway === "mercadopago" ? "Mercado Pago" : gateway === "webpay" ? "Webpay" : gateway === "getnet_click" ? "Pago con tarjeta guardada" : "Getnet";
  return { ok: true, message: on ? `${name} activado en la tienda` : `${name} apagado. Sus claves quedan guardadas.${await pausedNote()}` };
}

/** Delivery orders are always paid online: say so when the last gateway is gone. */
async function pausedNote() {
  return (await getWebStoreConfig()).online ? "" : " Los pedidos con delivery por la web quedan pausados.";
}

export async function saveMercadoPago(formData: FormData): Promise<Result> {
  await guardAction("ajustes");
  try {
    const token = String(formData.get("token") ?? "").trim();
    if (!token) return { ok: false, error: "Pega el Access Token de Mercado Pago." };
    if (!/^(APP_USR|TEST)-[\w-]{20,}$/.test(token)) return { ok: false, error: "Ese no es un Access Token: empieza con APP_USR- y es largo. La Public Key y el Client Secret no sirven aquí." };
    const { account, test } = await checkMercadoPagoToken(token, { brand: BRAND.name, domain: BRAND.domain });
    await setSetting("mp_token", token);
    await setSetting("mp_account", account);
    await setSetting("mp_test", test ? "1" : null);
    refresh();
    return { ok: true, message: test ? "Mercado Pago conectado en modo prueba." : "Mercado Pago conectado. Ya puedes recibir pagos reales." };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function disconnectMercadoPago(): Promise<Result> {
  await guardAction("ajustes");
  await db().query("DELETE FROM settings WHERE k IN ('mp_token','mp_account','mp_test')");
  refresh();
  return { ok: true, message: `Mercado Pago desconectado.${await pausedNote()}` };
}

export async function saveWebpay(formData: FormData): Promise<Result> {
  await guardAction("ajustes");
  try {
    const s = (k: string) => String(formData.get(k) ?? "").trim();
    const env = s("env") === "production" ? "production" : "test";
    const code = s("code").replace(/\D/g, "");
    if (code && code.length !== 12) return { ok: false, error: "El código de comercio tiene 12 números." };
    if (env === "production" && code === WEBPAY_TEST.code) return { ok: false, error: "Ese es el código de prueba. Para Producción usa el código de comercio que te dio Transbank." };
    const before = await getWebpayConfig();
    await setSetting("webpay_code", code || null);
    // Empty key = keep the saved one (it is never sent back to the browser), unless the commerce code changed
    if (s("key")) await setSetting("webpay_key", s("key"));
    else if (code !== (before.code ?? "")) await setSetting("webpay_key", null);
    await setSetting("webpay_env", env);
    refresh();
    return { ok: true, message: webpayReady(await getWebpayConfig()) ? `Webpay guardado. ${(await getWebpayConfig()).on ? "Haz un pedido de prueba." : "Falta activarlo en la tienda."}` : "Guardado. Falta el código de comercio o la API Key." };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** Fills in Transbank's public test commerce, so payments can be tried right away. */
export async function applyWebpayTest(): Promise<Result> {
  await guardAction("ajustes");
  await setSetting("webpay_code", WEBPAY_TEST.code);
  await setSetting("webpay_key", WEBPAY_TEST.key);
  await setSetting("webpay_env", "test");
  refresh();
  return { ok: true, message: "Webpay en modo prueba con el comercio de prueba de Transbank" };
}

export async function disconnectWebpay(): Promise<Result> {
  await guardAction("ajustes");
  await db().query("DELETE FROM settings WHERE k IN ('webpay_code','webpay_key')");
  refresh();
  return { ok: true, message: `Webpay desconectado.${await pausedNote()}` };
}
