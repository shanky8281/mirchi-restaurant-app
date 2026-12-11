import { connection } from "next/server";
import { q } from "@/lib/pos";

/** Whether the cuenta's boleta is ready yet (the print window waits for it). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const [t] = await q<{ boleta_folio: number | null; boleta_error: string | null; boleta_at: Date | null }>("SELECT boleta_folio, boleta_error, boleta_at FROM tabs WHERE id=?", [id]);
  return Response.json({ folio: t?.boleta_folio ?? null, error: t?.boleta_error ?? null }, { headers: { "Cache-Control": "no-store" } });
}
