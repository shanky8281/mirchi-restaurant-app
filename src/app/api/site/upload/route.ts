import { randomUUID } from "node:crypto";
import { connection } from "next/server";
import { db } from "@/lib/pos";
import { ensureColumnsOnce } from "@/lib/migrate";
import { denyApi } from "@/lib/auth";

const TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

/** Staff upload a photo for the website (this path needs the staff login, like every page). Returns its address. */
export async function POST(request: Request) {
  await connection();
  const denied = await denyApi("ajustes");
  if (denied) return denied;
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return Response.json({ error: "Falta la foto." }, { status: 400 });
  if (!TYPES.includes(file.type)) return Response.json({ error: "Usa una foto JPG, PNG o WEBP." }, { status: 400 });
  if (file.size > 4 * 1024 * 1024) return Response.json({ error: "La foto pesa más de 4 MB. Usa una más liviana." }, { status: 400 });
  await ensureColumnsOnce(db());
  const id = randomUUID();
  await db().query("INSERT INTO site_images (id, mime, data) VALUES (?,?,?)", [id, file.type, Buffer.from(await file.arrayBuffer())]);
  return Response.json({ url: `/img/${id}` });
}
