import { getDb } from "@/lib/db";
import { ensureColumnsOnce } from "@/lib/migrate";
import { getRappiConfig, verifyRappiSignature, normalizeRappiOrders, handleNewRappiOrder, cancelFromRappi, setSetting } from "@/lib/rappi";

/**
 * Rappi webhook. The app registers it in Rappi as https://<domain>/api/rappi/webhook?event=<EVENT>
 * (one URL per event). We save the order before answering 200 so a failure makes Rappi retry.
 */
export async function POST(request: Request) {
  const db = getDb();
  if (!db) return new Response("database not configured", { status: 503 });
  await ensureColumnsOnce(db);
  const body = await request.text();
  const event = new URL(request.url).searchParams.get("event") ?? "?";
  const cfg = await getRappiConfig();
  const sig = request.headers.get("rappi-signature");
  if (event !== "PING" && !verifyRappiSignature(body, sig, cfg.secrets)) {
    const reason = !sig ? "sin firma" : !cfg.secrets.length ? "la app no tiene el secreto del webhook (pulsa “Registrar webhooks”)" : "la firma no coincide";
    await setSetting("rappi_last_rejected", JSON.stringify({ at: new Date().toISOString(), type: event, reason })).catch(() => {});
    return new Response("invalid signature", { status: 401 });
  }
  let data: unknown;
  try { data = body ? JSON.parse(body) : {}; } catch { return new Response("bad json", { status: 400 }); }
  await setSetting("rappi_last_webhook", JSON.stringify({ at: new Date().toISOString(), type: event }));
  try {
    if (event === "NEW_ORDER") {
      for (const o of normalizeRappiOrders(data)) await handleNewRappiOrder(o);
    } else if (event === "ORDER_EVENT_CANCEL") {
      const d = data as { order_id?: string | number; orderId?: string | number; order_detail?: { order_id?: string | number } };
      const id = d.order_id ?? d.orderId ?? d.order_detail?.order_id;
      if (id != null) await cancelFromRappi(String(id));
    } else {
      // ORDER_OTHER_EVENT / PING: kept so we can see what Rappi sends
      await setSetting("rappi_last_other", body.slice(0, 4000));
    }
  } catch (e) {
    console.error("[rappi webhook]", event, e);
    await setSetting("rappi_last_error", JSON.stringify({ at: new Date().toISOString(), message: (e as Error).message }));
    return new Response("error", { status: 500 });
  }
  return Response.json({ ok: true });
}
