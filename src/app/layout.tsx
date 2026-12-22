import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { StaffNav } from "@/components/StaffNav";
import { StaffHeader } from "@/components/StaffHeader";
import { BRAND } from "@/lib/brand";
import { Figtree, Playfair_Display } from "next/font/google";
import "./globals.css";

// Downloaded at build time and served from our own domain
const body = Figtree({ subsets: ["latin"], variable: "--font-body", display: "swap" });
const headline = Playfair_Display({ subsets: ["latin"], style: ["normal", "italic"], variable: "--font-headline", display: "swap" });

export const metadata: Metadata = {
  title: BRAND.name,
  description: BRAND.tagline,
  appleWebApp: { capable: true, title: BRAND.name, statusBarStyle: "black-translucent" },
  icons: { icon: BRAND.favicon, apple: BRAND.appleIcon },
};

export const viewport: Viewport = { themeColor: "#0f0a07", width: "device-width", initialScale: 1, colorScheme: "light" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" data-brand={BRAND.key} className={`${body.variable} ${headline.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-stone-50 text-stone-900">
        <Suspense><StaffHeader>
        <header className="staff-header sticky top-0 z-40 border-b border-gold-500/40 bg-black">
          <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-4 px-4 pt-2 sm:flex-nowrap sm:py-2">
            <Link href="/" className="flex shrink-0 items-center" aria-label={BRAND.name}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={BRAND.logoWide} alt={BRAND.name} className="h-7 w-auto object-contain" />
            </Link>
            <Suspense><StaffNav /></Suspense>
          </div>
        </header>
        </StaffHeader></Suspense>
        <main className="mx-auto w-full max-w-[1400px] flex-1 p-4 sm:py-6">{children}</main>
      </body>
    </html>
  );
}
