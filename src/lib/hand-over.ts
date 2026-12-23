import "server-only";
import { randomUUID } from "node:crypto";
import { db, getTab, q } from "@/lib/pos";

/** Delivery apps pay the restaurant themselves: their orders are charged with the app's payment method. */
const APP_PAYMENT: Record<string, { like: string; name: string }> = {
  ubereats: { like: "%uber%", name: "Uber Eats" }, rappi: { like: "%rappi%", name: "Rappi" }, pedidosya: { like: "%pedidos%ya%", name: "PedidosYa" },
};

/** Handed to the rider / customer. App orders are paid by the app, so they are charged and closed automatically. */
export async function handOver(tabId: string): Promise<string> {
  const tab = await getTab(tabId);
  if (!tab) throw new Error("El pedido no existe.");
  await db().query("UPDATE tab_items SET kitchen_status='served' WHERE tab_id=? AND voided_at IS NULL", [tabId]);
  await db().query("UPDATE tabs SET channel_state='picked_up', state_changed_at=NOW() WHERE id=?", [tabId]);
  if (tab.status !== "open") return "Pedido entregado";
  const [ext] = await q<{ channel_order_id: string | null }>("SELECT channel_order_id FROM tabs WHERE id=?", [tabId]);
  if (ext?.channel_order_id?.startsWith("test-")) {
    // Practice orders never count as sales
    await db().query("UPDATE tabs SET status='voided', void_reason='Pedido de prueba', closed_at=NOW() WHERE id=?", [tabId]);
    return "Pedido de prueba entregado (no cuenta como venta)";
  }
  const app = tab.channel ? APP_PAYMENT[tab.channel] : undefined;
  if (tab.balance > 0 && app) {
    const [method] = await q<{ id: string }>("SELECT id FROM payment_methods WHERE name LIKE ? ORDER BY active DESC, name LIMIT 1", [app.like]);
    if (method) await db().query("INSERT INTO tab_payments (id, tab_id, method_id, amount, tip_amount) VALUES (?,?,?,?,0)", [randomUUID(), tabId, method.id, tab.balance]);
    else return `Entregado. No hay medio de pago “${app.name}”: cobra la cuenta a mano.`;
  } else if (tab.balance > 0) {
    return "Entregado. Falta cobrar la cuenta.";
  }
  await db().query("UPDATE tabs SET status='closed', closed_at=NOW() WHERE id=?", [tabId]);
  return "Pedido entregado y cerrado";
}
