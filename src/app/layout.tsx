import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { StaffNav } from "@/components/StaffNav";
import { StaffHeader } from "@/components/StaffHeader";
import { BRAND } from "@/lib/brand";
import { Archivo_Black, Barlow } from "next/font/google";
import "./globals.css";

// Downloaded at build time and served from our own domain
const body = Barlow({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-body", display: "swap" });
// Headlines use the font of each logo: Archivo Black for Casa Aji, Barlow Bold for Mirchi (see globals.css)
const archivo = Archivo_Black({ subsets: ["latin"], weight: "400", variable: "--font-archivo", display: "swap", preload: false });

export const metadata: Metadata = {
  title: BRAND.name,
  description: BRAND.tagline,
  appleWebApp: { capable: true, title: BRAND.name, statusBarStyle: "black-translucent" },
  icons: { icon: BRAND.favicon, apple: BRAND.appleIcon },
};

export const viewport: Viewport = { themeColor: "#000000", width: "device-width", initialScale: 1, colorScheme: "dark" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" data-brand={BRAND.key} className={`${body.variable} ${archivo.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-black text-white">
        <Suspense><StaffHeader>
        <header className="staff-header sticky top-0 z-40 border-b border-stone-200 bg-black">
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
