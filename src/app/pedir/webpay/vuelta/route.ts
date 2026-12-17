import { connection } from "next/server";
import { commitWebpay, cancelWebpay } from "@/lib/webpay";
import { orderByToken, publicOrigin } from "../shared";

/**
 * Webpay sends the customer back here (GET or POST, depending on the case):
 *  - paid or card rejected: token_ws → commit to confirm and learn the result
 *  - cancelled on Webpay's page: TBK_TOKEN (sometimes with token_ws too)
 *  - page timed out: only TBK_ORDEN_COMPRA / TBK_ID_SESION
 * Then the customer sees the order's status page.
 */
async function back(request: Request) {
  await connection();
  const url = new URL(request.url);
  const p = new URLSearchParams(url.search);
  if (request.method === "POST") {
    const form = await request.formData().catch(() => null);
    form?.forEach((v, k) => { if (typeof v === "string") p.set(k, v); });
  }
  const orderToken = p.get("t");
  const o = await orderByToken(orderToken);
  if (o && o.pay_provider === "webpay") {
    const tokenWs = p.get("token_ws"), tbkToken = p.get("TBK_TOKEN");
    if (tokenWs && !tbkToken) await commitWebpay(o.id, tokenWs).catch((e) => console.error("webpay commit", e));
    else if ((tbkToken ?? tokenWs) === o.pay_token || (!tokenWs && !tbkToken && p.get("TBK_ID_SESION") === o.id)) await cancelWebpay(o.id);
  }
  return Response.redirect(`${await publicOrigin()}/pedir/estado/${encodeURIComponent(orderToken ?? "")}?pago=1`, 303);
}

export const GET = back;
export const POST = back;
