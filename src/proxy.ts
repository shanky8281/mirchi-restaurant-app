import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, legacyToken, readToken, sessionSecret } from "@/lib/session";
import { BRAND } from "@/lib/brand";

const PUBLIC = /^\/(login|entrar|carta|privacidad|pedir|inicio|pronto|img|brand|baja|boleta)(\/|$)/;
// On the main website (e.g. casaji.cl) only the ordering page is open for now: "/" shows a "coming soon" page (/pronto)
// and anything else goes back to it.
const MAIN_SITE = new RegExp(`^(${(process.env.PUBLIC_HOSTS ?? `${BRAND.domain},www.${BRAND.domain}`).split(",").map((h) => h.trim().replace(/\./g, "\\.")).join("|")})$`, "i");
// The staff app is internal: customer pages opened there go to the main website instead (/baja stays: it is in sent emails)
const STAFF_HOST = new URL(BRAND.staffOrigin).host;
const CUSTOMER_PAGES = /^\/(pedir|carta|privacidad|pronto|boleta)(\/|$)/;
const MAIN_SITE_PAGES = /^\/(pedir|privacidad|pronto|img|brand|boleta)(\/|$)/;

/** Pages must never be stored by the hosting's cache (LiteSpeed etc.): it kept serving old screens after updates. */
function noStore(res: NextResponse) {
  res.headers.set("Cache-Control", "private, no-cache, no-store, max-age=0, must-revalidate");
  res.headers.set("X-LiteSpeed-Cache-Control", "no-cache");
  return res;
}

/** Every staff page needs a signed-in staff member (own PIN), except the login page and the public pages.
 * What each person may open is checked by the page or action itself (src/lib/auth.ts). */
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
  const { pathname, search } = request.nextUrl;
  const internal = host.toLowerCase() === STAFF_HOST;
  if (internal && CUSTOMER_PAGES.test(pathname)) return noStore(NextResponse.redirect(new URL(pathname + search, `https://${BRAND.domain}`)));
  const open = PUBLIC.test(pathname) && !(internal && /^\/inicio(\/|$)/.test(pathname));
  if (!sessionSecret() || open) return noStore(NextResponse.next());
  const cookie = request.cookies.get(SESSION_COOKIE)?.value;
  if ((await readToken(cookie)) || (await legacyToken(cookie))) return noStore(NextResponse.next());
  const url = new URL("/login", request.url);
  url.searchParams.set("next", request.nextUrl.pathname);
  return noStore(NextResponse.redirect(url));
}

export const config = {
  matcher: ["/((?!api/uber/webhook|api/rappi/webhook|api/whatsapp/webhook|api/getnet/notify|api/mercadopago/notify|api/deploy|api/sister|_next/static|_next/image|favicon.ico|manifest.webmanifest).*)"],
};
