import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { handleSisterCall } from "@/lib/sister";

/** Calls from the other restaurant's app (src/lib/sister.ts): its menu request, shared bills and kitchen progress. */
export async function POST(request: Request) {
  await connection();
  if (!getDb()) return Response.json({ error: "sin base de datos" }, { status: 503 });
  try {
    const result = await handleSisterCall(Buffer.from(await request.arrayBuffer()), request.headers.get("x-sister-time"), request.headers.get("x-sister-signature"));
    return result ? Response.json(result, { headers: { "Cache-Control": "no-store" } }) : Response.json({ error: "firma no válida" }, { status: 401 });
  } catch (e) {
    console.error("api/sister", e);
    return Response.json({ error: "no se pudo procesar" }, { status: 500 });
  }
}
