import { connection } from "next/server";
import { currentStaff } from "@/lib/auth";
import { Nav } from "./Nav";

/** The staff menu, showing only the pages the signed-in person may open. */
export async function StaffNav() {
  await connection();
  let staff = null;
  try { staff = await currentStaff(); } catch { /* database not reachable: the page itself says so */ }
  return <Nav perms={staff?.perms ?? []} user={staff && !staff.master ? { name: staff.name, role: staff.role } : staff ? { name: "Clave maestra", role: "admin" } : null} />;
}
