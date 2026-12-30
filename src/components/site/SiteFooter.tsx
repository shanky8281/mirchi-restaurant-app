import { getT } from "@/lib/lang";
import Link from "next/link";

const ICONS: Record<string, React.ReactNode> = {
  instagram: <path d="M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4Zm5 5a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm5.5-1.5a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z" />,
  facebook: <path d="M14 8h3V4h-3a4 4 0 0 0-4 4v2H8v4h2v7h4v-7h3l1-4h-4V8Z" />,
  tiktok: <path d="M15 3c.4 2.3 1.9 3.9 4.5 4v3.4a7.6 7.6 0 0 1-4.4-1.4v6.5A5.5 5.5 0 1 1 9.6 10v3.5a2 2 0 1 0 1.9 2V3H15Z" />,
  whatsapp: <path d="M12 3a9 9 0 0 0-7.8 13.5L3 21l4.6-1.2A9 9 0 1 0 12 3Zm4.7 12.6c-.2.6-1.2 1.1-1.7 1.2-.4 0-1 .1-3.1-.8a10.4 10.4 0 0 1-4-3.6c-.4-.6-.9-1.6-.9-2.6 0-1 .6-1.6.8-1.8.2-.2.4-.3.6-.3h.4c.2 0 .4 0 .6.5l.8 1.9c.1.2.1.4 0 .6l-.4.6-.3.4c.1.3.6 1 1.2 1.6.8.7 1.5 1 1.8 1.1l.5-.1.7-.9c.2-.2.4-.2.6-.1l1.8.9c.3.1.4.2.5.3.1.2.1.7-.1 1.1Z" />,
};

export async function SiteFooter({ name, links, address }: { name: string; links: { key: string; label: string; href: string }[]; address: string }) {
  const tr = await getT();
  return (
    <footer className="border-t border-stone-200 bg-page text-stone-700">
      <div className="mx-auto grid max-w-6xl gap-8 px-6 py-12 sm:grid-cols-3">
        <div>
          <p className="display text-3xl text-stone-900">{name}</p>
          {address && <p className="mt-2 text-sm">{address}</p>}
          {links.length > 0 && (
            <div className="mt-4 flex gap-2">
              {links.map((l) => (
                <a key={l.key} href={l.href} target="_blank" rel="noopener" aria-label={tr(l.label)}
                  className="grid h-11 w-11 place-items-center border border-stone-200 text-stone-800 transition-colors hover:border-brand hover:text-brand">
                  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor">{ICONS[l.key]}</svg>
                </a>
              ))}
            </div>
          )}
        </div>
        <nav className="grid content-start gap-3 text-xs font-medium uppercase tracking-[0.12em]">
          <Link href="/pedir" className="hover:text-stone-900">{tr("Pedir online")}</Link>
          <Link href="/carta" className="hover:text-stone-900">{tr("Carta")}</Link>
          <Link href="/#promos" className="hover:text-stone-900">{tr("Promociones")}</Link>
          <Link href="/#local" className="hover:text-stone-900">{tr("Local y horario")}</Link>
        </nav>
        <nav className="grid content-start gap-2 text-sm">
          <Link href="/#contacto" className="hover:text-stone-900">{tr("Contacto")}</Link>
          <Link href="/privacidad" className="hover:text-stone-900">{tr("Política de privacidad")}</Link>
        </nav>
      </div>
      <p className="border-t border-stone-200 px-6 py-4 text-center text-xs text-stone-400">{tr("© {0} {1}. Todos los derechos reservados.", new Date().getFullYear(), name)}</p>
    </footer>
  );
}
