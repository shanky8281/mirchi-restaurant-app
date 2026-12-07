import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // "standalone" makes a self-contained build (.next/standalone/server.js) that cPanel's Node.js App can run.
  output: "standalone",
  // The public pages are also shown on the main website (casaji.cl/carta, casaji.cl/pedir) through the hosting's proxy.
  // Their scripts and styles must then load from the app's own domain, set at build time (ASSET_PREFIX=https://app.casaji.cl).
  assetPrefix: process.env.ASSET_PREFIX || undefined,
  async headers() {
    return [{ source: "/_next/static/:path*", headers: [{ key: "Access-Control-Allow-Origin", value: "*" }] }];
  },
  // Ship the SQL schema and Justo export links with the server so the /setup page can use them.
  outputFileTracingIncludes: { "/setup": ["./db/**", "./data/**"] },
  cacheComponents: true,
  // Orders placed on casaji.cl/pedir reach this app through the hosting's proxy: trust that origin for server actions.
  experimental: { serverActions: { allowedOrigins: ["casaji.cl", "www.casaji.cl", "app.casaji.cl"] } },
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
