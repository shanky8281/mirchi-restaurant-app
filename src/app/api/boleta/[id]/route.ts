import { connection } from "next/server";
import { boletaXml } from "@/lib/sii";
import { denyApi } from "@/lib/auth";

/** The signed boleta XML (download), e.g. for the accountant. The printable boleta is /imprimir/<id>. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  const denied = await denyApi();
  if (denied) return denied;
  const { id } = await params;
  try {
    const { xml, folio } = await boletaXml(id);
    return new Response(Buffer.from(xml, "latin1"), { headers: { "Content-Type": "application/xml; charset=ISO-8859-1", "Content-Disposition": `attachment; filename="boleta-${folio}.xml"`, "Cache-Control": "no-store" } });
  } catch (e) {
    return new Response((e as Error).message, { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}
