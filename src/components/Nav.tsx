"use client";
import { ThemeSwitch } from "@/components/Theme";
import { LangSwitch, useT } from "@/components/Lang";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PAGES, canAny, roleLabel } from "@/lib/roles";
import { logout } from "@/app/login/actions";
import { Icon } from "./Icon";

/** Pages of running the business, not of the daily service. */
const ADMIN_PAGES = ["/horario", "/chatbot", "/cuentas", "/clientes", "/marketing", "/reportes", "/equipo"];

type Props = { badges?: Record<string, number>; perms: string[]; user: { name: string; role: string } | null };

export function Nav({ perms, user, badges = {} }: Props) {
  const tr = useT();
  const path = usePathname();
  const active = (href: string) => path === href || (href === "/marketing" && path.startsWith("/marketing/")) || (href === "/mesas" && path.startsWith("/cuenta/")) || (href === "/pedidos" && path.startsWith("/delivery"));
  // No prefetch: each refresh made every open screen ask for all the pages of the menu again, about 13 requests each time
  const pages = PAGES.filter((p) => canAny(perms, p.any));
  // The owner's pages go in a column on the left (computers only), so the top row keeps the pages of daily work.
  // Somebody with few pages (cashier, waiter, kitchen) has them all in the top row.
  const column = pages.length > 7 ? pages.filter((p) => ADMIN_PAGES.includes(p.href)) : [];
  const link = (n: (typeof pages)[number], look: string, on: string, off: string) => (
    <Link key={n.href} href={n.href} prefetch={false} aria-current={active(n.href) ? "page" : undefined}
      className={`flex items-center whitespace-nowrap font-medium tracking-wide transition-colors ${look} ${active(n.href) ? on : off}`}>
      <Icon name={n.icon} className="h-[18px] w-[18px]" />{tr(n.label)}
      {badges[n.href] > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-brand px-1 text-xs font-bold text-black">{badges[n.href]}</span>}
    </Link>
  );
  return (
    <>
      <nav className="no-scrollbar order-last -mx-4 flex min-w-0 basis-[calc(100%+2rem)] gap-1 lg:max-xl:gap-0 overflow-x-auto px-2 sm:order-none sm:mx-0 sm:flex-1 sm:basis-0 sm:px-0">
        {pages.map((n) => link(n, `gap-2 border-b-2 px-3 py-2.5 text-[13px] lg:max-xl:gap-1.5 lg:max-xl:px-[7px] ${column.includes(n) ? "lg:hidden" : ""}`, "border-brand text-brand", "border-transparent text-stone-700 hover:text-stone-900"))}
      </nav>
      {column.length > 0 && (
        <nav aria-label={tr("Administración")} className="admin-side fixed bottom-0 left-0 hidden w-(--admin-side) flex-col gap-1 overflow-y-auto border-r border-stone-200 bg-page p-1 lg:flex xl:p-3 print:hidden">
          <p className="eyebrow px-3 pb-1 pt-2 text-brand max-xl:sr-only">{tr("Administración")}</p>
          {column.map((n) => link(n, "rounded-lg py-3 max-xl:flex-col max-xl:gap-1 max-xl:text-[11px] max-xl:tracking-normal xl:gap-3 xl:px-3 xl:text-sm", "bg-brand text-black", "text-stone-700 hover:bg-stone-100 hover:text-stone-900"))}
        </nav>
      )}
      {/* On phones only the other language, so everything fits beside the logo in one row */}
      <div className="ml-auto flex shrink-0 items-center gap-1.5"><ThemeSwitch /><LangSwitch className="max-sm:[&>[aria-pressed=true]]:hidden" /></div>
      {user && (
        <form action={logout} className="-mr-2 flex shrink-0 items-center sm:mr-0 sm:gap-2">
          <span className="hidden text-right text-xs leading-tight text-stone-700 sm:block lg:max-xl:hidden">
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
