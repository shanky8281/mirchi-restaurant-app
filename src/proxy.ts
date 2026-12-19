import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, validToken } from "@/lib/session";
import { BRAND } from "@/lib/brand";

const PUBLIC = /^\/(login|carta|privacidad|pedir|inicio|pronto|img|brand|baja)(\/|$)/;
// On the main website (e.g. casaji.cl) only the ordering page is open for now: "/" shows a "coming soon" page (/pronto)
// and anything else goes back to it.
const MAIN_SITE = new RegExp(`^(${(process.env.PUBLIC_HOSTS ?? `${BRAND.domain},www.${BRAND.domain}`).split(",").map((h) => h.trim().replace(/\./g, "\\.")).join("|")})$`, "i");
const MAIN_SITE_PAGES = /^\/(pedir|privacidad|pronto|img|brand)(\/|$)/;

/** Pages must never be stored by the hosting's cache (LiteSpeed etc.): it kept serving old screens after updates. */
function noStore(res: NextResponse) {
  res.headers.set("Cache-Control", "private, no-cache, no-store, max-age=0, must-revalidate");
  res.headers.set("X-LiteSpeed-Cache-Control", "no-cache");
  return res;
}

/** Every page needs the staff password (APP_PASSWORD), except the login page and the public menu (/carta). */
export async function proxy(request: NextRequest) {
  const host = (request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "").split(",")[0].trim().replace(/:\d+$/, "");
  // Main website home page
  if (MAIN_SITE.test(host)) {
    const path = request.nextUrl.pathname;
    const site = `https://${host}`; // request.url can be the internal address behind the hosting's proxy
    if (path === "/") return noStore(NextResponse.rewrite(new URL("/pronto", request.url)));
    if (path === "/carta" || path.startsWith("/carta/")) return noStore(NextResponse.redirect(new URL("/pedir", site)));
    if (!MAIN_SITE_PAGES.test(path)) return noStore(NextResponse.redirect(new URL("/", site)));
  }
  const password = process.env.APP_PASSWORD;
  if (!password || PUBLIC.test(request.nextUrl.pathname)) return noStore(NextResponse.next());
  if (await validToken(password, request.cookies.get(SESSION_COOKIE)?.value)) return noStore(NextResponse.next());
  const url = new URL("/login", request.url);
  url.searchParams.set("next", request.nextUrl.pathname);
  return noStore(NextResponse.redirect(url));
}

export const config = {
  matcher: ["/((?!api/uber/webhook|api/rappi/webhook|api/getnet/notify|api/deploy|_next/static|_next/image|favicon.ico|manifest.webmanifest).*)"],
};
