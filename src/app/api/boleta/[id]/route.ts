import { connection } from "next/server";
import { boletaPdf } from "@/lib/sii";

/** The official boleta (80 mm PDF with the SII stamp), shown in the browser to print. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  try {
    const { pdf, folio } = await boletaPdf(id);
    return new Response(pdf, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="boleta-${folio}.pdf"`, "Cache-Control": "no-store" } });
  } catch (e) {
    return new Response(`No se pudo obtener la boleta: ${(e as Error).message}`, { status: 502, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}
