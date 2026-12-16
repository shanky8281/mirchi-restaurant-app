import type { NextRequest } from "next/server";

/** The address people use to reach the app (behind cPanel's proxy), e.g. https://app.casaji.cl */
export function publicOrigin(request: NextRequest) {
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? request.nextUrl.host;
  // Always https in production: the redirect address registered in Uber must match exactly
  const proto = /^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? "http" : "https";
  return `${proto}://${host}`;
}
