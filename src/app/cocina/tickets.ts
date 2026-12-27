import "server-only";
import { kitchenQueue, type KitchenTicket } from "@/lib/pos";
import { syncJustoSoon } from "@/lib/justo";
import { sisterTickets, syncSisterSoon } from "@/lib/sister";

/** Everything still to be cooked here, oldest first, with the dishes from the other restaurant's cuentas. */
export async function kitchenTickets(): Promise<KitchenTicket[]> {
  syncSisterSoon();
  void syncJustoSoon(); // also when Cocina is the only screen open, with its sound off
  const [own, shared] = await Promise.all([kitchenQueue(), sisterTickets()]);
  const since = (t: KitchenTicket) => new Date(t.items[0].sent_to_kitchen_at).getTime();
  // Plain values (dates as text), as the browser part needs them
  return JSON.parse(JSON.stringify([...own, ...shared].sort((a, b) => since(a) - since(b))));
}
