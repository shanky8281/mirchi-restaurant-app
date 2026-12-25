"use client";
import { ThemeSwitch } from "@/components/Theme";
import { LangSwitch, useT } from "@/components/Lang";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PAGES, canAny, roleLabel } from "@/lib/roles";
import { logout } from "@/app/login/actions";
import { Icon } from "./Icon";

type Props = { badges?: Record<string, number>; perms: string[]; user: { name: string; role: string } | null };

export function Nav({ perms, user, badges = {} }: Props) {
  const tr = useT();
  const path = usePathname();
  const active = (href: string) => path === href || (href === "/marketing" && path.startsWith("/marketing/")) || (href === "/mesas" && path.startsWith("/cuenta/")) || (href === "/pedidos" && path.startsWith("/delivery"));
  // No prefetch: each refresh made every open screen ask for all the pages of the menu again, about 13 requests each time
  const pages = PAGES.filter((p) => canAny(perms, p.any));
  return (
    <>
      <nav className="no-scrollbar order-last -mx-4 flex min-w-0 basis-[calc(100%+2rem)] gap-1 overflow-x-auto px-2 sm:order-none sm:mx-0 sm:flex-1 sm:basis-0 sm:px-0">
        {pages.map((n) => (
          <Link key={n.href} href={n.href} prefetch={false}
            className={`flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2.5 text-[13px] font-medium tracking-wide transition-colors ${
              active(n.href) ? "border-brand text-brand" : "border-transparent text-stone-700 hover:text-stone-900"}`}>
            <Icon name={n.icon} className="h-[18px] w-[18px]" />{tr(n.label)}
            {badges[n.href] > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-brand px-1 text-xs font-bold text-black">{badges[n.href]}</span>}
          </Link>
        ))}
      </nav>
      {/* On phones only the other language, so everything fits beside the logo in one row */}
      <div className="ml-auto flex shrink-0 items-center gap-1.5"><ThemeSwitch /><LangSwitch className="max-sm:[&>[aria-pressed=true]]:hidden" /></div>
      {user && (
        <form action={logout} className="-mr-2 flex shrink-0 items-center sm:mr-0 sm:gap-2">
          <span className="hidden text-right text-xs leading-tight text-stone-700 sm:block">
            <span className="block font-semibold text-stone-900">{user.name}</span>{tr(roleLabel(user.role))}
          </span>
          <Link href="/ajustes" prefetch={false} title={tr("Ajustes")} aria-label={tr("Ajustes")} className={`rounded-lg px-2 py-2 text-sm ${path === "/ajustes" ? "text-brand" : "text-stone-700 hover:bg-stone-100 hover:text-stone-900"}`}><Icon name="settings" /></Link>
          <button title={tr("Cerrar sesión / cambiar de usuario")} className="flex items-center gap-1.5 rounded-lg px-2 py-2 text-sm text-stone-700 hover:bg-stone-100 hover:text-stone-900">
            <Icon name="exit" /><span className="sr-only xl:not-sr-only">{tr("Salir")}</span>
          </button>
        </form>
      )}
    </>
  );
}
