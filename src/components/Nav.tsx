"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const nav: { href: string; label: string; icon: string; external?: boolean }[] = [
  { href: "/mesas", label: "Mesas", icon: "🍽️" },
  { href: "/cocina", label: "Cocina", icon: "👨‍🍳" },
  { href: "/delivery", label: "Delivery", icon: "🛵" },
  { href: "https://qr.mirchi.cl/casa-aji-menu.html", label: "Menú", icon: "📋", external: true },
];

export function Nav() {
  const path = usePathname();
  const active = (href: string) => path === href || (href === "/mesas" && path.startsWith("/cuenta"));
  return (
    <nav className="no-scrollbar flex gap-1 overflow-x-auto">
      {nav.map((n) => n.external ? (
        <a key={n.href} href={n.href} target="_blank" rel="noopener noreferrer"
          className="flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium text-stone-300 transition hover:bg-white/10 hover:text-white">
          <span aria-hidden>{n.icon}</span>{n.label}
        </a>
      ) : (
        <Link key={n.href} href={n.href}
          className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition ${
            active(n.href) ? "bg-white/15 text-white" : "text-stone-300 hover:bg-white/10 hover:text-white"}`}>
          <span aria-hidden>{n.icon}</span>{n.label}
        </Link>
      ))}
    </nav>
  );
}
