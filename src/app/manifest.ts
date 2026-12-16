import type { MetadataRoute } from "next";
import { BRAND } from "@/lib/brand";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: BRAND.name,
    short_name: BRAND.name,
    description: BRAND.tagline,
    start_url: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#000000",
    theme_color: "#000000",
    icons: [
      { src: BRAND.icon192, sizes: "192x192", type: "image/png" },
      { src: BRAND.appleIcon, sizes: "180x180", type: "image/png" },
      { src: BRAND.icon512, sizes: "512x512", type: "image/png" },
    ],
  };
}
