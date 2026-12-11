// Restaurant branding in one place. Which restaurant is chosen at build time (BRAND env, see brands.ts).
import { pickBrand } from "./brands";

const b = pickBrand(process.env.BRAND);

export const BRAND = {
  key: b.key,
  name: b.name,
  company: b.company,
  domain: b.domain,
  staffOrigin: b.staffOrigin,
  tagline: "Mesas, cocina y delivery",
  /** Square logo on black. */
  logo: `${b.assets}/logo.png`,
  /** Wide logo (light text, transparent background) for dark headers. */
  logoWide: `${b.assets}/logo-wide.png`,
  /** Black & white logo for printed bills. */
  logoPrint: `${b.assets}/logo-print.png`,
  icon192: `${b.assets}/icon-192.png`,
  icon512: `${b.assets}/icon-512.png`,
  appleIcon: `${b.assets}/apple-icon.png`,
  favicon: `${b.assets}/favicon.png`,
};
