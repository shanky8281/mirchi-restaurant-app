import { connection } from "next/server";
import { orderByToken, publicOrigin, noStore } from "../shared";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Sends the customer to Webpay: Transbank asks for the token in a POST form (token_ws), so this page submits one. */
export async function GET(request: Request) {
  await connection();
  const orderToken = new URL(request.url).searchParams.get("t");
  const o = await orderByToken(orderToken);
  if (!o || o.pay_provider !== "webpay" || o.pay_status !== "pending" || !o.pay_token || !o.pay_url || !/^https:\/\/webpay3g(int)?\.transbank\.cl\//.test(o.pay_url) && !process.env.WEBPAY_API_BASE) {
    return Response.redirect(`${await publicOrigin()}/pedir/estado/${encodeURIComponent(orderToken ?? "")}`, 303);
  }
  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Ir a Webpay</title></head>
<body style="font-family:system-ui,sans-serif;text-align:center;padding:3rem 1rem;color:#44403c">
<form id="f" method="post" action="${esc(o.pay_url)}"><input type="hidden" name="token_ws" value="${esc(o.pay_token)}">
<p>Abriendo Webpay…</p><button type="submit" style="margin-top:1rem;padding:.75rem 1.5rem;border:0;border-radius:.75rem;background:#dc2626;color:#fff;font-weight:600;font-size:1rem">Ir a pagar</button></form>
<script>document.getElementById("f").submit()</script></body></html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", ...noStore } });
}
