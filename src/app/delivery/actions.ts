"use server";

import { randomUUID, randomInt } from "node:crypto";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { db, q, getStoreId, getMenuRoles, getPosMenu } from "@/lib/pos";
import { CHANNELS } from "@/lib/channels";
import { headers } from "next/headers";
import { getDirectConfig, directActive, requestCourier, cancelCourier } from "@/lib/uber-direct";
import { buildUberMenu, uploadUberMenu, readUberMenu } from "@/lib/uber-menu";
import {
  UBER_CHANNEL, acceptTab, activateStore, removeStoreIntegration, listMerchantStores, denyUberOrder, cancelUberOrder, readyUberOrder,
  getStoreStatus, setStoreStatus, listDeliveryStores, getDeliveryStore, getPosData, setPosIntegration, fetchDeliveryOrder, getToken, getUberConfig, ingestUberOrder, setSetting, type UberOrder,
} from "@/lib/uber";
import {
  RAPPI_CHANNEL, RAPPI_EVENTS, rejectRappiOrder, rappiReadyForPickup, getRappiToken, registerRappiWebhooks, pullRappiOrders, handleNewRappiOrder,
  setSetting as setRappiSetting, type RappiOrder,
} from "@/lib/rappi";
import { justoRejectReasons, pushJusto, rejectInJusto, saveJustoSetting, syncJusto, testJusto, getJustoConfig } from "@/lib/justo";
import { handOver } from "@/lib/hand-over";
import { guardAction } from "@/lib/auth";

export type Result = { ok: true; message?: string } | { ok: false; error: string };
async function run(fn: () => Promise<string | void>): Promise<Result> {
  try {
    const message = await fn();
    refresh();
    return { ok: true, message: message ?? undefined };
  } catch (e) {
    return { ok: false, error: (e as Error).message || "Algo salió mal." };
  }
}

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const newCode = () => Array.from({ length: 4 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join("");

/** Manual order (phone, WhatsApp, or an Uber Eats order typed in from the Uber tablet). Opens the bill to add dishes. */
export async function createDeliveryOrder(formData: FormData) {
  await guardAction("delivery");
  const storeId = await getStoreId();
  if (!storeId) throw new Error("No hay local configurado.");
  const channel = String(formData.get("channel") ?? "telefono");
  if (!CHANNELS.some((c) => c.key === channel)) throw new Error("Origen no válido.");
  const pickup = formData.get("pickup") === "1";
  const s = (k: string) => String(formData.get(k) ?? "").trim() || null;
  const code = (s("code") ?? newCode()).toUpperCase().slice(0, 20);
  const { delivery } = await getMenuRoles();
  const id = randomUUID();
  await db().query(`INSERT INTO tabs (id, store_id, code, type, origin, service, channel, channel_state, customer_name, customer_phone, delivery_address, notes, menu_id, state_changed_at)
    VALUES (?,?,?,'virtual','pos',?,?,'accepted',?,?,?,?,?,NOW())`,
    [id, storeId, code, pickup ? "paraLlevar" : "delivery", channel, s("name"), s("phone"), pickup ? null : s("address"), s("notes"), delivery]);
  redirect(`/cuenta/${id}`);
}

export async function acceptOrder(tabId: string) {
  return run(async () => {
    await guardAction("delivery");
    await acceptTab(tabId);
    // Web delivery with Uber Direct: book the courier now (it arrives when the food should be ready)
    const [t] = await q<{ channel: string | null; service: string; courier_id: string | null; channel_data: string | null }>(
      "SELECT channel, service, courier_id, channel_data FROM tabs WHERE id=?", [tabId]);
    // Only orders placed with an Uber quote (the customer saw and paid Uber's delivery). Others: "Pedir Uber" by hand.
    const quoted = !!t?.channel_data && t.channel_data.includes('"quote"');
    if (t?.channel === "web" && t.service === "delivery" && !t.courier_id && quoted && directActive(await getDirectConfig())) {
      try { await requestCourier(tabId); return "Pedido aceptado y repartidor de Uber pedido"; }
      catch (e) { return `Pedido aceptado, pero no se pudo pedir el Uber: ${(e as Error).message}`; }
    }
    return "Pedido aceptado y enviado a cocina";
  });
}

export async function requestUberCourier(tabId: string) {
  await guardAction("delivery");
  return run(() => requestCourier(tabId));
}

export async function cancelUberCourier(tabId: string) {
  await guardAction("delivery");
  return run(() => cancelCourier(tabId));
}

export async function rejectOrder(tabId: string, reason: string) {
  return run(async () => {
    await guardAction("delivery");
    const [t] = await q<{ channel: string | null; channel_order_id: string | null; justo_tab_id: string | null; channel_state: string | null }>("SELECT channel, channel_order_id, justo_tab_id, channel_state FROM tabs WHERE id=?", [tabId]);
    if (!t) throw new Error("El pedido no existe.");
    const why = reason.trim() || "Rechazado por el local";
    // An Uber order already accepted is cancelled (not denied)
    if (t.channel === UBER_CHANNEL && t.channel_order_id && (t.channel_state === "accepted" || t.channel_state === "ready")) {
      await cancelUberOrder(t.channel_order_id, why);
      await db().query("UPDATE tabs SET channel_state='cancelled', status=IF(status='open','voided',status), void_reason=?, state_changed_at=NOW() WHERE id=?", [why, tabId]);
      return "Pedido cancelado en Uber Eats";
    }
    if (t.justo_tab_id) {
      // Justo wants the delivery app's own value for the reason; our records keep its text
      const option = (await justoRejectReasons(tabId)).find((r) => r.value === reason);
      if (!option) throw new Error("Elige un motivo de la lista.");
      await rejectInJusto(tabId, option.value);
      await db().query("UPDATE tabs SET channel_state='rejected', status='voided', void_reason=?, state_changed_at=NOW() WHERE id=?", [option.label, tabId]);
      return "Pedido rechazado";
    }
    if (t.channel === UBER_CHANNEL && t.channel_order_id) await denyUberOrder(t.channel_order_id, why);
    if (t.channel === RAPPI_CHANNEL && t.channel_order_id) await rejectRappiOrder(t.channel_order_id, why);
    await db().query("UPDATE tabs SET channel_state='rejected', status='voided', void_reason=?, state_changed_at=NOW() WHERE id=?", [why, tabId]);
    return "Pedido rechazado";
  });
}

export async function markReady(tabId: string) {
  return run(async () => {
    await guardAction("delivery");
    await db().query("UPDATE tab_items SET sent_to_kitchen_at=NOW() WHERE tab_id=? AND sent_to_kitchen_at IS NULL AND voided_at IS NULL", [tabId]);
    await db().query("UPDATE tab_items SET kitchen_status='ready' WHERE tab_id=? AND kitchen_status IN ('new','preparing') AND voided_at IS NULL", [tabId]);
    const [t] = await q<{ channel: string | null; channel_order_id: string | null; channel_state: string | null; justo_tab_id: string | null }>("SELECT channel, channel_order_id, channel_state, justo_tab_id FROM tabs WHERE id=?", [tabId]);
    await db().query("UPDATE tabs SET channel_state='ready', state_changed_at=NOW() WHERE id=? AND channel_state IN ('pending','accepted')", [tabId]);
    if (t?.justo_tab_id) void pushJusto().catch(() => null);
    else if (t?.channel === RAPPI_CHANNEL && t.channel_order_id && t.channel_state !== "ready") await rappiReadyForPickup(t.channel_order_id);
    else if (t?.channel === UBER_CHANNEL && t.channel_order_id && t.channel_state !== "ready") await readyUberOrder(t.channel_order_id);
    return "Listo para entregar";
  });
}

/** Handed to the rider / customer. */
export async function markSent(tabId: string) {
  return run(async () => {
    await guardAction("delivery");
    const message = await handOver(tabId);
    void pushJusto().catch(() => null);
    return message;
  });
}

// ───────── Uber Eats settings ─────────
export async function saveUberSettings(formData: FormData) {
  return run(async () => {
    await guardAction("ajustes");
    const s = (k: string) => String(formData.get(k) ?? "").trim();
    await setSetting("uber_client_id", s("clientId") || null);
    // An empty secret field means "keep the saved one" (we never send it back to the browser)
    if (s("clientSecret")) await setSetting("uber_client_secret", s("clientSecret"));
    await setSetting("uber_store_id", s("storeId") || null);
    await setSetting("uber_signing_key", s("signingKey") || null);
    await setSetting("uber_auto_accept", formData.get("autoAccept") === "on" ? "1" : "0");
    await setSetting("uber_env", formData.get("env") === "production" ? "production" : "sandbox");
    await setSetting("uber_token_exp", null);
    await setSetting("uber_token", null);
    return "Datos guardados";
  });
}

export async function testUberConnection() {
  return run(async () => {
    await guardAction("ajustes");
    await getToken(true);
    return "Conexión correcta: Uber aceptó las credenciales.";
  });
}

export async function disconnectUber() {
  return run(async () => {
    await guardAction("ajustes");
    for (const k of ["uber_client_id", "uber_client_secret", "uber_store_id", "uber_auto_accept", "uber_env", "uber_signing_key", "uber_token", "uber_token_exp", "uber_merchant_token", "uber_merchant_refresh", "uber_merchant_exp", "uber_merchant_stores"]) await setSetting(k, null);
    return "Uber Eats desconectado";
  });
}

/** Creates a fake Uber Eats order (never sent to Uber) to try the whole flow. */
export async function simulateUberOrder() {
  return run(async () => {
    await guardAction("ajustes");
    const { delivery } = await getMenuRoles();
    if (!delivery) throw new Error("Elige primero la lista de precios de Delivery en Menú.");
    const menu = await getPosMenu(delivery, "delivery");
    const pool = menu.products.filter((p) => p.price > 0);
    if (!pool.length) throw new Error("No hay platos disponibles en el menú Delivery.");
    const picks = [...pool].sort(() => Math.random() - 0.5).slice(0, Math.min(3, pool.length));
    const money = (n: number) => ({ amount: n, currency_code: "CLP", formatted_amount: `$${n.toLocaleString("es-CL")}` });
    const items = picks.map((p, i) => {
      const qty = i === 0 ? 2 : 1;
      return { id: p.id, title: p.name, quantity: qty, external_data: p.id, special_instructions: i === 0 ? "Bien picante por favor" : null,
        price: { unit_price: money(p.price), total_price: money(p.price * qty) }, selected_modifier_groups: [] };
    });
    const sub = items.reduce((s, i) => s + i.price.total_price.amount, 0);
    const id = `test-${randomUUID()}`;
    const order: UberOrder = {
      id, display_id: id.slice(5, 10).toUpperCase(), current_state: "CREATED", type: "DELIVERY_BY_UBER", placed_at: new Date().toISOString(),
      eater: { first_name: "Cliente", last_name: "P.", phone: "+56 2 2000 0000", phone_code: "123 45 678" },
      cart: { items, special_instructions: "Pedido de prueba" },
      payment: { charges: { sub_total: money(sub), total: money(sub) } },
    };
    const tabId = await ingestUberOrder(order);
    if ((await getUberConfig()).autoAccept) await acceptTab(tabId);
    return "Pedido de prueba creado";
  });
}

export async function refreshMerchantStores() {
  return run(async () => {
    await guardAction("ajustes");
    const list = await listMerchantStores();
    return list.length ? `Uber muestra ${list.length} local(es).` : "Tu cuenta de Uber no tiene locales visibles.";
  });
}

export async function activateUberStore(storeId: string) {
  return run(async () => {
    await guardAction("ajustes");
    await activateStore(storeId);
    return "Integración activada en este local. Los pedidos nuevos llegarán a Delivery.";
  });
}

/** Remove integration on Uber's side (DELETE pos_data), so the store can be connected again from scratch. */
export async function removeUberStore(storeId: string) {
  return run(async () => {
    await guardAction("ajustes");
    await removeStoreIntegration(storeId);
    return "Integración quitada en Uber. Para volver a conectar: “Volver a conectar con Uber Eats” y luego “Activar aquí”.";
  });
}

// ───────── Uber Eats menu ─────────
async function staffOrigin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  return `${/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? "http" : "https"}://${host}`;
}

/** What would be sent, without sending it. */
export async function previewUberMenu(photos: boolean, onlyWeb = false) {
  return run(async () => {
    await guardAction("ajustes");
    const { summary: s } = await buildUberMenu({ origin: await staffOrigin(), photos, onlyWeb });
    return `Se enviarían ${s.items} platos en ${s.categories} categorías, ${s.groups} grupos con ${s.options} opciones${photos ? `, ${s.photos} fotos` : ""}. `
      + `Horarios en Uber: ${s.menus.map((m) => `${m.title} (${m.categories} categorías): ${m.hours}`).join(" | ")}. Precios ×${s.scale}.`;
  });
}

export async function sendMenuToUber(photos: boolean, onlyWeb = false) {
  return run(async () => {
    await guardAction("ajustes");
    const s = await uploadUberMenu({ origin: await staffOrigin(), photos, onlyWeb });
    return `Menú enviado a Uber Eats: ${s.items} platos, ${s.categories} categorías, ${s.options} opciones, ${s.menus.length} horario(s). Uber puede tardar unos minutos en mostrarlo.`;
  });
}

export async function checkUberMenu() {
  return run(async () => {
    await guardAction("ajustes");
    const r = await readUberMenu();
    if (!r.items) return "Uber todavía no tiene platos en este local.";
    const sample = r.sample.map((x) => `${x.name} $${x.price.toLocaleString("es-CL")}`).join(", ");
    return `Uber tiene ${r.items} productos (${r.matched} vienen de esta app) en ${r.categories} categorías y ${r.menus} horario(s).${sample ? ` Ejemplos: ${sample}.` : ""}`;
  });
}

export async function saveUberMenuSettings(formData: FormData) {
  return run(async () => {
    await guardAction("ajustes");
    const scale = String(formData.get("scale") ?? "");
    await setSetting("uber_price_scale", scale === "1" || scale === "100" ? scale : null);
    return "Guardado";
  });
}

// ───────── Rappi ─────────
export async function saveRappiSettings(formData: FormData) {
  return run(async () => {
    await guardAction("ajustes");
    const s = (k: string) => String(formData.get(k) ?? "").trim();
    await setRappiSetting("rappi_client_id", s("clientId") || null);
    if (s("clientSecret")) await setRappiSetting("rappi_client_secret", s("clientSecret"));
    await setRappiSetting("rappi_store_id", s("storeId") || null);
    await setRappiSetting("rappi_domain", s("domain").replace(/\/+$/, "") || null);
    await setRappiSetting("rappi_webhook_secret", s("webhookSecret") || null);
    await setRappiSetting("rappi_auto_accept", formData.get("autoAccept") === "on" ? "1" : "0");
    await setRappiSetting("rappi_env", formData.get("env") === "production" ? "production" : "development");
    await setRappiSetting("rappi_token", null);
    await setRappiSetting("rappi_token_exp", null);
    return "Datos guardados";
  });
}

export async function testRappiConnection() {
  return run(async () => { await getRappiToken(true); return "Conexión correcta: Rappi aceptó las credenciales."; });
    await guardAction("ajustes");
}

export async function registerRappiWebhooksAction() {
  return run(async () => {
    await guardAction("ajustes");
    const events = await registerRappiWebhooks(`${await staffOrigin()}/api/rappi/webhook`);
    return `Webhooks registrados en Rappi: ${events.join(", ")}. Los pedidos nuevos llegarán solos.`;
  });
}

export async function pullRappiOrdersAction() {
  return run(async () => {
    await guardAction("ajustes");
    const n = await pullRappiOrders();
    return n ? `${n} pedido(s) nuevo(s) de Rappi agregados.` : "Rappi no tiene pedidos nuevos.";
  });
}

export async function disconnectRappi() {
  return run(async () => {
    await guardAction("ajustes");
    for (const k of ["rappi_client_id", "rappi_client_secret", "rappi_store_id", "rappi_domain", "rappi_webhook_secret", "rappi_auto_accept", "rappi_env",
      "rappi_token", "rappi_token_exp", ...RAPPI_EVENTS.map((e) => `rappi_secret_${e}`)]) await setRappiSetting(k, null);
    return "Rappi desconectado";
  });
}

/** Fake Rappi order (never sent to Rappi) to try the whole flow. */
export async function simulateRappiOrder() {
  return run(async () => {
    await guardAction("ajustes");
    const { delivery } = await getMenuRoles();
    if (!delivery) throw new Error("Elige primero la lista de precios de Delivery en Menú.");
    const menu = await getPosMenu(delivery, "delivery");
    const pool = menu.products.filter((p) => p.price > 0);
    if (!pool.length) throw new Error("No hay platos disponibles en el menú Delivery.");
    const picks = [...pool].sort(() => Math.random() - 0.5).slice(0, Math.min(3, pool.length));
    const items = picks.map((p, i) => ({ sku: p.id, id: p.id, name: p.name, type: "PRODUCT", quantity: i === 0 ? 2 : 1, price: p.price,
      comments: i === 0 ? "Sin cilantro" : null, subitems: [] }));
    const total = items.reduce((s, i) => s + i.price * i.quantity, 0);
    const order: RappiOrder = {
      order_detail: {
        order_id: `test-${randomUUID()}`, created_at: new Date().toISOString(), delivery_method: "delivery", payment_method: "cc",
        delivery_information: { complete_address: "Av. Providencia 1234", complement: "Depto 501", neighborhood: "Providencia", city: "Santiago" },
        totals: { total_products: total, total_discounts: 0, total_order: total, total_to_pay: 0 }, items, comments: "Pedido de prueba",
      },
      customer: { first_name: "Cliente", last_name: "Rappi", phone_number: "+56 9 0000 0000" },
    };
    await handleNewRappiOrder(order);
    return "Pedido de prueba de Rappi creado";
  });
}

// ───────── Justo (bridge until the delivery apps give us production credentials) ─────────
export async function saveJustoSettings(formData: FormData) {
  return run(async () => {
    await guardAction("ajustes");
    const s = (k: string) => String(formData.get(k) ?? "").trim();
    // Empty key fields mean "keep the saved one" (they are never sent back to the browser)
    if (s("userKey")) await saveJustoSetting("justo_user_key", s("userKey"));
    if (s("appToken")) await saveJustoSetting("justo_app_token", s("appToken"));
    await saveJustoSetting("justo_store_id", s("storeId") || null);
    await saveJustoSetting("justo_close", formData.get("closeInJusto") === "on" ? "1" : null);
    const skip = ["ubereats", "rappi", "pedidosya"].filter((ch) => formData.get(`from_${ch}`) !== "on");
    await saveJustoSetting("justo_skip", skip.length ? skip.join(",") : null);
    return "Datos guardados";
  });
}

export async function testJustoConnection() {
  return run(async () => {
    await guardAction("ajustes");
    const list = await testJusto();
    const names = (here: boolean) => list.filter((c) => c.here === here).map((c) => c.name).join(", ");
    return `Justo aceptó la clave. ${list.length ? `Canales con pedidos en los últimos 7 días. En esta app: ${names(true) || "ninguno"}.${names(false) ? ` En la otra app: ${names(false)}.` : ""}` : "No hay pedidos de apps de delivery en los últimos 7 días."}`;
  });
}

export async function switchJusto(on: boolean) {
  return run(async () => {
    await guardAction("ajustes");
    if (!on) { await saveJustoSetting("justo_on", null); return "Justo desactivado. Los pedidos nuevos ya no llegan desde Justo."; }
    const cfg = await getJustoConfig();
    await testJusto();
    if (!cfg.on) await saveJustoSetting("justo_since", String(Date.now()));
    await saveJustoSetting("justo_last_ok", null);
    await saveJustoSetting("justo_on", "1");
    await syncJusto(true);
    return "Listo. Desde ahora los pedidos nuevos llegan solos a Delivery.";
  });
}

export async function readJustoNow() {
  return run(async () => {
    await guardAction("ajustes");
    const n = await syncJusto(true);
    return n ? `${n} pedido(s) nuevo(s) desde Justo.` : "No hay pedidos nuevos en Justo.";
  });
}

export async function disconnectJusto() {
  return run(async () => {
    await guardAction("ajustes");
    for (const k of ["on", "user_key", "app_token", "store_id", "close", "since", "last_ok", "last_try", "last_error"]) await saveJustoSetting(`justo_${k}`, null);
    return "Justo desconectado";
  });
}

/** Reasons the delivery app takes for an order that came through Justo. */
export async function rejectReasons(tabId: string): Promise<{ label: string; value: string }[] | { error: string }> {
  await guardAction("delivery");
  try { return await justoRejectReasons(tabId); } catch (e) { return { error: (e as Error).message }; }
}

// ───────── Uber Eats store: status, integration, checks ─────────
export async function uberStoreStatus(online: boolean, minutes?: number) {
  return run(async () => {
    await guardAction("delivery");
    const st = await setStoreStatus(online, minutes);
    return st.status === "ONLINE" ? "Local abierto en Uber Eats" : `Local pausado en Uber Eats${st.is_offline_until ? ` hasta ${new Date(st.is_offline_until).toLocaleTimeString("es-CL", { timeZone: "America/Santiago", hour: "2-digit", minute: "2-digit" })}` : ""}`;
  });
}

export async function uberPosIntegration(enabled: boolean) {
  return run(async () => {
    await guardAction("ajustes");
    const { storeId } = await getUberConfig();
    if (!storeId) throw new Error("Primero vincula tu local de Uber Eats.");
    await setPosIntegration(storeId, enabled);
    return enabled ? "Integración de pedidos activada" : "Integración de pedidos desactivada: los pedidos se reciben solo en la tablet de Uber";
  });
}

/** Calls every read endpoint once and reports what Uber answered (for Uber's verification). */
export async function checkUberEndpoints() {
  return run(async () => {
    await guardAction("ajustes");
    const { storeId } = await getUberConfig();
    const lines: string[] = [];
    const tryIt = async (label: string, fn: () => Promise<string>) => {
      try { lines.push(`✓ ${label}: ${await fn()}`); } catch (e) { lines.push(`✗ ${label}: ${(e as Error).message.slice(0, 160)}`); }
    };
    await tryIt("GET /v1/delivery/stores", async () => `${(await listDeliveryStores()).length} local(es)`);
    await tryIt("GET /v1/eats/stores", async () => `${(await listMerchantStores()).length} local(es)`);
    if (storeId) {
      await tryIt("GET /v1/delivery/store/{id}", async () => (await getDeliveryStore(storeId)).name ?? "ok");
      await tryIt("GET /v1/delivery/store/{id}/status", async () => (await getStoreStatus(storeId)).status);
      await tryIt("GET /v1/eats/stores/{id}/pos_data", async () => {
        const p = await getPosData(storeId);
        const on = p.integration_enabled === true || p.pos_integration_enabled === true;
        return `integración ${on ? "activa" : "inactiva"} · Uber: ${JSON.stringify(p).slice(0, 220)}`;
      });
      await tryIt("GET /v2/eats/stores/{id}/menus", async () => { const r = await readUberMenu(); return `${r.items} productos (${r.matched} de esta app), ${r.categories} categorías, ${r.menus} menú(s)`; });
    }
    // Only orders that came straight from this Uber app (orders copied from Justo carry the real Uber id, unknown to the test app)
    const [last] = await q<{ channel_order_id: string }>(`SELECT channel_order_id FROM tabs WHERE channel=? AND channel_order_id NOT LIKE 'test-%'
      AND justo_tab_id IS NULL ORDER BY opened_at DESC LIMIT 1`, [UBER_CHANNEL]);
    if (!last) lines.push("· GET /v1/delivery/order/{id}: se prueba con el próximo pedido de prueba de Uber");
    else await tryIt("GET /v1/delivery/order/{id}", async () => { const o = (await fetchDeliveryOrder(last.channel_order_id)).order; return `${o?.display_id ?? o?.id ?? "?"} (${o?.status ?? o?.state ?? "?"})`; });
    return lines.join("\n");
  });
}
