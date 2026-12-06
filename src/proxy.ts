import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, validToken } from "@/lib/session";

/** Every page needs the staff password (APP_PASSWORD), except the login page and the public menu (/carta). */
export async function proxy(request: NextRequest) {
  const password = process.env.APP_PASSWORD;
  if (!password) return NextResponse.next(); // not configured: open (local development)
  if (await validToken(password, request.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();
  const url = new URL("/login", request.url);
  url.searchParams.set("next", request.nextUrl.pathname);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!login|carta|api/uber/webhook|_next/static|_next/image|favicon.ico|manifest.webmanifest).*)"],
};
