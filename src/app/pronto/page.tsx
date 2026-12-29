import { ThemeSwitch } from "@/components/Theme";
import { LogoWide } from "@/components/Logo";
import { getT } from "@/lib/lang";
import type { Metadata } from "next";
import Link from "next/link";
import { BRAND, WEBSITE_ICONS } from "@/lib/brand";
import { AdTracking } from "@/components/AdTracking";
import { CustomerChat } from "@/components/CustomerChat";
import { LangSwitch } from "@/components/Lang";
import { Icon } from "@/components/Icon";
import { Quotes } from "./Quotes";

export const metadata: Metadata = { ...WEBSITE_ICONS,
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
export default async function ProntoPage() {
  const tr = await getT();
  const quotes = [...(QUOTES[BRAND.key] ?? []), ...COMMON].map((q) => tr(q));
  return (
    <>
    <AdTracking />
    <div data-public className="-m-4 relative flex bg-page min-h-[100svh] flex-col items-center justify-center px-6 py-12 text-center">
      <div className="absolute right-4 top-4 flex items-center gap-1.5"><ThemeSwitch /><LangSwitch /></div>
      <main className="relative flex w-full max-w-4xl flex-col items-center">
        <LogoWide className="h-14 w-auto object-contain sm:h-16" />
        <div className="mt-12" />
        <Quotes quotes={quotes} />
        <p className="mt-6 max-w-md text-lg leading-relaxed text-stone-700">{tr("Estamos trabajando para atenderte muy pronto. Pero no te quedes con hambre: ya puedes pedir online.")}</p>
        <Link href="/pedir"
          className="btn btn-main mt-10 px-12 py-4">
          <Icon name="bag" />{" "}{tr("Pedir online")}
        </Link>
      </main>
      <CustomerChat />
      <footer className="relative mt-16 text-xs text-stone-400">
        © {BRAND.name} · <Link href="/privacidad" className="hover:text-stone-700">{tr("Política de privacidad")}</Link>
      </footer>
    </div>
    </>
  );
}
