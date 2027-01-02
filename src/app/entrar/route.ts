import type { NextRequest } from "next/server";
import { currentStaff, endSession, startSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { ensureColumnsOnce } from "@/lib/migrate";
import { publicOrigin } from "@/lib/origin";
import { samePage, whoArrives } from "@/lib/switch-app";

/** Somebody comes from the other restaurant's app (/cambiar there). */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const pass = searchParams.get("pase"), next = samePage(searchParams.get("next") ?? "/");
  const go = (path: string) => new Response(null, { status: 303, headers: { Location: new URL(path, publicOrigin(request)).toString(), "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
  const db = getDb();
  if (!db) return go(next);
  await ensureColumnsOnce(db);
  const who = await whoArrives(pass);
  if (who && who !== "ask") { await startSession(who.staffId); return go(next); }
  // An old or broken pass changes nothing: whoever is signed in here stays
  if (!who) return go(next);
  // Somebody else may have left this app open on the tablet: orders must not go on under their name.
  // The master key is the owner's: it stays.
  if ((await currentStaff())?.master) return go(next);
  await endSession();
  return go(`/login?${new URLSearchParams({ next, pase: pass! })}`);
}
