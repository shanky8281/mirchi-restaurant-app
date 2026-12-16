#!/usr/bin/env bash
# Packs a finished `next build` into the folder layout the cPanel Node.js apps use
# (server.js, package.json, .next/, public/, db/; no node_modules, cPanel installs those).
# Usage: scripts/pack-build.sh <out-dir>   → <out-dir>/app/ and <out-dir>/app.tar.gz
set -euo pipefail
out="${1:?out dir}"
rm -rf "$out" && mkdir -p "$out/app"
cp -a .next/standalone/. "$out/app/"
rm -rf "$out/app/node_modules" "$out/app/.env"* "$out/app/scripts" "$out/app/src"
cp -a public "$out/app/"
cp -a .next/static "$out/app/.next/"
node -e '
  const fs = require("fs");
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
  // runtimeDependencies: what the app loads from node_modules (the rest is bundled into .next). /api/deploy
  // checks these are installed before switching builds.
  const runtime = Object.keys(pkg.dependencies).filter((k) => fs.existsSync(".next/standalone/node_modules/" + k));
  const out = { name: pkg.name, version: pkg.version, private: true, scripts: { start: "node server.js" }, dependencies: pkg.dependencies, runtimeDependencies: runtime, engines: { node: ">=20.9" } };
  fs.writeFileSync(process.argv[1], JSON.stringify(out, null, 2) + "\n");
' "$out/app/package.json"
tar --format=ustar --owner=0 --group=0 -czf "$out/app.tar.gz" -C "$out/app" .
echo "Packed $(cat "$out/app/.next/BUILD_ID") → $out/app.tar.gz ($(du -h "$out/app.tar.gz" | cut -f1))"
