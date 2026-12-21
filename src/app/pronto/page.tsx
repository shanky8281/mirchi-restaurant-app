import type { Metadata } from "next";
import Link from "next/link";
import { BRAND } from "@/lib/brand";
import { CustomerChat } from "@/components/CustomerChat";
import { Quotes } from "./Quotes";

export const metadata: Metadata = {
  title: `${BRAND.name} · Muy pronto`,
  description: `${BRAND.name}: estamos preparando nuestra nueva web. Mientras tanto, pide online para retiro o delivery.`,
};

const QUOTES: Record<string, string[]> = {
  casaji: [
    "Nuestra web está marinando en ají. Las cosas buenas toman su tiempo.",
    "Estamos picando cebolla para la nueva web. Por eso los ojos llorosos.",
    "Le estamos poniendo ají a esta página. Va a quedar picante.",
  ],
  mirchi: [
    "Nuestra web está en el tandoor. Sale calentita muy pronto.",
    "Le estamos echando más masala a esta página. Paciencia, que va a quedar sabrosa.",
    "Esta página es como un buen curry: se cocina a fuego lento.",
  ],
};
const COMMON = [
  "El chef dijo «cinco minutitos» hace tres días. Ya casi está, lo prometemos.",
  "Estamos cocinando algo grande. Mientras tanto, la cocina sigue abierta.",
];

/** Public home page while the new website is being made (casaji.cl and mirchi.cl show this at "/"). Only /pedir is open. */
export default function ProntoPage() {
  const quotes = [...(QUOTES[BRAND.key] ?? []), ...COMMON];
  return (
    <div data-public className="-m-4 flex min-h-[100svh] flex-col items-center justify-center bg-black px-6 py-12 text-center text-white">
      <div aria-hidden className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_50%_35%,#7f1d1d_0,#000_65%)] opacity-80" />
      <main className="relative flex w-full max-w-2xl flex-col items-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={BRAND.logoWide} alt={BRAND.name} className="h-16 w-auto object-contain sm:h-24" />
        <p className="mt-10 text-5xl" aria-hidden>👨‍🍳🔥</p>
        <Quotes quotes={quotes} />
        <p className="mt-6 text-base font-semibold uppercase tracking-widest text-red-400 sm:text-lg">Estamos trabajando para atenderte muy pronto</p>
        <p className="mt-8 text-stone-300">Pero no te quedes con hambre: ya puedes pedir online.</p>
        <Link href="/pedir"
          className="mt-4 rounded-full bg-red-600 px-10 py-4 text-lg font-extrabold uppercase tracking-wide text-white shadow-lg shadow-red-900/40 transition hover:bg-red-500">
          Pedir online
        </Link>
      </main>
      <CustomerChat />
      <footer className="relative mt-16 text-xs text-stone-500">
        © {BRAND.name} · <Link href="/privacidad" className="hover:text-stone-300">Política de privacidad</Link>
      </footer>
    </div>
  );
}
