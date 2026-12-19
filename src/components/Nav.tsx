"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const nav = [
  { href: "/", label: "Inicio", icon: "🏠" },
  { href: "/mesas", label: "Mesas", icon: "🍽️" },
  { href: "/cocina", label: "Cocina", icon: "👨‍🍳" },
  { href: "/pedidos", label: "Delivery", icon: "🛵" },
  { href: "/menu", label: "Menú", icon: "📋" },
  { href: "/cuentas", label: "Cuentas", icon: "🧾" },
  { href: "/clientes", label: "Clientes", icon: "👥" },
  { href: "/marketing", label: "Marketing", icon: "📣" },
  { href: "/reportes", label: "Reportes", icon: "📊" },
];

export function Nav() {
  const path = usePathname();
  const active = (href: string) => path === href || (href === "/marketing" && path.startsWith("/marketing/")) || (href === "/mesas" && path.startsWith("/cuenta/")) || (href === "/pedidos" && path.startsWith("/delivery"));
  return (
    <nav className="no-scrollbar flex gap-1 overflow-x-auto">
      {nav.map((n) => (
        <Link key={n.href} href={n.href}
          className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition ${
            active(n.href) ? "bg-white/15 text-white" : "text-stone-300 hover:bg-white/10 hover:text-white"}`}>
          <span aria-hidden>{n.icon}</span>{n.label}
        </Link>
      ))}
    </nav>
  );
}
