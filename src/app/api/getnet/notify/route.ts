import { connection } from "next/server";
import { handleNotification } from "@/lib/getnet";
import { handleCardNotice } from "@/lib/cards";

/** Getnet calls this address when a payment changes (register it in Getnet's validation form). */
export async function POST(request: Request) {
  await connection();
  const body = await request.json().catch(() => null);
  if (!body) return Response.json({ ok: false }, { status: 400 });
  const ok = (await handleNotification(body).catch(() => false)) || (await handleCardNotice(body).catch(() => false));
  return Response.json({ ok }, { status: ok ? 200 : 400 });
}
