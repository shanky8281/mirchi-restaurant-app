import { NextResponse, connection, type NextRequest } from "next/server";
import { exchangeMerchantCode, listMerchantStores } from "@/lib/uber";
import { publicOrigin } from "@/lib/origin";
import { denyApi } from "@/lib/auth";

/** Uber sends the owner back here with a one-time code after they sign in. */
export async function GET(request: NextRequest) {
  await connection();
  const denied = await denyApi("ajustes");
  if (denied) return denied;
  const origin = publicOrigin(request);
  const back = (q: string) => {
    const res = NextResponse.redirect(`${origin}/delivery/uber?${q}`);
    res.cookies.delete("uber_oauth_state");
    return res;
  };
  const p = request.nextUrl.searchParams;
  if (p.get("error")) return back(`error=${encodeURIComponent(`Uber: ${p.get("error_description") ?? p.get("error")}`)}`);
  const code = p.get("code");
  if (!code || !p.get("state") || p.get("state") !== request.cookies.get("uber_oauth_state")?.value) {
    return back(`error=${encodeURIComponent("El enlace de Uber no es válido o expiró. Vuelve a intentarlo.")}`);
  }
  try {
    await exchangeMerchantCode(code, `${origin}/api/uber/callback`);
    const stores = await listMerchantStores();
    return back(`linked=${stores.length}`);
  } catch (e) {
    return back(`error=${encodeURIComponent((e as Error).message)}`);
  }
}
