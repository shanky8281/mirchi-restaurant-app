import { connection } from "next/server";
import { mercadoPagoNotice } from "@/lib/mercadopago";

/**
 * Mercado Pago calls this address when an order changes (its panel: Webhooks → event "Order"). The notice is only a hint
 * to look: the result is always read from Mercado Pago's API with our own token, so a false notice cannot mark an order as paid.
 */
export async function POST(request: Request) {
  await connection();
  const url = new URL(request.url).searchParams;
  const body = await request.json().catch(() => null) as { data?: { id?: unknown } } | null;
  try {
    await mercadoPagoNotice(body?.data?.id ?? url.get("data.id"));
    return Response.json({ ok: true });
  } catch (e) {
    console.error("mercadopago notify", e);
    return Response.json({ ok: false }, { status: 500 }); // Mercado Pago tries again later
  }
}
