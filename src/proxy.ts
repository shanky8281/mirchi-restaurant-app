import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, validToken } from "@/lib/session";

const PUBLIC = /^\/(login|carta|privacidad|pedir)(\/|$)/;

/** Pages must never be stored by the hosting's cache (LiteSpeed etc.): it kept serving old screens after updates. */
function noStore(res: NextResponse) {
  res.headers.set("Cache-Control", "private, no-cache, no-store, max-age=0, must-revalidate");
  res.headers.set("X-LiteSpeed-Cache-Control", "no-cache");
  return res;
}

/** Every page needs the staff password (APP_PASSWORD), except the login page and the public menu (/carta). */
export async function proxy(request: NextRequest) {
  const password = process.env.APP_PASSWORD;
  if (!password || PUBLIC.test(request.nextUrl.pathname)) return noStore(NextResponse.next());
  if (await validToken(password, request.cookies.get(SESSION_COOKIE)?.value)) return noStore(NextResponse.next());
  const url = new URL("/login", request.url);
  url.searchParams.set("next", request.nextUrl.pathname);
  return noStore(NextResponse.redirect(url));
}

export const config = {
  matcher: ["/((?!api/uber/webhook|api/getnet/notify|_next/static|_next/image|favicon.ico|manifest.webmanifest).*)"],
};
