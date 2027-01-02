/* eslint-disable @next/next/no-img-element */
import { BRAND } from "@/lib/brand";

/** A picture with one version for dark mode and one for white mode; CSS shows the right one. */
export function ThemedImg({ dark, light, alt, className }: { dark: string; light: string; alt: string; className: string }) {
  return (
    <>
      <img src={dark} alt={alt} className={`${className} light:hidden`} />
      <img src={light} alt={alt} className={`${className} not-light:hidden`} />
    </>
  );
}

/** Wide logo of the restaurant, for headers. */
export const LogoWide = ({ className }: { className: string }) => <ThemedImg dark={BRAND.logoWide} light={BRAND.logoWideLight} alt={BRAND.name} className={className} />;

/** Square logo of the restaurant, without its black background. */
export const LogoSquare = ({ className, alt = "" }: { className: string; alt?: string }) => <ThemedImg dark={BRAND.logo} light={BRAND.logoLight} alt={alt} className={`${className} mix-blend-lighten light:mix-blend-normal`} />;
