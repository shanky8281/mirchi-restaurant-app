"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PAGES, canAny, roleLabel } from "@/lib/roles";
import { logout } from "@/app/login/actions";

type Props = { badges?: Record<string, number>; perms: string[]; user: { name: string; role: string } | null };

export function Nav({ perms, user, badges = {} }: Props) {
  const path = usePathname();
  const active = (href: string) => path === href || (href === "/marketing" && path.startsWith("/marketing/")) || (href === "/mesas" && path.startsWith("/cuenta/")) || (href === "/pedidos" && path.startsWith("/delivery"));
  const pages = PAGES.filter((p) => canAny(perms, p.any));
  return (
    <>
      <nav className="no-scrollbar flex flex-1 gap-1 overflow-x-auto">
        {pages.map((n) => (
          <Link key={n.href} href={n.href}
            className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition ${
              active(n.href) ? "bg-white/15 text-white" : "text-stone-300 hover:bg-white/10 hover:text-white"}`}>
            <span aria-hidden>{n.icon}</span>{n.label}
            {badges[n.href] > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-red-600 px-1 text-xs font-bold text-white">{badges[n.href]}</span>}
          </Link>
        ))}
      </nav>
      {user && (
        <form action={logout} className="flex shrink-0 items-center gap-2">
          <span className="hidden text-right text-xs leading-tight text-stone-300 sm:block">
            <span className="block font-semibold text-white">{user.name}</span>{roleLabel(user.role)}
          </span>
          <Link href="/ajustes" title="Ajustes" className={`rounded-lg px-2 py-2 text-sm ${path === "/ajustes" ? "bg-white/15 text-white" : "text-stone-300 hover:bg-white/10 hover:text-white"}`}>⚙️</Link>
          <button title="Cerrar sesión / cambiar de usuario" className="rounded-lg px-2 py-2 text-sm text-stone-300 hover:bg-white/10 hover:text-white">
            <span aria-hidden>🔒</span><span className="ml-1 hidden md:inline">Salir</span>
          </button>
        </form>
      )}
    </>
  );
}
