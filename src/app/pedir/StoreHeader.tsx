"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon, type IconName } from "@/components/Icon";
import { BRAND } from "@/lib/brand";
import { listMyOrders } from "./club-actions";
import { myOrderTokens, useCartCount } from "./browser-store";

export type StorePage = "club" | "pedidos" | "compras";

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

/** "Pedidos" next to the search: always on screen, and yellow while an order is on its way. */
export function OrdersButton() {
  const active = useActiveOrders(true);
  return (
    <Link href="/pedir/pedidos" aria-label={active ? `Pedidos, ${active} en curso` : "Pedidos"}
      className={`inline-flex h-[46px] shrink-0 items-center gap-2 rounded-xl border px-3 text-sm font-semibold transition-colors ${active ? "border-brand bg-brand text-black" : "border-stone-200 text-white hover:border-brand hover:text-brand"}`}>
      <Icon name="delivery" className="h-5 w-5" />Pedidos
      {active > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-black px-1 text-xs font-bold text-brand">{active}</span>}
    </Link>
  );
}

/** First row of every page of the store: the logo, and the customer's club, orders, purchases and cart. */
export function StoreHeader({ page, onCart }: { page?: StorePage; /** On the store itself the cart opens on top of the menu. */ onCart?: () => void }) {
  const cart = useCartCount();
  // On the store itself "Pedidos" is in the search row, which stays on screen while scrolling
  const active = useActiveOrders(!onCart);
  const item = (current: boolean) => `relative flex h-12 min-w-12 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-semibold leading-none transition-colors sm:min-w-20 sm:text-sm ${current ? "text-brand" : "text-white hover:text-brand"}`;
  const inside = (icon: IconName, label: string, n = 0) => (
    <>
      <span className="relative"><Icon name={icon} className="h-6 w-6" />
        {n > 0 && <span className="absolute -right-2.5 -top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-brand px-1 text-[11px] font-bold leading-none text-black">{n}</span>}
      </span>
      {label}
    </>
  );
  return (
    <header className="bg-black text-white">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-2.5">
        <Link href="/pedir" aria-label={`${BRAND.name}, tienda`} className="min-w-0 shrink">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={BRAND.logoWide} alt={BRAND.name} className="h-auto max-h-9 w-auto max-w-full object-contain sm:max-h-12" />
        </Link>
        <nav aria-label="Tu cuenta" className="-mr-1 flex shrink-0 items-center sm:gap-2">
          <Link href="/pedir/club" aria-current={page === "club" ? "page" : undefined} className={item(page === "club")}>{inside("star", "Club")}</Link>
          {!onCart && <Link href="/pedir/pedidos" aria-current={page === "pedidos" ? "page" : undefined} aria-label={active ? `Pedidos, ${active} en curso` : "Pedidos"} className={item(page === "pedidos")}>{inside("delivery", "Pedidos", active)}</Link>}
          <Link href="/pedir/compras" aria-current={page === "compras" ? "page" : undefined} className={item(page === "compras")}>{inside("bill", "Compras")}</Link>
          {onCart
            ? <button type="button" onClick={onCart} aria-label={`Carro, ${cart} productos`} className={item(false)}>{inside("bag", "Carro", cart)}</button>
            : <Link href="/pedir?carro=1" aria-label={`Carro, ${cart} productos`} className={item(false)}>{inside("bag", "Carro", cart)}</Link>}
        </nav>
      </div>
    </header>
  );
}

/** Page of the store other than the menu itself. */
export function StorePageShell({ page, title, children }: { page?: StorePage; title?: string; children: React.ReactNode }) {
  return (
    <div data-public className="-m-4 min-h-screen bg-black">
      <div className="border-b border-stone-200"><StoreHeader page={page} /></div>
      <div className="mx-auto max-w-2xl px-4 py-8">
        {title && <h1 className="display mb-6 text-2xl text-white sm:text-3xl">{title}</h1>}
        {children}
      </div>
    </div>
  );
}
