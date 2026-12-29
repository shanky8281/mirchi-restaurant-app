import type { NextRequest } from "next/server";
import { currentStaff } from "@/lib/auth";
import { passUrl } from "@/lib/switch-app";
import { publicOrigin } from "@/lib/origin";

/** The switch in the header: opens the other restaurant's app as the same person. */
export async function GET(request: NextRequest) {
  const staff = await currentStaff();
  const to = staff ? await passUrl(staff, request.nextUrl.searchParams.get("desde") ?? "/") : new URL("/login", publicOrigin(request));
  return new Response(null, { status: 303, headers: { Location: to.toString(), "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}
