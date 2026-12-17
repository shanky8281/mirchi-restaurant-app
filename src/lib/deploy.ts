import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { promises as fs } from "node:fs";
import { join, normalize, sep } from "node:path";

/**
 * Self-update for the cPanel Node.js apps (see .github/workflows/deploy.yml).
 * GitHub Actions builds the app, packs it as a .tar.gz (ustar) and POSTs it to /api/deploy, signed with DEPLOY_SECRET.
 * The app unpacks it next to itself, swaps the new files in (keeping the previous build as .next-old) and restarts.
 */

/** Signature = hex HMAC-SHA256(secret, "<time>.<sha256 hex of body>"). Valid for 10 minutes. */
export function verifyDeploySignature(secret: string, time: string | null, signature: string | null, body: Buffer) {
  if (!time || !signature || !/^\d{10,16}$/.test(time) || !/^[0-9a-f]{64}$/i.test(signature)) return false;
  if (Math.abs(Date.now() - Number(time)) > 10 * 60_000) return false;
  const bodyHash = createHash("sha256").update(body).digest("hex");
  const expected = createHmac("sha256", secret).update(`${time}.${bodyHash}`).digest();
  const got = Buffer.from(signature, "hex");
  return got.length === expected.length && timingSafeEqual(got, expected);
}

type Entry = { path: string; dir: boolean; data: Buffer; mode: number };

/** Minimal ustar reader (the workflow creates the archive with `tar --format=ustar`). */
export function readTarGz(gz: Buffer): Entry[] {
  const buf = gunzipSync(gz);
  const entries: Entry[] = [];
  const str = (o: number, n: number) => buf.subarray(o, o + n).toString("utf8").split("\0")[0];
  const oct = (o: number, n: number) => parseInt(str(o, n).trim() || "0", 8);
  let off = 0;
  while (off + 512 <= buf.length) {
    if (buf.subarray(off, off + 512).every((b) => b === 0)) break;
    const name = str(off, 100);
    const prefix = str(off + 345, 155);
    const size = oct(off + 124, 12);
    const mode = oct(off + 100, 8);
    const type = String.fromCharCode(buf[off + 156] || 48);
    const full = (prefix ? `${prefix}/${name}` : name).replace(/^\.\//, "").replace(/\/$/, "");
    const dataStart = off + 512;
    off = dataStart + Math.ceil(size / 512) * 512;
    if (!full || full === ".") continue;
    if (type !== "0" && type !== "5") throw new Error(`Tipo de archivo no soportado en el paquete: ${full}`);
    const clean = normalize(full);
    if (clean.startsWith("..") || clean.startsWith(sep) || clean.includes(`${sep}..${sep}`)) throw new Error(`Ruta no válida: ${full}`);
    entries.push({ path: clean, dir: type === "5", data: buf.subarray(dataStart, dataStart + size), mode });
  }
  return entries;
}

const exists = (p: string) => fs.stat(p).then(() => true, () => false);

/** Libraries the new build loads from node_modules that this app folder doesn't have yet. */
async function missingLibraries(root: string, pkgJson: string) {
  let names: string[] = [];
  try { names = (JSON.parse(pkgJson).runtimeDependencies ?? []) as string[]; } catch {}
  const missing: string[] = [];
  for (const n of names) if (!(await exists(join(root, "node_modules", n, "package.json")))) missing.push(n);
  return missing;
}

async function copyInto(from: string, to: string) {
  await fs.mkdir(to, { recursive: true });
  for (const e of await fs.readdir(from, { withFileTypes: true })) {
    const a = join(from, e.name), b = join(to, e.name);
    if (e.isDirectory()) await copyInto(a, b);
    else await fs.copyFile(a, b);
  }
}

export type DeployResult = { ok: true; build: string; restart: true } | { ok: false; error: string; needsNpmInstall?: boolean };

/**
 * Installs the unpacked build into the app folder (the folder of server.js, which is process.cwd()).
 * Replaced: .next (old one kept as .next-old), server.js, package.json, db/. public/ is merged (files are added or
 * overwritten, never deleted). node_modules, .env and anything else in the folder is left alone.
 */
export async function installBuild(entries: Entry[], meta: Record<string, string>): Promise<DeployResult> {
  const root = process.cwd();
  if (!(await exists(join(root, "server.js")))) return { ok: false, error: `No encuentro server.js en ${root}` };
  const files = new Set(entries.filter((e) => !e.dir).map((e) => e.path));
  if (!files.has("server.js") || !files.has(join(".next", "BUILD_ID")) || !files.has("package.json")) {
    return { ok: false, error: "El paquete no trae server.js, .next/BUILD_ID o package.json" };
  }
  const newPkg = entries.find((e) => e.path === "package.json")!.data.toString("utf8");
  const missing = await missingLibraries(root, newPkg);
  if (missing.length) {
    // New libraries must be installed by cPanel (node_modules lives in cPanel's own folder). Save the new
    // package.json so "Run NPM Install" picks them up, and ask for the deploy to be run again afterwards.
    await fs.writeFile(join(root, "package.json"), newPkg);
    return { ok: false, needsNpmInstall: true, error: `Faltan librerías (${missing.join(", ")}): en cPanel → Setup Node.js App haz clic en Run NPM Install y vuelve a desplegar.` };
  }

  const tmp = join(root, `.deploy-new-${Date.now()}`);
  try {
    for (const e of entries) {
      const p = join(tmp, e.path);
      if (e.dir) { await fs.mkdir(p, { recursive: true }); continue; }
      await fs.mkdir(join(p, ".."), { recursive: true });
      await fs.writeFile(p, e.data, { mode: e.mode & 0o777 || 0o644 });
    }
    // Swap .next and db/ (rename is instant), keep the previous build for a manual rollback.
    await fs.rm(join(root, ".next-old"), { recursive: true, force: true });
    if (await exists(join(root, ".next"))) await fs.rename(join(root, ".next"), join(root, ".next-old"));
    await fs.rename(join(tmp, ".next"), join(root, ".next"));
    if (await exists(join(tmp, "db"))) {
      await fs.rm(join(root, "db"), { recursive: true, force: true });
      await fs.rename(join(tmp, "db"), join(root, "db"));
    }
    if (await exists(join(tmp, "public"))) await copyInto(join(tmp, "public"), join(root, "public"));
    await fs.copyFile(join(tmp, "package.json"), join(root, "package.json"));
    await fs.copyFile(join(tmp, "server.js"), join(root, "server.js"));
    await fs.writeFile(join(root, ".deploy.json"), JSON.stringify({ ...meta, at: new Date().toISOString() }, null, 2));
  } finally {
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
  const build = (await fs.readFile(join(root, ".next", "BUILD_ID"), "utf8")).trim();
  return { ok: true, build, restart: true };
}

/**
 * cPanel (Passenger / LiteSpeed) restarts the app on the next request after tmp/restart.txt changes.
 * We used to also end the process right away, but on the Casa Aji hosting that left the app stopped (503 until
 * "Stop App / Start App" in cPanel). Now the process only ends by itself if the hosting has not replaced it
 * after 2 minutes (some hostings ignore restart.txt).
 */
export async function scheduleRestart() {
  const dir = join(process.cwd(), "tmp");
  await fs.mkdir(dir, { recursive: true }).catch(() => {});
  const now = new Date();
  await fs.writeFile(join(dir, "restart.txt"), now.toISOString()).catch(() => {});
  await fs.utimes(join(dir, "restart.txt"), now, now).catch(() => {});
  if (process.env.DEPLOY_EXIT_FALLBACK !== "0") setTimeout(() => process.exit(0), 120_000).unref?.();
}

/** The build this process started with (not what is on disk now), so the workflow can tell whether the restart happened. */
let startedWith: Promise<string | null> | null = null;
export function runningBuild() {
  startedWith ??= fs.readFile(join(process.cwd(), ".next", "BUILD_ID"), "utf8").then((s) => s.trim(), () => null);
  return startedWith;
}

export async function currentBuild() {
  const root = process.cwd();
  const build = await runningBuild();
  const onDisk = await fs.readFile(join(root, ".next", "BUILD_ID"), "utf8").then((s) => s.trim(), () => null);
  const info = await fs.readFile(join(root, ".deploy.json"), "utf8").then((s) => JSON.parse(s) as Record<string, string>, () => null);
  return { build, installed: onDisk, commit: info?.commit ?? null, deployedAt: info?.at ?? null };
}
