import "server-only";
import { getDb } from "@/lib/db";
import { ensureColumnsOnce } from "@/lib/migrate";
import { kitchenQueue, type KitchenTicket } from "@/lib/pos";
import { syncJustoSoon } from "@/lib/justo";
import { sortDishes } from "@/lib/dish-order";
import { sisterTickets, syncSisterSoon } from "@/lib/sister";

/** Everything still to be cooked here, oldest first, then the orders that are all Listo and wait to be delivered, with the dishes from the other restaurant's cuentas. */
export async function kitchenTickets(): Promise<KitchenTicket[]> {
  await ensureColumnsOnce(getDb()!); // the pages checked that there is a database
  syncSisterSoon();
  void syncJustoSoon(); // also when Cocina is the only screen open, with its sound off
  const [own, shared] = await Promise.all([kitchenQueue(), sisterTickets()]);
  const all = [...own, ...shared];
  const cooked = (t: KitchenTicket) => t.items.every((i) => i.kitchen_status === "ready");
  const since = (t: KitchenTicket) => Math.min(...t.items.map((i) => new Date(i.sent_to_kitchen_at).getTime()));
  all.sort((a, b) => Number(cooked(a)) - Number(cooked(b)) || since(a) - since(b));
  const sorted = await Promise.all(all.map(async (t) => ({ ...t, items: await sortDishes(t.items) })));
  // Plain values (dates as text), as the browser part needs them
  return JSON.parse(JSON.stringify(sorted));
}
