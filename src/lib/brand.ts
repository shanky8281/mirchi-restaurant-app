// Restaurant branding in one place. Which restaurant is chosen at build time (BRAND env, see brands.ts).
import { pickBrand } from "./brands";

const b = pickBrand(process.env.BRAND);

const sister = pickBrand(b.sister);

/** The other restaurant of the group, promoted on the online store. Its logo files ship in every build. */
export const SISTER = { key: sister.key, staffOrigin: sister.staffOrigin, name: sister.name, about: sister.tagline, url: `https://${sister.domain}/pedir`, logo: `${sister.assets}/logo.png`, logoLight: `${sister.assets}/logo-light.png`, logoWide: `${sister.assets}/logo-wide.png`, logoWideLight: `${sister.assets}/logo-wide-light.png` };

export const BRAND = {
  key: b.key,
  name: b.name,
  /** Name of the staff app under its icon, to tell it from the website. */
  posName: `${b.name} POS`,
  company: b.company,
  domain: b.domain,
  staffOrigin: b.staffOrigin,
  tagline: "Mesas, cocina y delivery",
  /** Customer-facing description, e.g. "Comida peruana y asiática". */
  about: b.tagline,
  address: b.address,
  phone: b.phone,
  instagram: b.instagram,
  /** Square logo on black. */
  logo: `${b.assets}/logo.png`,
  /** Square logo for white mode (transparent, dark letters). */
  logoLight: `${b.assets}/logo-light.png`,
  /** Wide logo (light text, transparent background) for dark headers. */
  logoWide: `${b.assets}/logo-wide.png`,
  /** Wide logo with dark letters, for white mode. */
  logoWideLight: `${b.assets}/logo-wide-light.png`,
  /** Black & white logo for printed bills. */
  logoPrint: `${b.assets}/logo-print.png`,
  icon192: `${b.assets}/icon-192.png`,
  icon512: `${b.assets}/icon-512.png`,
  appleIcon: `${b.assets}/apple-icon.png`,
  favicon: `${b.assets}/favicon.png`,
  /** The same icons with a yellow POS band, for the staff app. */
  pos: { icon192: `${b.assets}/pos-icon-192.png`, icon512: `${b.assets}/pos-icon-512.png`, appleIcon: `${b.assets}/pos-apple-icon.png`, favicon: `${b.assets}/pos-favicon.png` },
};

/** Icon and name of the customer pages. The layout's own ones are the staff app's, with POS. */
export const WEBSITE_ICONS = {
  appleWebApp: { capable: true, title: b.name, statusBarStyle: "black-translucent" as const },
  icons: { icon: BRAND.favicon, apple: BRAND.appleIcon },
};
