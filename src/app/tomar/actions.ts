"use server";

import { randomInt, randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import { guardAction } from "@/lib/auth";
import { SISTER } from "@/lib/brand";
import { db, getDineInMenuId, getMenuRoles, getPosMenu, getStoreId, q } from "@/lib/pos";
import { takesOrdersByChat } from "@/lib/roles";
import { getSisterMenu, syncSister } from "@/lib/sister";

export type ChatLine = { /** Made by the chat: the same line sent twice is saved once. */ id: string; productId: string; sister: boolean; quantity: number; note: string; options: { id: string; quantity: number }[] };
export type ChatTarget = { table: string } | { takeaway: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Saves the whole order of the chat on the table's cuenta (opening it if needed) and sends it to the kitchen, all or nothing. */
export async function sendChatOrder(target: ChatTarget, lines: ChatLine[]): Promise<{ tab: string } | { error: string }> {
  try {
    const staff = await guardAction("mesas");
    if (!takesOrdersByChat(staff)) return { error: "El chat de pedidos es solo para Garzón." };
    if (!lines.length || lines.length > 60 || lines.some((l) => !UUID.test(l.id))) return { error: "El pedido está vacío." };

    // A second try after a lost answer: it was already saved
    const [sent] = await q<{ tab_id: string }>("SELECT tab_id FROM tab_items WHERE id IN (?) LIMIT 1", [lines.map((l) => l.id)]);
    if (sent) return { tab: sent.tab_id };

    const roles = await getMenuRoles();
    const own = roles.mesa ? await getPosMenu(roles.mesa, "mesa") : null;
    const other = lines.some((l) => l.sister) ? (await getSisterMenu("mesa")).menu : null;
    const rows = [];
    for (const l of lines) {
      const menu = l.sister ? other : own, p = menu?.products.find((x) => x.id === l.productId);
      if (!menu || !p) return { error: "Un plato ya no está disponible. Quítalo y vuelve a enviarlo." };
      const mods = [];
      for (const [sort, gid] of p.groups.entries()) {
        const g = menu.groups[gid];
        const picked = g.options.flatMap((o) => { const n = l.options.find((x) => x.id === o.id)?.quantity ?? 0; return n > 0 ? [{ o, n: Math.min(Math.floor(n), o.max_qty || 1) }] : []; });
        const count = picked.reduce((s, x) => s + x.n, 0), min = Math.min(g.min_select, g.options.reduce((s, o) => s + (o.max_qty || 1), 0));
        if (count < min || (g.max_select && count > g.max_select)) return { error: `Falta elegir una opción de ${p.name}.` };
        mods.push(...picked.map(({ o, n }) => [randomUUID(), l.id, l.sister ? null : o.id, o.name, o.price, n, g.name, sort]));
      }
      rows.push({ item: [l.id, l.sister ? null : p.id, l.sister ? SISTER.key : null, l.sister ? p.id : null, p.name, p.price, Math.min(99, Math.max(1, Math.floor(l.quantity) || 1)), l.note.trim().slice(0, 500) || null], mods });
    }

    const storeId = await getStoreId(), menuId = await getDineInMenuId();
    const code = Array.from({ length: 4 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join("");
    const conn = await db().getConnection();
    let tab: string = randomUUID();
    try {
      await conn.beginTransaction();
      if ("table" in target) {
        // The table stays locked until the end: two waiters at once share one cuenta
        const [[table]] = await conn.query("SELECT store_id FROM dining_tables WHERE id=? AND active=1 FOR UPDATE", [target.table]) as unknown as [{ store_id: string | null }[]];
        if (!table) { await conn.rollback(); return { error: "Esa mesa ya no existe. Elige otra." }; }
        const [[open]] = await conn.query("SELECT t.id FROM tabs t JOIN tab_tables tt ON tt.tab_id=t.id WHERE tt.table_id=? AND t.status='open' LIMIT 1", [target.table]) as unknown as [{ id: string }[]];
        if (open) tab = open.id;
        else {
          await conn.query("INSERT INTO tabs (id, store_id, code, type, origin, service, menu_id) VALUES (?,?,?,'mesa','pos','enMesa',?)", [tab, table.store_id ?? storeId, code, menuId]);
          await conn.query("INSERT INTO tab_tables (tab_id, table_id) VALUES (?,?)", [tab, target.table]);
        }
      } else {
        await conn.query("INSERT INTO tabs (id, store_id, code, type, origin, service, customer_name, menu_id) VALUES (?,?,?,'virtual','pos','paraLlevar',?,?)", [tab, storeId, code, target.takeaway.trim().slice(0, 100) || null, menuId]);
      }
      for (const { item, mods } of rows) {
        await conn.query("INSERT INTO tab_items (id, product_id, brand, sister_product_id, name, unit_price, quantity, comment, tab_id, sent_to_kitchen_at) VALUES (?,?,?,?,?,?,?,?,?,NOW())", [...item, tab]);
        for (const m of mods) await conn.query("INSERT INTO tab_item_modifiers (id, tab_item_id, option_id, name, unit_price, quantity, group_name, group_sort) VALUES (?,?,?,?,?,?,?,?)", m);
      }
      await conn.commit();
    } catch (e) { await conn.rollback(); throw e; }
    finally { conn.release(); }
    if (other) void syncSister(); // the other kitchen; the cuenta warns if it could not be told
    refresh();
    return { tab };
  } catch (e) {
    console.error("sendChatOrder", e);
    return { error: e instanceof Error && /PIN|permiso/.test(e.message) ? e.message : "No se pudo enviar. Revisa la conexión y toca Enviar otra vez." };
  }
}
