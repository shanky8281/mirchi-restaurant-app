"use server";

import { randomUUID, randomInt } from "node:crypto";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { db, q, getTab, getDineInMenuId, getStoreId, getMenuRoles, menuForTab } from "@/lib/pos";
import { guardAction } from "@/lib/auth";
import { canSetFee, isDeliveryFee } from "@/lib/bill";
import { SISTER } from "@/lib/brand";
import { getSisterMenu, orderReadyIfDone, syncSister } from "@/lib/sister";

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const newCode = () => Array.from({ length: 4 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join("");

async function requireOpenTab(tabId: string) {
  const [t] = await q<{ status: string }>("SELECT status FROM tabs WHERE id=?", [tabId]);
  if (!t) throw new Error("La cuenta no existe.");
  if (t.status !== "open") throw new Error("La cuenta ya está cerrada.");
}

/** Opens a tab on a table (or returns the one already open there) and goes to it. */
export async function openTableTab(tableId: string) {
  await guardAction("mesas");
  const [existing] = await q<{ id: string }>(
    "SELECT t.id FROM tabs t JOIN tab_tables tt ON tt.tab_id=t.id WHERE tt.table_id=? AND t.status='open' LIMIT 1", [tableId]);
  if (existing) redirect(`/cuenta/${existing.id}`);
  const [table] = await q<{ store_id: string | null }>("SELECT store_id FROM dining_tables WHERE id=?", [tableId]);
  const storeId = table?.store_id ?? (await getStoreId());
  if (!storeId) throw new Error("No hay local configurado. Importa los datos de Justo en /setup.");
  const id = randomUUID();
  await db().query("INSERT INTO tabs (id, store_id, code, type, origin, service, menu_id) VALUES (?,?,?,'mesa','pos','enMesa',?)",
    [id, storeId, newCode(), await getDineInMenuId()]);
  await db().query("INSERT INTO tab_tables (tab_id, table_id) VALUES (?,?)", [id, tableId]);
  redirect(`/cuenta/${id}`);
}

/** Opens a tab without a table (counter / takeaway). */
export async function openVirtualTab(formData: FormData) {
  await guardAction("mesas");
  const storeId = await getStoreId();
  if (!storeId) throw new Error("No hay local configurado. Importa los datos de Justo en /setup.");
  const service = formData.get("service") === "paraLlevar" ? "paraLlevar" : "paraServir";
  const name = String(formData.get("name") ?? "").trim() || null;
  const id = randomUUID();
  await db().query("INSERT INTO tabs (id, store_id, code, type, origin, service, customer_name, menu_id) VALUES (?,?,?,'virtual','pos',?,?,?)",
    [id, storeId, newCode(), service, name, await getDineInMenuId()]);
  redirect(`/cuenta/${id}`);
}

export type NewItem = { productId: string; quantity: number; comment?: string; modifiers: { optionId: string; quantity: number }[]; /** A dish of the other restaurant. */ sister?: boolean };

export async function addItem(tabId: string, item: NewItem) {
  await guardAction("mesas", "delivery");
  await requireOpenTab(tabId);
  const [tabInfo] = await q<{ service: string; channel: string | null }>("SELECT service, channel FROM tabs WHERE id=?", [tabId]);
  const { menuId, channel } = await menuForTab(tabInfo);
  if (item.sister) { await addSisterItem(tabId, item, channel); refresh(); return; }
  const [p] = await q<{ name: string; price: number }>(
    "SELECT p.name, pp.price FROM products p JOIN product_prices pp ON pp.product_id=p.id AND pp.menu_id=? WHERE p.id=?", [menuId, item.productId]);
  if (!p) throw new Error("Producto no disponible en este menú.");
  const qty = Math.max(1, Math.floor(item.quantity || 1));
  // Same plain product still not sent to the kitchen: just add to its quantity
  if (!item.modifiers.length && !item.comment?.trim()) {
    const [same] = await q<{ id: string }>(`SELECT i.id FROM tab_items i WHERE i.tab_id=? AND i.product_id=? AND i.sent_to_kitchen_at IS NULL
      AND i.voided_at IS NULL AND i.comment IS NULL AND NOT EXISTS (SELECT 1 FROM tab_item_modifiers m WHERE m.tab_item_id=i.id) LIMIT 1`, [tabId, item.productId]);
    if (same) {
      await db().query("UPDATE tab_items SET quantity=quantity+? WHERE id=?", [qty, same.id]);
      refresh();
      return;
    }
  }
  const id = randomUUID();
  await db().query("INSERT INTO tab_items (id, tab_id, product_id, name, unit_price, quantity, comment) VALUES (?,?,?,?,?,?,?)",
    [id, tabId, item.productId, p.name, p.price, qty, item.comment?.trim() || null]);
  for (const m of item.modifiers) {
    const [o] = await q<{ name: string; price: number | null; group_name: string | null; group_sort: number | null }>(`
      SELECT o.name, op.price, g.name AS group_name, pm.sort_index AS group_sort FROM modifier_options o
      LEFT JOIN modifier_option_prices op ON op.option_id=o.id AND op.menu_id=?
      LEFT JOIN modifier_groups g ON g.id=o.group_id
      LEFT JOIN product_modifier_groups pm ON pm.group_id=o.group_id AND pm.product_id=?
      WHERE o.id=?`, [menuId, item.productId, m.optionId]);
    if (!o) continue;
    await db().query("INSERT INTO tab_item_modifiers (id, tab_item_id, option_id, name, unit_price, quantity, group_name, group_sort) VALUES (?,?,?,?,?,?,?,?)",
      [randomUUID(), id, m.optionId, o.name, o.price ?? 0, Math.max(1, m.quantity), o.group_name, o.group_sort]);
  }
  refresh();
}

/** A dish of the other restaurant: names and prices come from its menu, and its kitchen gets it when the order is sent. */
async function addSisterItem(tabId: string, item: NewItem, channel: "mesa" | "delivery") {
  const { menu } = await getSisterMenu(channel);
  const p = menu.products.find((x) => x.id === item.productId);
  if (!p) throw new Error(`Producto no disponible en el menú de ${SISTER.name}.`);
  const qty = Math.max(1, Math.floor(item.quantity || 1));
  if (!item.modifiers.length && !item.comment?.trim()) {
    const [same] = await q<{ id: string }>(`SELECT i.id FROM tab_items i WHERE i.tab_id=? AND i.brand=? AND i.sister_product_id=? AND i.unit_price=? AND i.sent_to_kitchen_at IS NULL
      AND i.voided_at IS NULL AND i.comment IS NULL AND NOT EXISTS (SELECT 1 FROM tab_item_modifiers m WHERE m.tab_item_id=i.id) LIMIT 1`, [tabId, SISTER.key, p.id, p.price]);
    if (same) { await db().query("UPDATE tab_items SET quantity=quantity+? WHERE id=?", [qty, same.id]); return; }
  }
  const id = randomUUID();
  await db().query("INSERT INTO tab_items (id, tab_id, brand, sister_product_id, name, unit_price, quantity, comment) VALUES (?,?,?,?,?,?,?,?)",
    [id, tabId, SISTER.key, p.id, p.name, p.price, qty, item.comment?.trim() || null]);
  for (const m of item.modifiers) {
    const sort = p.groups.findIndex((g) => menu.groups[g]?.options.some((o) => o.id === m.optionId));
    const group = menu.groups[p.groups[sort]];
    const o = group?.options.find((x) => x.id === m.optionId);
    if (!o) continue;
    await db().query("INSERT INTO tab_item_modifiers (id, tab_item_id, name, unit_price, quantity, group_name, group_sort) VALUES (?,?,?,?,?,?,?)",
      [randomUUID(), id, o.name, o.price, Math.max(1, m.quantity), group.name, sort]);
  }
}

/** Changes quantity of an item not yet sent to the kitchen. */
export async function setItemQuantity(itemId: string, quantity: number) {
  await guardAction("mesas", "delivery");
  const [i] = await q<{ tab_id: string; sent_to_kitchen_at: Date | null }>("SELECT tab_id, sent_to_kitchen_at FROM tab_items WHERE id=?", [itemId]);
  if (!i) return;
  await requireOpenTab(i.tab_id);
  if (i.sent_to_kitchen_at) throw new Error("Este producto ya salió a cocina: agrega uno nuevo o anúlalo.");
  if (quantity <= 0) await db().query("DELETE FROM tab_items WHERE id=?", [itemId]);
  else await db().query("UPDATE tab_items SET quantity=? WHERE id=?", [Math.floor(quantity), itemId]);
  refresh();
}

/** Removes an item. Items already sent to the kitchen are voided with a reason (kept for audit). */
export async function removeItem(itemId: string, reason?: string) {
  await guardAction("mesas", "delivery");
  const [i] = await q<{ tab_id: string; sent_to_kitchen_at: Date | null }>("SELECT tab_id, sent_to_kitchen_at FROM tab_items WHERE id=?", [itemId]);
  if (!i) return;
  await requireOpenTab(i.tab_id);
  if (!i.sent_to_kitchen_at) await db().query("DELETE FROM tab_items WHERE id=?", [itemId]);
  else {
    await guardAction("anular", "descuentos"); // already cooking: only who may void or discount
    if (!reason?.trim()) throw new Error("Indica el motivo para anular un producto que ya salió a cocina.");
    await db().query("UPDATE tab_items SET voided_at=NOW(), void_reason=? WHERE id=?", [reason.trim(), itemId]);
    void syncSister();
  }
  refresh();
}

export async function sendToKitchen(tabId: string) {
  await guardAction("mesas", "delivery");
  await requireOpenTab(tabId);
  await db().query("UPDATE tab_items SET sent_to_kitchen_at=NOW() WHERE tab_id=? AND sent_to_kitchen_at IS NULL AND voided_at IS NULL", [tabId]);
  await syncSister(); // dishes of the other restaurant go to its kitchen (the bill warns if they could not)
  refresh();
}

/** The Despacho of a takeaway or phone order (0 takes it off). It is a line of the bill that the kitchen never sees. Returns the reason when refused (thrown texts don't reach the screen). */
export async function setDeliveryFee(tabId: string, amount: number): Promise<{ error?: string }> {
  await guardAction("mesas", "delivery");
  await requireOpenTab(tabId);
  const fee = Math.round(amount);
  if (!(fee >= 0 && fee <= 100_000)) return { error: "El despacho debe estar entre $0 y $100.000." };
  const tab = await getTab(tabId);
  if (!tab || !canSetFee(tab)) return { error: "El despacho de este pedido no se cambia aquí." };
  const [line, ...extra] = tab.items.filter((i) => isDeliveryFee(i.name));
  const now = [line, ...extra].reduce((s, i) => s + (i ? i.unit_price * i.quantity : 0), 0);
  if (tab.paid > 0 && tab.balance + fee - now < 0) return { error: "La cuenta ya tiene pagos: anula primero el pago para bajar el despacho." };
  if (extra.length || (line && !fee)) await db().query("DELETE FROM tab_items WHERE id IN (?)", [(fee ? extra : [line, ...extra]).map((i) => i.id)]);
  if (fee && line) await db().query("UPDATE tab_items SET unit_price=?, quantity=1 WHERE id=?", [fee, line.id]);
  else if (fee) await db().query("INSERT INTO tab_items (id, tab_id, product_id, name, unit_price, quantity, sent_to_kitchen_at, kitchen_status) VALUES (?,?,NULL,'Despacho',?,1,NOW(),'served')", [randomUUID(), tabId, fee]);
  refresh();
  return {};
}

export async function setGuests(tabId: string, guests: number) {
  await guardAction("mesas");
  await requireOpenTab(tabId);
  await db().query("UPDATE tabs SET guests=? WHERE id=?", [Math.max(1, Math.floor(guests)), tabId]);
  refresh();
}

export async function moveToTable(tabId: string, tableId: string) {
  await guardAction("mesas");
  await requireOpenTab(tabId);
  const [busy] = await q<{ id: string }>(
    "SELECT t.id FROM tabs t JOIN tab_tables tt ON tt.tab_id=t.id WHERE tt.table_id=? AND t.status='open' AND t.id<>?", [tableId, tabId]);
  if (busy) throw new Error("Esa mesa ya tiene una cuenta abierta.");
  await db().query("DELETE FROM tab_tables WHERE tab_id=?", [tabId]);
  await db().query("INSERT INTO tab_tables (tab_id, table_id) VALUES (?,?)", [tabId, tableId]);
  await db().query("UPDATE tabs SET type='mesa', service='enMesa' WHERE id=?", [tabId]);
  void syncSister();
  refresh();
}

export async function addPayment(tabId: string, methodId: string, amount: number, tip: number) {
  await guardAction("cobrar");
  await requireOpenTab(tabId);
  const a = Math.round(amount), t = Math.max(0, Math.round(tip || 0));
  if (!(a > 0)) throw new Error("El monto debe ser mayor a cero.");
  const tab = await getTab(tabId);
  if (tab && a > tab.balance) throw new Error("El pago es mayor que el saldo pendiente.");
  await db().query("INSERT INTO tab_payments (id, tab_id, method_id, amount, tip_amount) VALUES (?,?,?,?,?)", [randomUUID(), tabId, methodId, a, t]);
  refresh();
}

export async function voidPayment(paymentId: string) {
  await guardAction("descuentos");
  const [p] = await q<{ tab_id: string }>("SELECT tab_id FROM tab_payments WHERE id=?", [paymentId]);
  if (!p) return;
  await requireOpenTab(p.tab_id);
  await db().query("UPDATE tab_payments SET voided_at=NOW() WHERE id=?", [paymentId]);
  refresh();
}

export async function addDiscount(tabId: string, name: string, amount: number) {
  await guardAction("descuentos");
  await requireOpenTab(tabId);
  const a = Math.round(amount);
  if (!(a > 0)) throw new Error("El descuento debe ser mayor a cero.");
  await db().query("INSERT INTO tab_discounts (id, tab_id, name, amount) VALUES (?,?,?,?)", [randomUUID(), tabId, name.trim() || "Descuento", a]);
  refresh();
}

/** Where the screen goes after a cuenta is closed or voided: its own list (default), Inicio, or nowhere (the side panel of Inicio). */
export type AfterClose = "inicio" | "stay";
function leave(to: string, after?: AfterClose) {
  if (after === "stay") refresh(); else redirect(after === "inicio" ? "/" : to);
}

export async function closeTab(tabId: string, after?: AfterClose) {
  await guardAction("cobrar");
  await requireOpenTab(tabId);
  const tab = await getTab(tabId);
  if (!tab) return;
  if (tab.balance > 0) throw new Error("La cuenta tiene saldo pendiente.");
  if (tab.items.some((i) => !i.sent_to_kitchen_at))
    await db().query("UPDATE tab_items SET sent_to_kitchen_at=NOW() WHERE tab_id=? AND sent_to_kitchen_at IS NULL AND voided_at IS NULL", [tabId]);
  await db().query("UPDATE tabs SET status='closed', closed_at=NOW() WHERE id=?", [tabId]);
  // Served everything that was still on the kitchen screen for this tab
  await db().query("UPDATE tab_items SET kitchen_status='served' WHERE tab_id=? AND kitchen_status='ready'", [tabId]);
  void syncSister();
  if (tab.channel_state) {
    await db().query("UPDATE tabs SET channel_state=IF(channel_state IN ('pending','accepted','ready'),'picked_up',channel_state), state_changed_at=NOW() WHERE id=?", [tabId]);
    return leave("/pedidos", after);
  }
  leave("/mesas", after);
}

export async function voidTab(tabId: string, reason: string, after?: AfterClose) {
  await guardAction("anular");
  await requireOpenTab(tabId);
  if (!reason.trim()) throw new Error("Indica el motivo para anular la cuenta.");
  const tab = await getTab(tabId);
  if (tab && tab.paid > 0) throw new Error("Anula primero los pagos de la cuenta.");
  await db().query("UPDATE tabs SET status='voided', closed_at=NOW(), void_reason=? WHERE id=?", [reason.trim(), tabId]);
  void syncSister();
  leave("/mesas", after);
}

export async function setKitchenStatus(itemIds: string[], status: "new" | "preparing" | "ready" | "served") {
  if (!itemIds.length) return;
  // Cooks mark Listo in Cocina; waiters serve table orders from Mesas once they are Listo
  if (status !== "served") await guardAction("cocina");
  else {
    const [d] = await q<{ n: number }>(`SELECT (SELECT COUNT(*) FROM tab_items i JOIN tabs t ON t.id=i.tab_id WHERE i.id IN (?) AND t.channel IS NOT NULL)
      + (SELECT COUNT(*) FROM sister_items i JOIN sister_tabs t ON t.id=i.tab_id WHERE i.id IN (?) AND t.channel IS NOT NULL) AS n`, [itemIds, itemIds]);
    if (Number(d?.n ?? 0) > 0) await guardAction("cocina");
    else {
      await guardAction("entregar");
      const [notReady] = await q<{ n: number }>(`SELECT (SELECT COUNT(*) FROM tab_items WHERE id IN (?) AND kitchen_status<>'ready')
        + (SELECT COUNT(*) FROM sister_items WHERE id IN (?) AND kitchen_status<>'ready') AS n`, [itemIds, itemIds]);
      if (Number(notReady?.n ?? 0) > 0) await guardAction("cocina"); // only cooks can skip "Listo"
    }
  }
  await db().query("UPDATE tab_items SET kitchen_status=? WHERE id IN (?) AND (brand IS NULL OR ?='served')", [status, itemIds, status]);
  // Dishes on the other restaurant's bills: its app is told right away
  await db().query("UPDATE sister_items SET kitchen_status=? WHERE id IN (?)", [status, itemIds]);
  void syncSister();
  if (status === "ready" || status === "served") await orderReadyIfDone(itemIds);
  refresh();
}

/** Someone saw an order that arrived already accepted: it stops ringing on every screen. */
export async function markSeen(tabId: string) {
  await guardAction("cocina", "delivery");
  await db().query("UPDATE tabs SET new_alert=0 WHERE id=?", [tabId]);
  refresh();
}

async function saveSetting(k: string, v: string) {
  await db().query("INSERT INTO settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v=VALUES(v)", [k, v]);
}

/** Assign a Justo price list to tables, to web/delivery, or hide it. */
export async function setMenuRole(menuId: string, role: "mesa" | "delivery" | "hidden" | "visible") {
  await guardAction("menu");
  const roles = await getMenuRoles();
  if (role === "mesa") await saveSetting("menu_mesa", menuId);
  if (role === "delivery") await saveSetting("menu_delivery", menuId);
  if (role === "hidden" || role === "visible") {
    const set = new Set(roles.hidden);
    if (role === "hidden") set.add(menuId); else set.delete(menuId);
    await saveSetting("menus_hidden", [...set].join(","));
  }
  refresh();
}

export async function saveCategorySchedule(categoryId: string, channel: "mesa" | "delivery", mode: "always" | "never" | "schedule", days: number[], fromMinute: number, toMinute: number) {
  await guardAction("menu");
  const d = [...new Set(days.filter((x) => x >= 1 && x <= 7))].sort().join(",") || "1,2,3,4,5,6,7";
  const from = Math.max(0, Math.min(1440, Math.round(fromMinute))), to = Math.max(0, Math.min(1440, Math.round(toMinute)));
  await db().query(`INSERT INTO category_schedules (category_id, channel, mode, days, from_minute, to_minute) VALUES (?,?,?,?,?,?)
    ON DUPLICATE KEY UPDATE mode=VALUES(mode), days=VALUES(days), from_minute=VALUES(from_minute), to_minute=VALUES(to_minute)`,
    [categoryId, channel, mode, d, from, to]);
  refresh();
}

/** Issue the SII boleta of a cuenta (signed by the app, then sent to the SII). Returns the folio or the error text (never throws, so the screen can offer "Cerrar sin boleta"). */
export async function emitBoleta(tabId: string): Promise<{ folio: number } | { error: string }> {
  await guardAction("cobrar");
  const { issueBoleta } = await import("@/lib/sii");
  try {
    const folio = await issueBoleta(tabId);
    refresh();
    return { folio };
  } catch (e) {
    return { error: (e as Error).message };
  }
}
