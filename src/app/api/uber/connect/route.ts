import { randomBytes } from "node:crypto";
import { NextResponse, connection, type NextRequest } from "next/server";
import { endpoints, getUberConfig } from "@/lib/uber";
import { publicOrigin } from "@/lib/origin";
import { denyApi } from "@/lib/auth";

/** Sends the owner to Uber to sign in and allow Casa Aji to manage the store's orders. */
export async function GET(request: NextRequest) {
  await connection();
  const denied = await denyApi("ajustes");
  if (denied) return denied;
  const cfg = await getUberConfig();
  const origin = publicOrigin(request);
  if (!cfg.clientId) return NextResponse.redirect(`${origin}/delivery/uber?error=${encodeURIComponent("Guarda primero el Client ID y el Client Secret.")}`);
  const state = randomBytes(16).toString("hex");
  const url = new URL((await endpoints()).authorize);
  url.searchParams.set("client_id", cfg.clientId);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "eats.pos_provisioning");
  url.searchParams.set("redirect_uri", `${origin}/api/uber/callback`);
  url.searchParams.set("state", state);
  // Uber shows its permission screen (with our app's name) every time, not only the first time
  url.searchParams.set("prompt", "consent");
  const res = NextResponse.redirect(url);
  res.cookies.set("uber_oauth_state", state, { httpOnly: true, secure: origin.startsWith("https"), sameSite: "lax", maxAge: 600, path: "/" });
  return res;
}
