import { connection } from "next/server";
import { q } from "@/lib/pos";

/** Photos uploaded for the website (promotions, banner). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const clean = id.replace(/\.[a-z]+$/i, "");
  if (!/^[0-9a-f-]{36}$/.test(clean)) return new Response("Not found", { status: 404 });
  const [img] = await q<{ mime: string; data: Buffer }>("SELECT mime, data FROM site_images WHERE id=?", [clean]);
  if (!img) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(img.data), {
    headers: { "Content-Type": img.mime, "Cache-Control": "public, max-age=31536000, immutable" },
  });
}
