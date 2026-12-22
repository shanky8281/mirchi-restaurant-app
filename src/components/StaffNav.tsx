import { connection } from "next/server";
import { currentStaff } from "@/lib/auth";
import { canAny } from "@/lib/roles";
import { chatsWaiting } from "@/lib/chat-store";
import { Nav } from "./Nav";

/** The staff menu, showing only the pages the signed-in person may open. */
export async function StaffNav() {
  await connection();
  let staff = null;
  try { staff = await currentStaff(); } catch { /* database not reachable: the page itself says so */ }
  const chats = staff && canAny(staff.perms, ["delivery"]) ? await chatsWaiting() : 0;
  return <Nav badges={{ "/chatbot": chats }} perms={staff?.perms ?? []} user={staff && !staff.master ? { name: staff.name, role: staff.role } : staff ? { name: "Clave maestra", role: "admin" } : null} />;
}
