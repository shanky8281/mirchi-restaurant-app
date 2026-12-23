"use client";

import { useT } from "@/components/Lang";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CLUB } from "@/lib/club-rules";

export function ClientesTabs() {
  const tr = useT();
  const path = usePathname();
  return (
    <nav aria-label={tr("Clientes")} className="flex gap-1 border-b border-stone-200">
      {[["/clientes", tr("Todos")], ["/clientes/club", CLUB.name]].map(([href, text]) => (
        <Link key={href} href={href} aria-current={path === href ? "page" : undefined}
          className={`border-b-2 px-4 py-2.5 text-sm font-semibold ${path === href ? "border-brand text-brand" : "border-transparent text-stone-600 hover:text-stone-900"}`}>{tr(text)}</Link>
      ))}
    </nav>
  );
}
