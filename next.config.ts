import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // "standalone" makes a self-contained build (.next/standalone/server.js) that cPanel's Node.js App can run.
  output: "standalone",
  cacheComponents: true,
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
