// Staff sessions: a signed cookie that names the staff member. Works in the proxy (no database here);
// who the person is and what they may do is checked against the database in src/lib/auth.ts.
export const SESSION_COOKIE = "casaaji_session";
export const SESSION_DAYS = 30;
/** Signed in with the master key (SETUP_KEY, or APP_PASSWORD before the first Administrador exists). */
export const MASTER_ID = "~master";

/** Key that signs the cookies. Never APP_PASSWORD first: staff used to know it. */
export function sessionSecret() {
  return process.env.SESSION_SECRET || process.env.DEPLOY_SECRET || process.env.SETUP_KEY || process.env.APP_PASSWORD || "";
}

async function hmac(secret: string, data: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return Buffer.from(sig).toString("base64url");
}

export async function makeToken(staffId: string) {
  const exp = Date.now() + SESSION_DAYS * 24 * 3600 * 1000;
  const body = `${Buffer.from(staffId).toString("base64url")}.${exp}`;
  return `${body}.${await hmac(sessionSecret(), `staff:${body}`)}`;
}

/** Cookie from before staff accounts (shared APP_PASSWORD). Still valid until the first Administrador exists (checked in auth.ts). */
export async function legacyToken(token: string | undefined) {
  const password = process.env.APP_PASSWORD;
  if (!token || !password) return false;
  const parts = token.split(".");
  if (parts.length !== 2 || !(Number(parts[0]) > Date.now())) return false;
  return parts[1] === (await hmac(password, parts[0]));
}

/** The staff id in a valid, unexpired cookie, or null. */
export async function readToken(token: string | undefined): Promise<string | null> {
  const secret = sessionSecret();
  if (!token || !secret) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null; // old shared-password cookies: see legacyToken
  const [id, exp, sig] = parts;
  if (!(Number(exp) > Date.now())) return null;
  if (sig !== (await hmac(secret, `staff:${id}.${exp}`))) return null;
  return Buffer.from(id, "base64url").toString();
}
