import { connection } from "next/server";
import { currentStaff } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { nextChange } from "@/lib/live";

/** Kept open by every staff screen (components/live.ts) and answered when there is something new. ?v= is what the screen has. */
export async function GET(request: Request) {
  await connection();
  if (!getDb()) return Response.json({ v: "", later: true });
  if (!(await currentStaff())) return new Response("Inicia sesión", { status: 401 });
  const known = new URL(request.url).searchParams.get("v") ?? "";
  return Response.json(await nextChange(known, request.signal), { headers: { "Cache-Control": "no-store" } });
}
