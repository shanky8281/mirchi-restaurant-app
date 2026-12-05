import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Mirchi Restaurant Manager",
    short_name: "Mirchi",
    description: "Mesas, delivery y cocina de Mirchi",
    start_url: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#fff7ed",
    theme_color: "#c2410c",
    icons: [{ src: "/favicon.ico", sizes: "any", type: "image/x-icon" }],
  };
}
