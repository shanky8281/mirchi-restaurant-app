import "server-only";
import { createHmac, createPublicKey, randomBytes, randomUUID, timingSafeEqual, verify, type JsonWebKey } from "node:crypto";
import { cookies, headers } from "next/headers";
import { db, q, getSetting } from "./pos";
import { BRAND } from "./brand";

/** Google sign-in for web store customers ("Continuar con Google" on /pedir). */

export const GOOGLE_CLIENT_SETTING = "google_client_id";
/** Long-lived cookie: a customer who signed in once stays signed in on this browser. */
const COOKIE = `${BRAND.key}_cliente`;
const COOKIE_DAYS = 365;

export type Customer = {
  id: string; name: string; email: string | null; picture: string | null; phone: string;
  address: { street: string; extra: string; locality: string } | null;
};

export async function getGoogleClientId(): Promise<string | null> {
  const v = (await getSetting(GOOGLE_CLIENT_SETTING))?.trim();
  return v && /^[\w.-]+\.apps\.googleusercontent\.com$/.test(v) ? v : null;
}

// ---- Google ID token check (RS256, Google's published keys) ----

type Jwk = JsonWebKey & { kid: string };
let keys: { list: Jwk[]; until: number } | null = null;

async function googleKeys(force = false): Promise<Jwk[]> {
  if (!force && keys && keys.until > Date.now()) return keys.list;
  const res = await fetch("https://www.googleapis.com/oauth2/v3/certs", { cache: "no-store" });
  if (!res.ok) throw new Error("No pudimos contactar a Google. Intenta de nuevo.");
  const maxAge = Number(/max-age=(\d+)/.exec(res.headers.get("cache-control") ?? "")?.[1] ?? 3600);
  keys = { list: ((await res.json()) as { keys: Jwk[] }).keys, until: Date.now() + Math.min(maxAge, 86400) * 1000 };
  return keys.list;
}

export type GoogleProfile = { sub: string; email: string | null; emailVerified: boolean; name: string; picture: string | null };

export async function verifyGoogleToken(token: string, clientId: string): Promise<GoogleProfile> {
  const bad = () => new Error("No pudimos confirmar tu cuenta de Google. Intenta de nuevo.");
  const parts = String(token ?? "").split(".");
  if (parts.length !== 3) throw bad();
  const [h, p, s] = parts;
  let header: { alg?: string; kid?: string }, claims: Record<string, unknown>;
  try {
    header = JSON.parse(Buffer.from(h, "base64url").toString());
    claims = JSON.parse(Buffer.from(p, "base64url").toString());
  } catch { throw bad(); }
  if (header.alg !== "RS256" || !header.kid) throw bad();
  let jwk = (await googleKeys()).find((k) => k.kid === header.kid);
  if (!jwk) jwk = (await googleKeys(true)).find((k) => k.kid === header.kid); // Google rotated its keys
  if (!jwk) throw bad();
  const ok = verify("RSA-SHA256", Buffer.from(`${h}.${p}`), createPublicKey({ key: jwk, format: "jwk" }), Buffer.from(s, "base64url"));
  const now = Date.now() / 1000;
  if (!ok
    || !["accounts.google.com", "https://accounts.google.com"].includes(String(claims.iss))
    || claims.aud !== clientId
    || typeof claims.exp !== "number" || claims.exp < now - 60
    || typeof claims.sub !== "string") throw bad();
  const email = typeof claims.email === "string" ? claims.email.trim().toLowerCase() : null;
  return {
    sub: claims.sub,
    email,
    emailVerified: claims.email_verified === true || claims.email_verified === "true",
    name: String(claims.name ?? claims.given_name ?? email?.split("@")[0] ?? "").slice(0, 255),
    picture: typeof claims.picture === "string" && claims.picture.startsWith("https://") ? claims.picture.slice(0, 500) : null,
  };
}

// ---- Customer rows ----

/** Finds the customer by Google id, else by email (links customers imported from Justo), else creates one. */
export async function upsertGoogleCustomer(g: GoogleProfile): Promise<string> {
  let row = (await q<{ id: string }>("SELECT id FROM customers WHERE google_sub=?", [g.sub]))[0];
  // Only a Google-verified email may claim an existing customer row
  if (!row && g.email && g.emailVerified) row = (await q<{ id: string }>("SELECT id FROM customers WHERE email=? AND google_sub IS NULL", [g.email]))[0];
  if (row) {
    await db().query(
      "UPDATE customers SET google_sub=?, name=COALESCE(NULLIF(name,''), ?), picture_url=?, last_login_at=NOW(), updated_at=NOW() WHERE id=?",
      [g.sub, g.name || null, g.picture, row.id]);
    if (g.email && g.emailVerified) {
      // Fill in a missing email, unless another customer already has it
      await db().query("UPDATE customers SET email=? WHERE id=? AND email IS NULL AND NOT EXISTS (SELECT 1 FROM (SELECT id FROM customers WHERE email=?) x)",
        [g.email, row.id, g.email]);
    }
    return row.id;
  }
  const id = randomUUID();
  // The email may already belong to another Google account's row: then keep this one without it.
  const email = g.email && g.emailVerified && !(await q("SELECT 1 FROM customers WHERE email=?", [g.email])).length ? g.email : null;
  await db().query(
    "INSERT INTO customers (id, name, email, google_sub, picture_url, source, last_login_at, updated_at) VALUES (?,?,?,?,?,'google',NOW(),NOW())",
    [id, g.name || null, email, g.sub, g.picture]);
  return id;
}

export async function getCustomer(id: string): Promise<Customer | null> {
  const c = (await q<{ id: string; name: string | null; email: string | null; picture_url: string | null; phone: string | null }>(
    "SELECT id, name, email, picture_url, phone FROM customers WHERE id=?", [id]))[0];
  if (!c) return null;
  const a = (await q<{ street: string | null; extra: string | null; locality: string | null }>(
    "SELECT street, extra, locality FROM customer_addresses WHERE customer_id=? ORDER BY last_used_at IS NULL, last_used_at DESC, created_at DESC LIMIT 1", [id]))[0];
  return {
    id: c.id, name: c.name ?? "", email: c.email, picture: c.picture_url, phone: c.phone ?? "",
    address: a ? { street: a.street ?? "", extra: a.extra ?? "", locality: a.locality ?? "" } : null,
  };
}

/** After a web order: remember the phone and address for next time, and count the order. */
export async function rememberOrder(customerId: string, o: { name: string; phone: string; total: number; street?: string; extra?: string; locality?: string }) {
  await db().query(
    `UPDATE customers SET name=COALESCE(NULLIF(?, ''), name), phone=COALESCE(NULLIF(?, ''), phone),
       orders_count=orders_count+1, total_spent=total_spent+?, first_order_at=COALESCE(first_order_at, NOW()), last_order_at=NOW(), updated_at=NOW()
     WHERE id=?`,
    [o.name.trim().slice(0, 255), o.phone.trim().slice(0, 40), Math.max(0, Math.round(o.total)), customerId]);
  const street = o.street?.trim().slice(0, 255);
  if (!street) return;
  const extra = o.extra?.trim().slice(0, 255) || null, locality = o.locality?.trim().slice(0, 100) || null;
  const same = (await q<{ id: string }>(
    "SELECT id FROM customer_addresses WHERE customer_id=? AND LOWER(street)=LOWER(?) AND COALESCE(LOWER(locality),'')=COALESCE(LOWER(?),'') LIMIT 1",
    [customerId, street, locality]))[0];
  if (same) await db().query("UPDATE customer_addresses SET extra=?, last_used_at=NOW() WHERE id=?", [extra, same.id]);
  else await db().query("INSERT INTO customer_addresses (id, customer_id, street, extra, locality, last_used_at) VALUES (?,?,?,?,?,NOW())",
    [randomUUID(), customerId, street, extra, locality]);
}

/** Signed in with Google: the web order belongs to the customer, and their phone and address are kept for next time. */
export async function linkOrderToCustomer(order: { id: string; total: number },
  input: { service: string; name: string; phone: string; address?: string; addressNote?: string; comuna?: string }) {
  try {
    const customerId = await currentCustomerId();
    if (!customerId) return;
    await db().query("UPDATE tabs SET customer_id=? WHERE id=?", [customerId, order.id]);
    await rememberOrder(customerId, {
      name: input.name, phone: input.phone, total: order.total,
      ...(input.service === "delivery" ? { street: input.address, extra: input.addressNote, locality: input.comuna } : {}),
    });
  } catch (e) {
    console.error("linkOrderToCustomer", e); // the order itself is already saved
  }
}

// ---- Session cookie ----

/** Signs the cookies of the online store (customer and club member). */
export async function customerSecret(): Promise<string> {
  const k = "customer_session_secret";
  const v = await getSetting(k);
  if (v) return v;
  await db().query("INSERT IGNORE INTO settings (k, v) VALUES (?, ?)", [k, randomBytes(32).toString("base64url")]);
  return (await getSetting(k))!;
}

const sign = (key: string, data: string) => createHmac("sha256", key).update(data).digest("base64url");

export async function setCustomerCookie(customerId: string) {
  const exp = Date.now() + COOKIE_DAYS * 86400_000;
  const data = `${customerId}.${exp}`;
  (await cookies()).set(COOKIE, `${data}.${sign(await customerSecret(), data)}`, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: COOKIE_DAYS * 86400,
  });
}

export async function clearCustomerCookie() {
  (await cookies()).delete(COOKIE);
}

/** The signed-in customer's id from the cookie, or null. */
export async function currentCustomerId(): Promise<string | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  const [id, exp, sig] = raw.split(".");
  if (!id || !exp || !sig || Number(exp) < Date.now()) return null;
  const want = Buffer.from(sign(await customerSecret(), `${id}.${exp}`)), got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got) ? id : null;
}

/** Google login is for customers on the public website only (casaji.cl/pedir), not on the staff app's copy of the store. */
export async function storeGoogleClientId(): Promise<string | null> {
  const h = await headers();
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "").split(",")[0].trim().replace(/:\d+$/, "").toLowerCase();
  return host === new URL(BRAND.staffOrigin).host ? null : getGoogleClientId().catch(() => null);
}

export async function currentCustomer(): Promise<Customer | null> {
  try {
    const id = await currentCustomerId();
    return id ? await getCustomer(id) : null;
  } catch {
    return null; // never block the store because of the login
  }
}
