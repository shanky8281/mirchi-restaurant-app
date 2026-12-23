import { connection } from "next/server";
import { syncMercadoPago } from "@/lib/mercadopago";
import { orderByToken, publicOrigin } from "../../../webpay/shared";

/** Mercado Pago sends the customer back here (paid, rejected or cancelled). Its ?status= is not trusted: we ask its API. */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  const p = new URL(request.url).searchParams;
  const o = await orderByToken(token);
  if (o?.pay_provider === "mercadopago") {
    // An approved payment our search does not show yet stays "waiting": the status page keeps asking
    const back = (p.get("status") ?? p.get("collection_status")) !== "approved";
    await syncMercadoPago(o.id, { paymentId: p.get("payment_id") ?? p.get("collection_id"), back }).catch((e) => console.error("mercadopago vuelta", e));
  }
  return Response.redirect(`${await publicOrigin()}/pedir/estado/${encodeURIComponent(token)}?pago=1`, 303);
}
