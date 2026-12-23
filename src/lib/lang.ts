import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { BRAND } from "./brand";
import { LANG_COOKIE, makeTr, type Dict, type Lang } from "./i18n";
import { EN_WEB, WEB_PATTERNS } from "@/i18n/en-web";
import { EN_STAFF, STAFF_PATTERNS } from "@/i18n/en-staff";

const ALL: Dict = { texts: { ...EN_STAFF, ...EN_WEB }, patterns: [...WEB_PATTERNS, ...STAFF_PATTERNS] };

/** The language this person chose (Spanish until they choose). */
export const getLang = cache(async (): Promise<Lang> => ((await cookies()).get(LANG_COOKIE)?.value === "en" ? "en" : "es"));

/** Translator for server components and actions: `const tr = await getT()`. In the browser: useT() from components/Lang. */
export const getT = cache(async () => makeTr(await getLang(), ALL));

/** True on the public website: its browsers get only the texts of its own pages, not the staff app's. */
export async function isWebsite() {
  const h = await headers();
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "").split(",")[0].trim().toLowerCase();
  return host === BRAND.domain || host === `www.${BRAND.domain}`;
}
