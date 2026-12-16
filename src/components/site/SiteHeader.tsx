"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV = [
  { href: "/carta", label: "Carta" },
  { href: "/#promos", label: "Promociones" },
  { href: "/#local", label: "Local y horario" },
  { href: "/#contacto", label: "Contacto" },
];

/** Header of the public website: logo, links and the "Pedir ahora" button, with a drawer on phones. */
export function SiteHeader({ logo, name, delivery, pickup, open }: { logo: string; name: string; delivery: boolean; pickup: boolean; open: boolean }) {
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
      <header className={`sticky top-0 z-40 bg-black text-white transition-shadow ${scrolled ? "shadow-lg shadow-black/30" : ""}`}>
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:h-20">
          <button onClick={() => setDrawer(true)} aria-label="Abrir menú" className="grid h-10 w-10 place-items-center rounded-lg hover:bg-white/10 lg:hidden">
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
          </button>
          <Link href="/" className="flex shrink-0 items-center" aria-label={`${name}, inicio`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logo} alt={name} className="h-8 w-auto object-contain sm:h-11" />
          </Link>
          <nav className="ml-6 hidden items-center gap-1 lg:flex">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href}
                className={`rounded-lg px-3 py-2 text-sm font-bold uppercase tracking-wide hover:bg-white/10 ${path === n.href ? "text-red-400" : "text-white"}`}>{n.label}</Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <button onClick={() => setOrdering(true)}
              className="whitespace-nowrap rounded-full bg-red-600 px-4 py-2.5 text-sm font-extrabold uppercase tracking-wide text-white shadow-md shadow-red-900/40 transition hover:bg-red-500 sm:px-7 sm:py-3">
              Pedir ahora
            </button>
          </div>
        </div>
      </header>

      {/* Phone drawer */}
      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menú">
          <div className="absolute inset-0 bg-black/60" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 left-0 flex w-[82%] max-w-sm flex-col bg-black text-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={logo} alt={name} className="h-8 w-auto object-contain" />
              <button onClick={() => setDrawer(false)} aria-label="Cerrar menú" className="grid h-10 w-10 place-items-center rounded-full text-2xl hover:bg-white/10">✕</button>
            </div>
            <nav className="flex flex-col p-2">
              {NAV.map((n) => (
                <Link key={n.href} href={n.href} onClick={() => setDrawer(false)} className="rounded-lg px-4 py-4 text-lg font-extrabold uppercase tracking-wide hover:bg-white/10">{n.label}</Link>
              ))}
            </nav>
            <div className="mt-auto p-4">
              <button onClick={() => { setDrawer(false); setOrdering(true); }} className="w-full rounded-full bg-red-600 py-4 text-lg font-extrabold uppercase tracking-wide">Pedir ahora</button>
            </div>
          </div>
        </div>
      )}

      {/* Start an order: delivery or pickup */}
      {ordering && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Empezar pedido"
          onMouseDown={(e) => { if (e.target === e.currentTarget) setOrdering(false); }}>
          <div className="w-full max-w-md rounded-t-3xl bg-white p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-stone-900 shadow-2xl sm:rounded-3xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-2xl font-extrabold uppercase tracking-tight">¿Cómo quieres tu pedido?</h2>
                {!open && <p className="mt-1 text-sm font-semibold text-red-700">Ahora no estamos recibiendo pedidos online. Puedes ver la carta.</p>}
              </div>
              <button onClick={() => setOrdering(false)} aria-label="Cerrar" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-stone-100 text-stone-600">✕</button>
            </div>
            <div className="mt-5 grid gap-3">
              {delivery && <OrderOption href="/pedir?modo=delivery" icon="🛵" title="Delivery" text="Te lo llevamos. Pago online." />}
              {pickup && <OrderOption href="/pedir?modo=retiro" icon="🛍️" title="Retiro en local" text="Pide ahora y pasa a buscarlo." />}
              {!delivery && !pickup && <OrderOption href="/carta" icon="📖" title="Ver la carta" text="Mira nuestros platos y precios." />}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function OrderOption({ href, icon, title, text }: { href: string; icon: string; title: string; text: string }) {
  return (
    <Link href={href} className="flex items-center gap-4 rounded-2xl border-2 border-stone-200 p-4 transition hover:border-red-600 hover:bg-red-50">
      <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-red-600 text-3xl">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-extrabold uppercase">{title}</span>
        <span className="block text-sm text-stone-600">{text}</span>
      </span>
      <span className="text-2xl text-stone-400">›</span>
    </Link>
  );
}
