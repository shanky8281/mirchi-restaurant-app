"use client";

import { createContext, use, useContext, useEffect, useMemo, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LANG_COOKIE, makeTr, type Dict, type Lang, type Tr } from "@/lib/i18n";

const Ctx = createContext<Tr>(makeTr("es", null));

// The English texts are a file of their own, downloaded only by whoever chose English (and kept by the browser)
const english: { web?: Promise<Dict>; all?: Promise<Dict> } = {};
// Could not be downloaded (no connection, or the app was updated meanwhile): Spanish, and it is tried again a minute later
const failed = (key: "web" | "all") => (): Dict => { setTimeout(() => { delete english[key]; }, 60_000); return { texts: {}, patterns: [] }; };
function loadEnglish(website: boolean): Promise<Dict> {
  const web = () => import("@/i18n/en-web").then((w): Dict => ({ texts: w.EN_WEB, patterns: w.WEB_PATTERNS }));
  if (website) return (english.web ??= web().catch(failed("web")));
  return (english.all ??= Promise.all([web(), import("@/i18n/en-staff")]).then(([w, s]) => ({ texts: { ...s.EN_STAFF, ...w.texts }, patterns: [...w.patterns, ...s.STAFF_PATTERNS] })).catch(failed("all")));
}

export function LangProvider({ lang, website, children }: { lang: Lang; website: boolean; children: React.ReactNode }) {
  const dict = lang === "en" ? use(loadEnglish(website)) : null;
  const tr = useMemo(() => makeTr(lang, dict), [lang, dict]);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  return <Ctx.Provider value={tr}>{children}</Ctx.Provider>;
}

function remember(l: Lang) {
  document.cookie = `${LANG_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax${location.protocol === "https:" ? "; secure" : ""}`;
}

/** Translator for client components: `const tr = useT()`. In server components: getT() from lib/lang. */
export const useT = () => useContext(Ctx);

/** ES | EN. The choice is kept in this browser for a year; what is on screen (cart, forms) stays. */
export function LangSwitch({ className = "" }: { className?: string }) {
  const { lang } = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const choose = (l: Lang) => {
    if (l === lang) return;
    remember(l);
    start(() => router.refresh());
  };
  return (
    <div role="group" aria-label={"Idioma / Language"} className={`flex h-[30px] shrink-0 overflow-hidden rounded-lg border border-stone-300 text-xs font-bold ${pending ? "opacity-60" : ""} ${className}`}>
      {(["es", "en"] as const).map((l) => (
        <button key={l} type="button" lang={l} aria-pressed={lang === l} aria-label={l === "es" ? "Español" : "English"} onClick={() => choose(l)}
          className={`px-2 py-1.5 leading-none transition-colors ${lang === l ? "bg-brand text-black" : "text-stone-900 hover:text-brand"}`}>{l.toUpperCase()}</button>
      ))}
    </div>
  );
}
