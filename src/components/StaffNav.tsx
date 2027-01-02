import { getT } from "@/lib/lang";
import { connection } from "next/server";
import { currentStaff } from "@/lib/auth";
import { canAny, canSwitchApp } from "@/lib/roles";
import { chatsWaiting } from "@/lib/chat-store";
import { reservasWaiting } from "@/lib/reservas";
import { getPrinter } from "@/lib/printer";
import { getSetting } from "@/lib/pos";
import { keepShopOff } from "@/lib/shop";
import { SHOP_OFF } from "@/lib/shop-rules";
import { PrinterInfo } from "./print";
import { Nav } from "./Nav";
import { RestaurantSwitch } from "./RestaurantSwitch";

/** The logo, with the other restaurant's next to it for the roles that change between both. */
export async function StaffLogo() {
  await connection();
  const staff = await currentStaff().catch(() => null);
  return <RestaurantSwitch both={!!staff && canSwitchApp(staff.role)} pictures={staff?.role === "garzon"} />;
}

/** The staff menu, showing only the pages the signed-in person may open. */
export async function StaffNav() {
  const tr = await getT();
  await connection();
  let staff = null;
  try { staff = await currentStaff(); } catch { /* database not reachable: the page itself says so */ }
  const chats = staff && canAny(staff.perms, ["delivery"]) ? await chatsWaiting() : 0;
  const reservas = staff && canAny(staff.perms, ["mesas", "cobrar"]) ? await reservasWaiting() : 0;
  const shop = staff ? await getSetting(SHOP_OFF).then((v) => ({ on: v !== "1", canSwitch: canAny(staff.perms, ["cobrar", "ajustes"]) })).catch(() => null) : null;
  if (staff) keepShopOff();
  const printer = staff ? await getPrinter().catch(() => null) : null;
  return <><PrinterInfo id={printer?.id ?? null} name={printer?.name ?? null} /><Nav shop={shop} badges={{ "/chatbot": chats, "/reservas": reservas }} perms={staff?.perms ?? []} user={staff && !staff.master ? { name: staff.name, role: staff.role } : staff ? { name: tr("Clave maestra"), role: "admin" } : null} /></>;
}
