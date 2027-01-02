import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { NotConnected } from "@/components/NotConnected";
import { guardPage } from "@/lib/auth";
import { SISTER } from "@/lib/brand";
import { getDb } from "@/lib/db";
import { getT } from "@/lib/lang";
import { floorPlan, getMenuRoles, getPosMenu, withSold, type PosMenu } from "@/lib/pos";
import { takesOrdersByChat } from "@/lib/roles";
import { getSisterMenu } from "@/lib/sister";
import { OrderChat, type ChatDish } from "./OrderChat";

/** The waiter's order chat (Shanky, 2027-01-02): type a dish, pick it, choose the spice, send it to the kitchen and the table. */
export default async function TomarPage() {
  const tr = await getT();
  return <Suspense fallback={<p className="text-stone-500">{tr("Cargando…")}</p>}><Chat /></Suspense>;
}

/** Only what the chat needs: no photos, descriptions or prices. */
function slim(menu: PosMenu, sister: boolean): { dishes: ChatDish[]; groups: PosMenu["groups"] } {
  const key = (id: string) => (sister ? `s:${id}` : id); // both menus were copied from the same one: the same id can mean two things
  const category = new Map(menu.categories.map((c) => [c.id, c.name]));
  const dishes = menu.products.map((p) => ({ id: p.id, name: p.name, category: category.get(p.category_id ?? "") ?? "", sub: p.sub ?? null, sold: p.sold ?? 0, groups: p.groups.map(key), sister }));
  const used = new Set(dishes.flatMap((d) => d.groups));
  return { dishes, groups: Object.fromEntries(Object.entries(menu.groups).filter(([id]) => used.has(key(id))).map(([id, g]) => [key(id), { ...g, id: key(id), options: g.options.map((o) => ({ ...o, price: 0 })) }])) };
}

async function Chat() {
  await connection();
  const staff = await guardPage("mesas");
  if (!takesOrdersByChat(staff)) redirect("/mesas");
  if (!getDb()) return <NotConnected />;
  const roles = await getMenuRoles();
  const [own, sister, floor] = await Promise.all([
    roles.mesa ? getPosMenu(roles.mesa, "mesa").then(withSold) : null,
    getSisterMenu("mesa"),
    floorPlan(),
  ]);
  const a = own ? slim(own, false) : { dishes: [], groups: {} }, b = slim(sister.menu, true);
  const ours = new Set(a.dishes.map((d) => d.name.toLowerCase().trim())); // both sell it: ours
  return <OrderChat name={staff.name.split(" ")[0]} sister={SISTER.name} dishes={[...a.dishes, ...b.dishes.filter((d) => !ours.has(d.name.toLowerCase().trim()))]} groups={{ ...a.groups, ...b.groups }}
    tables={floor.map((t) => ({ id: t.id, name: t.name, busy: !!t.tab_id }))} />;
}
