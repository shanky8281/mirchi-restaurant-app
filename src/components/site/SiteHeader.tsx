"use client";

import { LangSwitch, useT } from "@/components/Lang";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/Icon";

const NAV = [
  { href: "/carta", label: "Carta" },
  { href: "/pedir/reservar", label: "Reserva tu mesa" },
  { href: "/#promos", label: "Promociones" },
  { href: "/#local", label: "Local y horario" },
  { href: "/#contacto", label: "Contacto" },
];

/** Header of the public website: logo, links and the "Pedir ahora" button, with a drawer on phones. */
export function SiteHeader({ logo, name, delivery, pickup, open }: { logo: string; name: string; delivery: boolean; pickup: boolean; open: boolean }) {
  const tr = useT();
  const [drawer, setDrawer] = useState(false);
  const [ordering, setOrdering] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const path = usePathname();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 10);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    document.body.style.overflow = drawer || ordering ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [drawer, ordering]);

  return (
    <>
      <header className={`sticky top-0 z-40 border-b border-white/10 bg-black text-white transition-shadow ${scrolled ? "shadow-lg shadow-black/30" : ""}`}>
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:h-20">
          <button onClick={() => setDrawer(true)} aria-label={tr("Abrir menú")} className="grid h-10 w-10 place-items-center rounded-lg hover:bg-white/10 lg:hidden">
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
          </button>
          <Link href="/" className="flex shrink-0 items-center" aria-label={tr("{0}, inicio", name)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logo} alt={name} className="h-8 w-auto object-contain sm:h-11" />
          </Link>
          <nav className="mx-auto hidden items-center gap-4 lg:flex">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href}
                className={`px-3 py-2 text-xs font-medium uppercase tracking-[0.12em] transition-colors hover:text-brand ${path === n.href ? "text-brand" : "text-neutral-200"}`}>{tr(n.label)}</Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2 lg:ml-0">
            <LangSwitch className="max-sm:[&>[aria-pressed=true]]:hidden" />
            <button onClick={() => setOrdering(true)}
              className="btn btn-main min-h-11 whitespace-nowrap px-4 py-2 text-xs sm:px-6">
              {tr("Pedir ahora")}
            </button>
          </div>
        </div>
      </header>

      {/* Phone drawer */}
      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label={tr("Menú")}>
          <div className="absolute inset-0 bg-black/60" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 left-0 flex w-[82%] max-w-sm flex-col bg-black text-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={logo} alt={name} className="h-8 w-auto object-contain" />
              <button onClick={() => setDrawer(false)} aria-label={tr("Cerrar menú")} className="grid h-10 w-10 place-items-center rounded-full text-2xl hover:bg-white/10">✕</button>
            </div>
            <nav className="flex flex-col p-2">
              {NAV.map((n) => (
                <Link key={n.href} href={n.href} onClick={() => setDrawer(false)} className="display border-b border-white/10 px-4 py-4 text-xl hover:text-brand">{tr(n.label)}</Link>
              ))}
            </nav>
            <div className="mt-auto p-4">
              <button onClick={() => { setDrawer(false); setOrdering(true); }} className="btn btn-main w-full py-4">{tr("Pedir ahora")}</button>
            </div>
          </div>
        </div>
      )}

      {/* Start an order: delivery or pickup */}
      {ordering && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={tr("Empezar pedido")}
          onMouseDown={(e) => { if (e.target === e.currentTarget) setOrdering(false); }}>
          <div className="w-full max-w-md rounded-t-3xl bg-card p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-stone-900 shadow-2xl sm:rounded-3xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="display text-3xl leading-tight">{tr("¿Cómo quieres tu pedido?")}</h2>
                {!open && <p className="mt-1 text-sm font-semibold text-red-700">{tr("Ahora no estamos recibiendo pedidos online. Puedes ver la carta.")}</p>}
              </div>
              <button onClick={() => setOrdering(false)} aria-label={tr("Cerrar")} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-stone-100 text-stone-600">✕</button>
            </div>
            <div className="mt-5 grid gap-3">
              {delivery && <OrderOption href="/pedir?modo=delivery" icon="delivery" title={tr("Delivery")} text={tr("Te lo llevamos. Pago online.")} />}
              {pickup && <OrderOption href="/pedir?modo=retiro" icon="bag" title={tr("Retiro en local")} text={tr("Pide ahora y pasa a buscarlo.")} />}
              {!delivery && !pickup && <OrderOption href="/carta" icon="menu" title={tr("Ver la carta")} text={tr("Mira nuestros platos y precios.")} />}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function OrderOption({ href, icon, title, text }: { href: string; icon: IconName; title: string; text: string }) {
  const tr = useT();
  return (
    <Link href={href} className="flex items-center gap-4 rounded-2xl border border-stone-200 p-4 transition-colors hover:border-brand hover:bg-stone-50">
      <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-black text-brand"><Icon name={icon} className="h-6 w-6" /></span>
      <span className="min-w-0 flex-1">
        <span className="display block text-lg">{tr(title)}</span>
        <span className="block text-sm text-stone-600">{tr(text)}</span>
      </span>
      <span className="text-2xl text-stone-400">›</span>
    </Link>
  );
}
