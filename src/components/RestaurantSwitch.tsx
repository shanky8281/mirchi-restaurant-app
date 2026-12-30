"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useT } from "@/components/Lang";
import { BRAND, SISTER } from "@/lib/brand";
import { LogoWide, ThemedImg } from "./Logo";

/** First thing in the header: this restaurant's logo, or the logos of both for the roles that work in both (canSwitchApp). The one in the yellow frame is open; a tap on the other opens its app, on the same page. */
export function RestaurantSwitch({ both }: { both: boolean }) {
  const tr = useT();
  const path = usePathname();
  const box = "flex h-9 items-center rounded-lg px-1 sm:h-11 sm:px-3";
  const size = "h-3.5 w-auto object-contain sm:h-6";
  if (!both)
    return <Link href="/" prefetch={false} className="flex h-11 shrink-0 items-center" aria-label={BRAND.name}><LogoWide className="h-5 w-auto object-contain sm:h-7" /></Link>;
  const here = <Link key={BRAND.key} href="/" prefetch={false} aria-current="true" aria-label={BRAND.name} className={`${box} border-2 border-brand bg-brand/10`}><LogoWide className={size} /></Link>;
  const other = (
    // A plain link: it leaves this app
    <a key={SISTER.key} href={`/cambiar?desde=${encodeURIComponent(path)}`} title={tr("Cambiar a {0}", SISTER.name)} aria-label={tr("Cambiar a {0}", SISTER.name)}
      className={`${box} border-2 border-transparent opacity-55 transition-opacity hover:opacity-100 active:opacity-100`}>
      {/* Phones: only its picture, so the name, ES | EN and Salir fit in the same line */}
      <ThemedImg dark={SISTER.logo} light={SISTER.logoLight} alt="" className="h-7 w-7 object-contain mix-blend-lighten light:mix-blend-normal sm:hidden" />
      <ThemedImg dark={SISTER.logoWide} light={SISTER.logoWideLight} alt="" className={`${size} max-sm:hidden`} />
    </a>
  );
  // Always in the same order, so each restaurant stays in its place in both apps
  return <div role="group" aria-label={tr("Restaurante")} className="flex shrink-0 rounded-xl border border-stone-300">{BRAND.key < SISTER.key ? [here, other] : [other, here]}</div>;
}
