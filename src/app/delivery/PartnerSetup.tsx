import { getT } from "@/lib/lang";
import Link from "next/link";
import type { ReactNode } from "react";

/** Guide page for a delivery app whose order API needs the app's approval first. */
export async function PartnerSetup({ name, color, steps, links, note }: {
  name: string; color: string; steps: ReactNode[]; links: { href: string; label: string }[]; note?: ReactNode;
}) {
  const tr = await getT();
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/pedidos" className="rounded-xl border border-stone-300 bg-card px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50">{tr("← Delivery")}</Link>
        <h1 className="text-2xl font-bold" style={{ color }}>{name}</h1>
        <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">{tr("Esperando acceso de {0}", name)}</span>
      </div>
      <section className="rounded-2xl border border-stone-200 bg-card p-5 shadow-sm">
        <h2 className="font-semibold text-stone-900">{tr("Cómo conectar")}</h2>
        <p className="mt-1 text-sm text-stone-600">{tr("{0} solo entrega acceso a su API de pedidos a integraciones aprobadas. Estos son los pasos:", name)}</p>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-stone-700">
          {steps.map((s, i) => <li key={i}>{s}</li>)}
        </ol>
        <div className="mt-4 flex flex-wrap gap-2">
          {links.map((l) => (
            <a key={l.href} href={l.href} target="_blank" rel="noreferrer" className="rounded-xl px-4 py-2.5 text-sm font-semibold text-white" style={{ background: color }}>{tr(l.label)} ↗</a>
          ))}
        </div>
      </section>
      <section className="rounded-2xl border border-stone-200 bg-card p-5 text-sm text-stone-700 shadow-sm">
        <h2 className="font-semibold text-stone-900">{tr("Mientras tanto")}</h2>
        <p className="mt-1">{tr("Ingresa los pedidos de {0} en Delivery con", name)}{" "}<b>{tr("+ Nuevo pedido")}</b>{" "}{tr("y elige “{0}” como origen. Al entregarlos se registran con el medio de pago “{1}” si existe.", name, name)}</p>
        {note}
      </section>
    </div>
  );
}
