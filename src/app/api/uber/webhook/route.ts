import { getDb } from "@/lib/db";
import { ensureColumnsOnce } from "@/lib/migrate";
import { getUberConfig, verifySignature, handleNewUberOrder, cancelFromUber, setSetting } from "@/lib/uber";

/**
 * Uber Eats webhook. Configure in the Uber developer dashboard as:
 *   https://<your-domain>/api/uber/webhook
 * We save the order before answering 200, so if anything fails Uber retries (up to 7 times).
 */
export async function POST(request: Request) {
  const db = getDb();
  if (!db) return new Response("database not configured", { status: 503 });
  await ensureColumnsOnce(db);
  const body = await request.text();
  const cfg = await getUberConfig();
  if (!verifySignature(body, request.headers.get("x-uber-signature"), cfg.signingKey, cfg.clientSecret)) {
    return new Response("invalid signature", { status: 401 });
  }
  let event: { event_type?: string; resource_href?: string; meta?: { resource_id?: string; user_id?: string }; resource_id?: string };
  try { event = JSON.parse(body); } catch { return new Response("bad json", { status: 400 }); }
  const orderId = event.meta?.resource_id ?? event.resource_id;
  await setSetting("uber_last_webhook", JSON.stringify({ at: new Date().toISOString(), type: event.event_type ?? "?" }));
  try {
    if (orderId && event.event_type === "orders.notification") await handleNewUberOrder(orderId, event.resource_href);
    else if (orderId && (event.event_type === "orders.cancel" || event.event_type === "orders.failure")) await cancelFromUber(orderId);
  } catch (e) {
    console.error("[uber webhook]", event.event_type, orderId, e);
    await setSetting("uber_last_error", JSON.stringify({ at: new Date().toISOString(), message: (e as Error).message }));
    return new Response("error", { status: 500 });
  }
  return new Response(null, { status: 200 });
}
