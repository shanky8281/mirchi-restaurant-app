// The same app runs for more than one restaurant. Each build picks one with BRAND=<key>
// (npm run build with BRAND=mirchi). next.config.ts inlines it, so pages prerendered at build time
// and pages rendered on the server always agree.

export type BrandConfig = {
  key: string;
  name: string;
  /** Legal name shown on the privacy page. */
  company: string;
  /** Public website domain (customer pages), e.g. casaji.cl */
  domain: string;
  /** Staff app address, e.g. https://app.casaji.cl */
  staffOrigin: string;
  /** One-line description shown to customers. */
  tagline: string;
  /** Headline of the online store, in two lines (the second one in gold). */
  headline: [string, string];
  /** The other restaurant of the same group (shown on the online store). */
  sister: string;
  /** Folder under public/ with logo.png, logo-wide.png, icon-192.png, icon-512.png, apple-icon.png, favicon.png */
  assets: string;
};

export const BRANDS: Record<string, BrandConfig> = {
  casaji: {
    key: "casaji", name: "Casa Aji", company: "Mirchi Comidas SpA",
    domain: "casaji.cl", staffOrigin: "https://app.casaji.cl", assets: "/brand",
    tagline: "Comida peruana y asiática", headline: ["Perú y Asia", "a tu mesa"], sister: "mirchi",
  },
  mirchi: {
    key: "mirchi", name: "Mirchi", company: "Mirchi Comidas SpA",
    domain: "mirchi.cl", staffOrigin: "https://app.mirchi.cl", assets: "/brand/mirchi",
    tagline: "Comida india y exótica", headline: ["Sabores de la India", "a tu mesa"], sister: "casaji",
  },
};

export function pickBrand(key: string | undefined): BrandConfig {
  return BRANDS[(key ?? "").toLowerCase()] ?? BRANDS.casaji;
}
