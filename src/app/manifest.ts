import type { MetadataRoute } from "next";
import { BRAND } from "@/lib/brand";
import { isWebsite } from "@/lib/lang";

/** What a phone or computer installs. The staff app is called "… POS" and has POS on its icon; the website keeps the plain logo. */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const website = await isWebsite();
  const icons = website ? BRAND : BRAND.pos;
  const name = website ? BRAND.name : BRAND.posName;
  return {
    name,
    short_name: name,
    description: website ? BRAND.about : BRAND.tagline,
    start_url: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#000000",
    theme_color: "#000000",
    icons: [
      { src: icons.icon192, sizes: "192x192", type: "image/png" },
      { src: icons.appleIcon, sizes: "180x180", type: "image/png" },
      { src: icons.icon512, sizes: "512x512", type: "image/png" },
    ],
  };
}
