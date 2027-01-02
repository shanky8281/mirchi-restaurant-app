import { connection } from "next/server";
import { syncCard } from "@/lib/cards";
import { orderByToken, publicOrigin } from "../../../webpay/shared";

/** Getnet sends the customer back here after typing their card (or giving up): keeps the card and charges the order. */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  const o = await orderByToken(token);
  if (o) await syncCard(o.id).catch((e) => console.error("getnet click vuelta", e));
  return Response.redirect(`${await publicOrigin()}/pedir/estado/${encodeURIComponent(token)}?pago=1`, 303);
}
