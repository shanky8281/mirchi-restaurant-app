import "server-only";
import { headers } from "next/headers";
import { q } from "@/lib/pos";

/** Public address the customer is using (the hosting's proxy hides it from request.url). */
export async function publicOrigin() {
  const h = await headers();
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "localhost").split(",")[0].trim();
  return `${/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? "http" : "https"}://${host}`;
}

/** Web order behind a customer's order token. */
export async function orderByToken(token: string | null) {
  if (!token || !/^[A-Za-z0-9_-]{10,40}$/.test(token)) return null;
  const [t] = await q<{ id: string; pay_status: string | null; pay_provider: string | null; pay_token: string | null; pay_url: string | null; status: string }>(
    "SELECT id, pay_status, pay_provider, pay_token, pay_url, status FROM tabs WHERE channel='web' AND channel_order_id=?", [token]);
  return t ?? null;
}

export const noStore = { "Cache-Control": "private, no-cache, no-store, max-age=0, must-revalidate", "X-LiteSpeed-Cache-Control": "no-cache" };
