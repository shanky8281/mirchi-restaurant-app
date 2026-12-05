import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Nav } from "@/components/Nav";
import "./globals.css";

export const metadata: Metadata = {
  title: "Mirchi Restaurant Manager",
  description: "Mesas, delivery y cocina de Mirchi",
  appleWebApp: { capable: true, title: "Mirchi", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = { themeColor: "#1c1917", width: "device-width", initialScale: 1, colorScheme: "light" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className="h-full antialiased">
      <body className="flex min-h-full flex-col bg-stone-100 text-stone-900">
        <header className="sticky top-0 z-40 bg-stone-900 shadow">
          <div className="mx-auto flex max-w-[1400px] items-center gap-4 px-4 py-2">
            <Link href="/" className="flex items-center gap-2 text-lg font-extrabold tracking-tight text-white">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-orange-600 text-base">🌶️</span>
              Mirchi
            </Link>
            <Suspense><Nav /></Suspense>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1400px] flex-1 p-4">{children}</main>
      </body>
    </html>
  );
}
