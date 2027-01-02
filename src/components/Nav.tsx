"use client";
import { ThemeSwitch } from "@/components/Theme";
import { LangSwitch, useT } from "@/components/Lang";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PAGES, canAny, homeIsDelivering, roleLabel, takesOrdersByChat, CHAT_PAGE } from "@/lib/roles";
import { logout } from "@/app/login/actions";
import { Icon } from "./Icon";
import { ShopSwitch } from "./ShopSwitch";

/** Pages of running the business, not of the daily service. */
const ADMIN_PAGES = ["/horario", "/chatbot", "/cuentas", "/clientes", "/marketing", "/reportes", "/equipo"];

type Props = { badges?: Record<string, number>; perms: string[]; user: { name: string; role: string } | null; shop: { on: boolean; canSwitch: boolean } | null };

/**
 * Header of the staff app. First line: which restaurant, and the person's own buttons with the ON/OFF of the shop after ES | EN (on phones it is under "Más").
 * Second line: the pages, all the same width. The ones that don't fit are under "Más", so nothing has to be scrolled.
 */
export function Nav({ perms, user, shop, badges = {} }: Props) {
  const tr = useT();
  const path = usePathname();
  const active = (href: string) => path === href || path.startsWith(`${href}/`) && href !== "/" || (href === "/mesas" && path.startsWith("/cuenta/")) || (href === "/pedidos" && path.startsWith("/delivery"));
  // No prefetch: each refresh made every open screen ask for all the pages of the menu again, about 13 requests each time
  const delivering = !!user && homeIsDelivering({ role: user.role, perms });
  const pages = PAGES.filter((p) => canAny(perms, p.any)).map((p) => p.href === "/" && delivering ? { ...p, label: "Inicio" } : p);
  if (user && takesOrdersByChat({ role: user.role, perms })) pages.splice(1, 0, CHAT_PAGE);
  // The owner's pages go in a column on the left on computers and under "Más" on tablets.
  // Somebody with few pages (cashier, waiter, kitchen) has them all in the row.
  const column = pages.length > 7 ? pages.filter((p) => ADMIN_PAGES.includes(p.href)) : [];
  const row = pages.filter((p) => !column.includes(p));
  const badge = (n: number, look = "") => n > 0 && <span className={`grid h-5 min-w-5 place-items-center rounded-full bg-brand px-1 text-xs font-bold text-black ${look}`}>{n}</span>;
  const link = (n: (typeof pages)[number], look: string, on: string, off: string) => (
    <Link key={n.href} href={n.href} prefetch={false} aria-current={active(n.href) ? "page" : undefined}
      className={`flex items-center whitespace-nowrap font-medium tracking-wide transition-colors ${look} ${active(n.href) ? on : off}`}>
      <Icon name={n.icon} className="h-[18px] w-[18px]" />{tr(n.label)}
      {badge(badges[n.href] ?? 0)}
    </Link>
  );
  if (!user) return <div className="ml-auto flex shrink-0 items-center gap-1.5"><ThemeSwitch /><LangSwitch /></div>;

  const TAB = "relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 border-b-2 px-0.5 pb-2 pt-2.5 text-xs font-medium lg:flex-row lg:gap-2 lg:text-[13px]";
  const look = (on: boolean) => (on ? "border-brand text-brand" : "border-transparent text-stone-700 hover:text-stone-900");
  // Phones show the first four pages; tablets the whole row
  const onPhone = row.slice(0, 4), hidden = (n: (typeof pages)[number]) => !onPhone.includes(n);
  const inMore = [...row.filter(hidden), ...column];
  const moreBadge = (list: typeof pages) => list.reduce((s, n) => s + (badges[n.href] ?? 0), 0);

  return (
    <>
      <div className="ml-auto flex min-w-0 flex-1 items-center justify-end gap-1.5">
        <span className="min-w-0 text-right text-[10px] leading-tight text-stone-700 sm:mr-1 sm:text-xs">
          <span className="block truncate font-semibold text-stone-900">{user.name}</span><span className="block truncate">{tr(roleLabel(user.role))}</span>
        </span>
        <ThemeSwitch /><LangSwitch />
        {shop && <span className="max-sm:hidden"><ShopSwitch on={shop.on} canSwitch={shop.canSwitch} /></span>}
        <Link href="/ajustes" prefetch={false} title={tr("Ajustes")} aria-label={tr("Ajustes")} className={`hidden rounded-lg p-2 sm:block ${path === "/ajustes" ? "text-brand" : "text-stone-700 hover:bg-stone-100 hover:text-stone-900"}`}><Icon name="settings" /></Link>
        <form action={logout} className="-mr-2 flex shrink-0">
          <button title={tr("Cerrar sesión / cambiar de usuario")} className="flex items-center gap-1.5 rounded-lg p-2 text-sm text-stone-700 hover:bg-stone-100 hover:text-stone-900">
            <Icon name="exit" /><span className="sr-only xl:not-sr-only">{tr("Salir")}</span>
          </button>
        </form>
      </div>

      <nav aria-label={tr("Páginas")} className="order-last -mx-4 flex basis-[calc(100%+2rem)] border-t border-stone-200 px-1 sm:px-3">
        {row.map((n) => (
          <Link key={n.href} href={n.href} prefetch={false} aria-current={active(n.href) ? "page" : undefined} className={`${TAB} ${look(active(n.href))} ${hidden(n) ? "max-sm:hidden" : ""}`}>
            <Icon name={n.icon} className="h-5 w-5" /><span className="max-w-full truncate">{tr(n.label)}</span>
            {badge(badges[n.href] ?? 0, "max-lg:absolute max-lg:left-1/2 max-lg:top-1 max-lg:ml-2")}
          </Link>
        ))}
        <details ref={closeOnTap} className={`group min-w-0 flex-1 lg:hidden ${column.length ? "" : "sm:hidden"}`}>
          <summary className={`${TAB} h-full cursor-pointer list-none [&::-webkit-details-marker]:hidden ${look(column.some((n) => active(n.href)))} group-open:text-brand`}>
            <Icon name="more" className="h-5 w-5" />{tr("Más")}
            {/* The ON/OFF is inside on phones: a shop that is off must still be seen */}
            {shop && !shop.on && <span className="absolute right-1 top-1 rounded bg-red-500 px-1 text-[10px] font-bold leading-4 text-white sm:hidden">OFF</span>}
            {badge(moreBadge(inMore), "absolute left-1/2 top-1 ml-2 sm:hidden")}{badge(moreBadge(column), "absolute left-1/2 top-1 ml-2 max-sm:hidden")}
          </summary>
          <div className="absolute inset-x-0 top-full border-b border-stone-200 bg-page p-3 shadow-2xl">
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {inMore.map((n) => (
                <Link key={n.href} href={n.href} prefetch={false} aria-current={active(n.href) ? "page" : undefined}
                  className={`relative flex flex-col items-center gap-1.5 rounded-xl border px-1 py-3 text-xs font-medium ${active(n.href) ? "border-brand bg-brand text-black" : "border-stone-200 bg-card text-stone-800"} ${column.includes(n) ? "" : "sm:hidden"}`}>
                  <Icon name={n.icon} />{tr(n.label)}{badge(badges[n.href] ?? 0, "absolute right-1.5 top-1.5")}
                </Link>
              ))}
              <Link href="/ajustes" prefetch={false} className="flex flex-col items-center gap-1.5 rounded-xl border border-stone-200 bg-card px-1 py-3 text-xs font-medium text-stone-800 sm:hidden"><Icon name="settings" />{tr("Ajustes")}</Link>
            </div>
            {shop && <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-stone-200 bg-card px-3 py-2.5 sm:hidden">
              <span className="text-sm font-semibold text-stone-900">{tr("Recibir pedidos")}</span><ShopSwitch on={shop.on} canSwitch={shop.canSwitch} />
            </div>}
          </div>
        </details>
      </nav>
      {column.length > 0 && (
        <nav aria-label={tr("Administración")} className="admin-side fixed bottom-0 left-0 hidden w-(--admin-side) flex-col gap-1 overflow-y-auto border-r border-stone-200 bg-page p-1 lg:flex xl:p-3 print:hidden">
          <p className="eyebrow px-3 pb-1 pt-2 text-brand max-xl:sr-only">{tr("Administración")}</p>
          {column.map((n) => link(n, "rounded-lg py-3 max-xl:flex-col max-xl:gap-1 max-xl:text-[11px] max-xl:tracking-normal xl:gap-3 xl:px-3 xl:text-sm", "bg-brand text-black", "text-stone-700 hover:bg-stone-100 hover:text-stone-900"))}
        </nav>
      )}
    </>
  );
}

/** "Más" closes after choosing a page and when tapping outside. */
function closeOnTap(el: HTMLDetailsElement | null) {
  if (!el) return;
  const tap = (e: MouseEvent) => {
    const t = e.target as Element;
    if (el.open && (!el.contains(t) || t.closest("a"))) el.open = false;
  };
  document.addEventListener("click", tap);
  return () => document.removeEventListener("click", tap);
}
