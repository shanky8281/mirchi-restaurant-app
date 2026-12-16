import type { NextConfig } from "next";
import { pickBrand } from "./src/lib/brands";

const brand = pickBrand(process.env.BRAND);
const staffHost = new URL(brand.staffOrigin).host;

const nextConfig: NextConfig = {
  // "standalone" makes a self-contained build (.next/standalone/server.js) that cPanel's Node.js App can run.
  output: "standalone",
  // Which restaurant this build is for (see src/lib/brands.ts)
  env: { BRAND: brand.key },
  // The public pages are also shown on the main website (e.g. casaji.cl/carta) through the hosting's proxy.
  // Their scripts and styles must then load from the app's own domain, set at build time (ASSET_PREFIX=<staff origin>).
  assetPrefix: process.env.ASSET_PREFIX || undefined,
  async headers() {
    return [{ source: "/_next/static/:path*", headers: [{ key: "Access-Control-Allow-Origin", value: "*" }] }];
  },
  // Ship the SQL schema and Justo export links with the server so the /setup page can use them.
  outputFileTracingIncludes: { "/setup": ["./db/**", "./data/**"] },
  cacheComponents: true,
  // Orders placed on the main website reach this app through the hosting's proxy: trust that origin for server actions.
  experimental: { serverActions: { allowedOrigins: [brand.domain, `www.${brand.domain}`, staffHost], bodySizeLimit: "150mb" } },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
