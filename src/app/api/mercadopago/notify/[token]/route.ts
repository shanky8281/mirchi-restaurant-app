import { connection } from "next/server";
import { syncMercadoPago } from "@/lib/mercadopago";
import { orderByToken } from "@/app/pedir/webpay/shared";

/**
 * Mercado Pago calls this address when a payment of the order changes. The notice is only a hint to look: the result is
 * always read from Mercado Pago's API with our own token, so a false notice cannot mark an order as paid.
 */
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  const url = new URL(request.url).searchParams;
  const body = await request.json().catch(() => null) as { type?: string; data?: { id?: string | number } } | null;
  const topic = body?.type ?? url.get("type") ?? url.get("topic");
  if (topic && topic !== "payment") return Response.json({ ok: true }); // merchant_order and others: nothing to do
  const o = await orderByToken(token);
  if (o?.pay_provider !== "mercadopago") return Response.json({ ok: true });
  const id = body?.data?.id ?? url.get("data.id") ?? url.get("id");
  try {
    await syncMercadoPago(o.id, { paymentId: id == null ? null : String(id) });
    return Response.json({ ok: true });
  } catch (e) {
    console.error("mercadopago notify", e);
    return Response.json({ ok: false }, { status: 500 }); // Mercado Pago tries again later
  }
}
