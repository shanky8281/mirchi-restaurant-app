import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Mirchi Restaurant Manager",
  description: "Mesas, delivery y cocina de Mirchi",
  appleWebApp: { capable: true, title: "Mirchi", statusBarStyle: "default" },
};

export const viewport: Viewport = { themeColor: "#c2410c", width: "device-width", initialScale: 1 };

const nav = [
  { href: "/mesas", label: "Mesas" },
  { href: "/delivery", label: "Delivery" },
  { href: "/cocina", label: "Cocina" },
  { href: "/menu", label: "Menú" },
];

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-orange-50 text-stone-900">
        <header className="bg-orange-700 text-white">
          <div className="mx-auto max-w-6xl flex items-center gap-6 px-4 py-3">
            <Link href="/" className="text-xl font-bold">🌶️ Mirchi</Link>
            <nav className="flex gap-4 text-sm overflow-x-auto">
              {nav.map((n) => (
                <Link key={n.href} href={n.href} className="hover:underline whitespace-nowrap">{n.label}</Link>
              ))}
            </nav>
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 p-4">{children}</main>
      </body>
    </html>
  );
}
