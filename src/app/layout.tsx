import { LogoWide } from "@/components/Logo";
import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { StaffNav } from "@/components/StaffNav";
import { StaffHeader } from "@/components/StaffHeader";
import { LangProvider } from "@/components/Lang";
import { BRAND } from "@/lib/brand";
import { THEME_BAR, THEME_SCRIPT } from "@/lib/theme";
import { LANG_COOKIE } from "@/lib/i18n";
import { getLang, isWebsite } from "@/lib/lang";
import { Barlow, Fraunces } from "next/font/google";
import "./globals.css";

// Downloaded at build time and served from our own domain
const body = Barlow({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-body", display: "swap" });
// Headlines (owner's choice, 2026-12-22): a light, elegant serif, the same for both restaurants
const headline = Fraunces({ subsets: ["latin"], axes: ["opsz"], variable: "--font-headline", display: "swap" });

export const metadata: Metadata = {
  title: BRAND.name,
  description: BRAND.tagline,
  appleWebApp: { capable: true, title: BRAND.name, statusBarStyle: "black-translucent" },
  icons: { icon: BRAND.favicon, apple: BRAND.appleIcon },
};

export const viewport: Viewport = { themeColor: THEME_BAR.dark, width: "device-width", initialScale: 1, colorScheme: "dark" };

/** The page in the language this person chose. In its own Suspense: the choice is in a cookie, read per visit. */
async function InLanguage({ children }: { children: React.ReactNode }) {
  const [lang, website] = await Promise.all([getLang(), isWebsite()]);
  return <LangProvider lang={lang} website={website}>{children}</LangProvider>;
}

// Tells the browser the language before it reads the page, so it doesn't offer to translate it
const HTML_LANG = `if(/(^|; )${LANG_COOKIE}=en(;|$)/.test(document.cookie))document.documentElement.lang="en"`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" suppressHydrationWarning data-brand={BRAND.key} className={`${body.variable} ${headline.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-page text-stone-900">
        <script dangerouslySetInnerHTML={{ __html: HTML_LANG + ";" + THEME_SCRIPT }} />
        <Suspense><InLanguage>
        <Suspense><StaffHeader>
        <header className="staff-header sticky top-0 z-40 border-b border-stone-200 bg-page">
          <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-1.5 px-4 sm:gap-x-4 pt-2 sm:flex-nowrap sm:py-2">
            <Link href="/" prefetch={false} className="flex shrink-0 items-center" aria-label={BRAND.name}>
              <LogoWide className="h-7 w-auto object-contain max-[359px]:h-5" />
            </Link>
            <Suspense><StaffNav /></Suspense>
          </div>
        </header>
        </StaffHeader></Suspense>
        <main className="mx-auto w-full max-w-[1400px] flex-1 p-4 sm:py-6">{children}</main>
        </InLanguage></Suspense>
      </body>
    </html>
  );
}
