"use client";

import { ThemeSwitch } from "@/components/Theme";
import { LogoWide } from "@/components/Logo";
import { LangSwitch, useT } from "@/components/Lang";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon, type IconName } from "@/components/Icon";
import { BRAND } from "@/lib/brand";
import { listMyOrders } from "./club-actions";
import { myOrderTokens, useCartCount } from "./browser-store";

export type StorePage = "club" | "pedidos" | "compras" | "local" | "reservar";

const PLACES: { href: string; label: string; icon: IconName; page?: StorePage }[] = [
  { href: "/pedir/local", label: "Dónde estamos", icon: "pin", page: "local" },
  { href: "/pedir/reservar", label: "Reserva tu mesa", icon: "calendar", page: "reservar" },
  { href: "/pedir", label: "Menú", icon: "menu" },
];

/** How many orders of this customer are on their way. */
function useActiveOrders(on: boolean) {
  const [active, setActive] = useState(0);
  useEffect(() => {
    if (!on) return;
    let mounted = true;
    const load = () => { if (document.visibilityState === "visible") listMyOrders(myOrderTokens()).then((o) => { if (mounted) setActive(o.filter((x) => x.active).length); }).catch(() => {}); };
    load();
    const t = setInterval(load, 60_000);
    return () => { mounted = false; clearInterval(t); };
  }, [on]);
  return active;
}

/** Pedidos and Carro next to the search: always on screen, and yellow while there is something in them. */
export function StoreActions({ onCart }: { onCart: () => void }) {
  const tr = useT();
  const active = useActiveOrders(true), cart = useCartCount();
  const look = (n: number) => `relative flex h-[46px] w-[58px] shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl border text-[11px] font-semibold leading-none transition-colors sm:w-auto sm:flex-row sm:gap-2 sm:px-4 sm:text-sm ${n ? "border-brand bg-brand text-black" : "border-stone-200 text-stone-900 hover:border-brand hover:text-brand"}`;
  const inside = (icon: IconName, label: string, n: number) => (
    <><Icon name={icon} className="h-5 w-5" />{tr(label)}
      {n > 0 && <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full border border-page bg-white px-1 text-[11px] font-bold leading-none text-black">{n}</span>}</>
  );
  return (
    <div className="flex shrink-0 gap-2 pr-1.5">
      <Link href="/pedir/pedidos" aria-label={active ? tr("Pedidos, {0} en curso", active) : tr("Pedidos")} className={look(active)}>{inside("delivery", tr("Pedidos"), active)}</Link>
      <button type="button" onClick={onCart} aria-label={tr("Carro, {0} productos", cart)} className={look(cart)}>{inside("bag", tr("Carro"), cart)}</button>
    </div>
  );
}

/** First row of every page of the store: the logo, and the customer's club, orders, purchases and cart. */
export function StoreHeader({ page, store = false }: { page?: StorePage; /** The menu itself: Pedidos and Carro are in its search row, which stays on screen while scrolling. */ store?: boolean }) {
  const tr = useT();
  const cart = useCartCount();
  const active = useActiveOrders(!store);
  const here = (p: (typeof PLACES)[number]) => (p.page ? p.page === page : store);
  const item = (current: boolean) => `relative flex h-12 min-w-12 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-semibold leading-none transition-colors sm:min-w-20 sm:text-sm ${current ? "text-brand" : "text-stone-900 hover:text-brand"}`;
  const inside = (icon: IconName, label: string, n = 0) => (
    <>
      <span className="relative"><Icon name={icon} className="h-6 w-6" />
        {n > 0 && <span className="absolute -right-2.5 -top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-brand px-1 text-[11px] font-bold leading-none text-black">{n}</span>}
      </span>
      {tr(label)}
    </>
  );
  return (
    <header className="bg-page text-stone-900">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-2.5">
        <Link href="/pedir" aria-label={tr("{0}, tienda", BRAND.name)} className="min-w-0 shrink">
          <LogoWide className="h-auto max-h-9 w-auto max-w-full object-contain sm:max-h-12" />
        </Link>
        <nav aria-label={tr("Restaurante y cuenta")} className="-mr-1 flex shrink-0 items-center sm:gap-2">
          {PLACES.map((p) => <Link key={p.href} href={p.href} aria-current={here(p) ? "page" : undefined} className={`${item(here(p))} max-lg:hidden`}>{inside(p.icon, p.label)}</Link>)}
          <Link href="/pedir/club" aria-current={page === "club" ? "page" : undefined} className={item(page === "club")}>{inside("star", tr("Club"))}</Link>
          {!store && <Link href="/pedir/pedidos" aria-current={page === "pedidos" ? "page" : undefined} aria-label={active ? tr("Pedidos, {0} en curso", active) : tr("Pedidos")} className={item(page === "pedidos")}>{inside("delivery", tr("Pedidos"), active)}</Link>}
          <Link href="/pedir/compras" aria-current={page === "compras" ? "page" : undefined} className={item(page === "compras")}>{inside("bill", tr("Compras"))}</Link>
          {!store && <Link href="/pedir?carro=1" aria-label={tr("Carro, {0} productos", cart)} className={item(false)}>{inside("bag", tr("Carro"), cart)}</Link>}
          {/* On phones only the other language fits, and beside five icons the two buttons go one above the other */}
          <div className={`ml-1 flex shrink-0 items-center gap-1 sm:gap-1.5 ${store ? "" : "max-sm:flex-col max-sm:[&>button]:h-[26px]"}`}>
            <ThemeSwitch />
            <LangSwitch className="max-sm:[&>[aria-pressed=true]]:hidden" />
          </div>
        </nav>
      </div>
      {/* No room beside the logo on phones: a row of their own */}
      <nav aria-label={tr("El restaurante")} className="mx-auto flex max-w-6xl justify-between gap-2 px-4 pb-1 sm:justify-start sm:gap-8 lg:hidden">
        {PLACES.map((p) => (
          <Link key={p.href} href={p.href} aria-current={here(p) ? "page" : undefined}
            className={`flex items-center gap-1.5 whitespace-nowrap py-2 text-[13px] font-semibold transition-colors sm:text-sm ${here(p) ? "text-brand" : "text-stone-900 hover:text-brand"}`}><Icon name={p.icon} className="h-[18px] w-[18px]" />{tr(p.label)}</Link>
        ))}
      </nav>
    </header>
  );
}

/** Page of the store other than the menu itself. */
export function StorePageShell({ page, title, wide = false, children }: { page?: StorePage; title?: string; wide?: boolean; children: React.ReactNode }) {
  const tr = useT();
  return (
    <div data-public className="-m-4 min-h-screen bg-page">
      <div className="border-b border-stone-200"><StoreHeader page={page} /></div>
      <div className={`mx-auto px-4 py-8 ${wide ? "max-w-6xl" : "max-w-2xl"}`}>
        {title && <h1 className="display mb-6 text-4xl leading-[1.08] text-stone-900 sm:text-5xl">{tr(title)}</h1>}
        {children}
      </div>
    </div>
  );
}
