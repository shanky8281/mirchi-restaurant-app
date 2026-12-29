import "server-only";
import { cache } from "react";
import { createHmac, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "./db";
import { q } from "./pos";
import { MASTER_ID, SESSION_COOKIE, SESSION_DAYS, legacyToken, makeToken, readToken, sessionSecret } from "./session";
import { ADMIN_ONLY, DEFAULT_ROLE_PERMISSIONS, PERMISSIONS, ROLES, canAny, homeFor, isRole, type Permission, type Role } from "./roles";

export type Staff = { id: string; name: string; role: Role; perms: Permission[]; master: boolean };

const ALL = PERMISSIONS.map((p) => p.key) as Permission[];
const ROLE_SETTING = "role_permissions_v1";
const MASTER: Staff = { id: MASTER_ID, name: "Administrador", role: "admin", perms: ALL, master: true };

/** What each role may do: the defaults, changed by the Administrador in Equipo. The Administrador always has everything. */
export async function rolePermissions(): Promise<Record<Role, Permission[]>> {
  const out = { ...DEFAULT_ROLE_PERMISSIONS };
  const [row] = await q<{ v: string }>("SELECT v FROM settings WHERE k=?", [ROLE_SETTING]);
  if (row) {
    try {
      const saved = JSON.parse(row.v) as Record<string, string[]> & { _v?: number };
      // Saved before "Entregar a la mesa" existed: Garzón and Cajero only delivered, they did not cook
      if ((saved._v ?? 1) < 2) for (const k of ["garzon", "cajero"])
        if (Array.isArray(saved[k])) saved[k] = [...saved[k].filter((p) => p !== "cocina"), ...(saved[k].includes("cocina") ? ["entregar"] : [])];
      // Saved before Inventario existed: the roles that start with it get it
      if ((saved._v ?? 1) < 3) for (const r of ROLES)
        if (Array.isArray(saved[r.key])) saved[r.key] = [...saved[r.key], ...DEFAULT_ROLE_PERMISSIONS[r.key].filter((p) => p === "inventario" || p === "recetas")];
      for (const r of ROLES) if (r.key !== "admin" && Array.isArray(saved[r.key]))
        out[r.key] = ALL.filter((p) => saved[r.key].includes(p) && !ADMIN_ONLY.includes(p));
    } catch { /* keep defaults */ }
  }
  out.admin = ALL;
  return out;
}

export async function saveRolePermissions(map: Record<string, string[]>) {
  const clean: Record<string, Permission[] | number> = { _v: 3 };
  for (const r of ROLES) if (r.key !== "admin") clean[r.key] = ALL.filter((p) => (map[r.key] ?? []).includes(p) && !ADMIN_ONLY.includes(p));
  await q("INSERT INTO settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v=VALUES(v)", [ROLE_SETTING, JSON.stringify(clean)]);
}

/** The person using this device, or null when nobody is signed in. Checked against the database on every request. */
export const currentStaff = cache(async (): Promise<Staff | null> => {
  if (!sessionSecret()) return MASTER; // no secrets configured (local development): open, as before
  const cookie = (await cookies()).get(SESSION_COOKIE)?.value;
  const id = await readToken(cookie);
  if (!id) {
    // Devices signed in with the old shared password keep working until the first Administrador is created
    if (await legacyToken(cookie)) return getDb() && (await hasActiveAdmin()) ? null : MASTER;
    return null;
  }
  if (id === MASTER_ID) return MASTER;
  if (!getDb()) return null;
  const [s] = await q<{ id: string; name: string; role: string; active: number }>("SELECT id, name, role, active FROM staff WHERE id=?", [id]);
  if (!s || !s.active || !isRole(s.role)) return null;
  return { id: s.id, name: s.name, role: s.role, perms: (await rolePermissions())[s.role], master: false };
});

/** For pages: sends people who may not see it to their own start page. */
export async function guardPage(...any: Permission[]): Promise<Staff> {
  const s = await currentStaff();
  if (!s) redirect("/login");
  if (any.length && !canAny(s.perms, any)) redirect(homeFor(s.perms));
  return s;
}

export class NoPermission extends Error {
  constructor() { super("No tienes permiso para hacer esto. Pídeselo a un administrador."); }
}

/** For server actions and API routes: throws when the person may not do it. */
export async function guardAction(...any: Permission[]): Promise<Staff> {
  const s = await currentStaff();
  if (!s) throw new Error("Tu sesión terminó. Vuelve a entrar con tu PIN.");
  if (any.length && !canAny(s.perms, any)) throw new NoPermission();
  return s;
}

/** For API routes: a Response to return when the person may not use it, or null when they may. */
export async function denyApi(...any: Permission[]): Promise<Response | null> {
  const s = await currentStaff();
  if (!s) return new Response("Inicia sesión", { status: 401 });
  if (any.length && !canAny(s.perms, any)) return new Response("Sin permiso", { status: 403 });
  return null;
}

// ───────────── PINs ─────────────

let pepper: Promise<string> | null = null;
/** Random key kept in the database that turns PINs into hashes (so changing .env never breaks the PINs). */
function pinPepper() {
  pepper ??= (async () => {
    const [row] = await q<{ v: string }>("SELECT v FROM settings WHERE k='staff_pin_pepper'");
    if (row?.v) return row.v;
    await q("INSERT IGNORE INTO settings (k, v) VALUES ('staff_pin_pepper', ?)", [randomBytes(32).toString("base64url")]);
    const [again] = await q<{ v: string }>("SELECT v FROM settings WHERE k='staff_pin_pepper'");
    return again.v;
  })().catch((e) => { pepper = null; throw e; });
  return pepper;
}

export async function pinHash(pin: string) {
  return createHmac("sha256", await pinPepper()).update(`pin:${pin}`).digest("base64url");
}

export const validPin = (pin: string) => /^\d{4,8}$/.test(pin);

export async function hasActiveAdmin() {
  const [r] = await q<{ n: number }>("SELECT COUNT(*) AS n FROM staff WHERE role='admin' AND active=1 AND pin_hash IS NOT NULL");
  return Number(r?.n ?? 0) > 0;
}

/** Hashes of the 4+ digit beginnings of a PIN (without the PIN itself), comma separated. */
export async function pinPrefixHashes(pin: string) {
  const out: string[] = [];
  for (let n = 4; n < pin.length; n++) out.push(await pinHash(pin.slice(0, n)));
  return out.join(",");
}

/** Would this PIN clash with another person's while typing (one starts the other)? */
export async function pinClashes(pin: string, exceptId: string) {
  const own = await pinHash(pin);
  const starts = pin.length > 4 ? (await pinPrefixHashes(pin)).split(",") : [];
  const rows = await q<{ pin_hash: string; pin_prefixes: string | null }>("SELECT pin_hash, pin_prefixes FROM staff WHERE id<>? AND pin_hash IS NOT NULL", [exceptId]);
  return rows.some((r) => r.pin_hash === own || starts.includes(r.pin_hash) || (r.pin_prefixes ?? "").split(",").includes(own));
}

/** Longest PIN in use, so the login knows when a typed PIN is complete (8 while some PIN's length is unknown). */
export async function longestPin() {
  const [r] = await q<{ unknown: number; longest: number | null }>(
    "SELECT SUM(pin_len IS NULL) AS unknown, MAX(pin_len) AS longest FROM staff WHERE active=1 AND pin_hash IS NOT NULL");
  return Number(r?.unknown ?? 0) > 0 || !r?.longest ? 8 : Number(r.longest);
}

// Half-typed PINs checked while typing: at most 80 per device address every 5 minutes (they are not wrong tries)
const partial = new Map<string, { n: number; since: number }>();
export function tooManyPartial(ip: string) {
  const t = partial.get(ip);
  if (!t || Date.now() - t.since > 5 * 60_000) { partial.set(ip, { n: 1, since: Date.now() }); return false; }
  if (partial.size > 5000) partial.clear();
  return ++t.n > 80;
}

// Wrong PINs: at most 8 tries per device address every 5 minutes
const tries = new Map<string, { n: number; since: number }>();
export function tooManyTries(ip: string) {
  const t = tries.get(ip);
  if (!t || Date.now() - t.since > 5 * 60_000) return false;
  return t.n >= 8;
}
export function countTry(ip: string, ok: boolean) {
  if (ok) { tries.delete(ip); return; }
  const t = tries.get(ip);
  if (!t || Date.now() - t.since > 5 * 60_000) tries.set(ip, { n: 1, since: Date.now() });
  else t.n++;
  if (tries.size > 5000) tries.clear();
}

/** Who a PIN (or the master key) belongs to. */
export async function staffForSecret(secret: string): Promise<string | null> {
  if (!secret) return null;
  if (getDb() && validPin(secret)) {
    const [s] = await q<{ id: string }>("SELECT id FROM staff WHERE pin_hash=? AND active=1 LIMIT 1", [await pinHash(secret)]);
    if (s) {
      // Remember the length (older PINs were saved without it), so the next logins can tell a finished PIN
      await q("UPDATE staff SET last_login_at=NOW(), pin_len=COALESCE(pin_len, ?), pin_prefixes=COALESCE(pin_prefixes, ?) WHERE id=?",
        [secret.length, await pinPrefixHashes(secret), s.id]);
      return s.id;
    }
  }
  // Master key: SETUP_KEY always; the old shared APP_PASSWORD only until the first Administrador has a PIN
  if (process.env.SETUP_KEY && secret === process.env.SETUP_KEY) return MASTER_ID;
  if (process.env.APP_PASSWORD && secret === process.env.APP_PASSWORD && (!getDb() || !(await hasActiveAdmin()))) return MASTER_ID;
  return null;
}

export async function startSession(staffId: string) {
  (await cookies()).set(SESSION_COOKIE, await makeToken(staffId), {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: SESSION_DAYS * 24 * 3600, path: "/",
  });
}

export async function endSession() {
  (await cookies()).delete(SESSION_COOKIE);
}
