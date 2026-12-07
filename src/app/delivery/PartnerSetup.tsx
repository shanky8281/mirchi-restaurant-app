import Link from "next/link";
import type { ReactNode } from "react";

/** Guide page for a delivery app whose order API needs the app's approval first. */
export function PartnerSetup({ name, color, steps, links, note }: {
  name: string; color: string; steps: ReactNode[]; links: { href: string; label: string }[]; note?: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/pedidos" className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50">← Delivery</Link>
        <h1 className="text-2xl font-bold" style={{ color }}>{name}</h1>
        <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">Esperando acceso de {name}</span>
      </div>
      <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <h2 className="font-semibold text-stone-900">Cómo conectar</h2>
        <p className="mt-1 text-sm text-stone-600">{name} solo entrega acceso a su API de pedidos a integraciones aprobadas. Estos son los pasos:</p>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-stone-700">
          {steps.map((s, i) => <li key={i}>{s}</li>)}
        </ol>
        <div className="mt-4 flex flex-wrap gap-2">
          {links.map((l) => (
            <a key={l.href} href={l.href} target="_blank" rel="noreferrer" className="rounded-xl px-4 py-2.5 text-sm font-semibold text-white" style={{ background: color }}>{l.label} ↗</a>
          ))}
        </div>
      </section>
      <section className="rounded-2xl border border-stone-200 bg-white p-5 text-sm text-stone-700 shadow-sm">
        <h2 className="font-semibold text-stone-900">Mientras tanto</h2>
        <p className="mt-1">Ingresa los pedidos de {name} en Delivery con <b>+ Nuevo pedido</b> y elige “{name}” como origen. Al entregarlos se registran con el medio de pago “{name}” si existe.</p>
        {note}
      </section>
    </div>
  );
}
