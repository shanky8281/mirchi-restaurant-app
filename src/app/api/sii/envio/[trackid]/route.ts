import { connection } from "next/server";
import { envioXml } from "@/lib/sii";
import { denyApi } from "@/lib/auth";

/** The EnvioBOLETA XML of an envío (same boletas as sent), to check why the SII rejected it. */
export async function GET(_: Request, { params }: { params: Promise<{ trackid: string }> }) {
  await connection();
  const denied = await denyApi();
  if (denied) return denied;
  const { trackid } = await params;
  try {
    const xml = await envioXml(Number(trackid));
    return new Response(Buffer.from(xml, "latin1"), { headers: { "Content-Type": "application/xml; charset=ISO-8859-1", "Content-Disposition": `attachment; filename="envio-${Number(trackid)}.xml"`, "Cache-Control": "no-store" } });
  } catch (e) {
    return new Response((e as Error).message, { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}
