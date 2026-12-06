// Tiny shared-password session for staff devices. Set APP_PASSWORD in the hosting environment.
export const SESSION_COOKIE = "casaaji_session";

async function hmac(secret: string, data: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return Buffer.from(sig).toString("base64url");
}

export async function makeToken(password: string) {
  const exp = Date.now() + 30 * 24 * 3600 * 1000; // 30 days
  return `${exp}.${await hmac(password, String(exp))}`;
}

export async function validToken(password: string, token: string | undefined) {
  if (!token) return false;
  const [exp, sig] = token.split(".");
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return sig === (await hmac(password, exp));
}
