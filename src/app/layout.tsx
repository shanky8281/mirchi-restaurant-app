import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { StaffNav } from "@/components/StaffNav";
import { StaffHeader } from "@/components/StaffHeader";
import { BRAND } from "@/lib/brand";
import "./globals.css";

export const metadata: Metadata = {
  title: BRAND.name,
  description: BRAND.tagline,
  appleWebApp: { capable: true, title: BRAND.name, statusBarStyle: "black-translucent" },
  icons: { icon: BRAND.favicon, apple: BRAND.appleIcon },
};

export const viewport: Viewport = { themeColor: "#000000", width: "device-width", initialScale: 1, colorScheme: "light" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className="h-full antialiased">
      <body className="flex min-h-full flex-col bg-stone-100 text-stone-900">
        <Suspense><StaffHeader>
        <header className="staff-header sticky top-0 z-40 bg-black shadow">
          <div className="mx-auto flex max-w-[1400px] items-center gap-4 px-4 py-2">
            <Link href="/" className="flex shrink-0 items-center" aria-label={BRAND.name}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={BRAND.logoWide} alt={BRAND.name} className="h-7 w-auto object-contain" />
            </Link>
            <Suspense><StaffNav /></Suspense>
          </div>
        </header>
        </StaffHeader></Suspense>
        <main className="mx-auto w-full max-w-[1400px] flex-1 p-4">{children}</main>
      </body>
    </html>
  );
}
