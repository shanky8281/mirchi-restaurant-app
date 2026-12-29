import { randomUUID } from "node:crypto";
import { connection } from "next/server";
import { db } from "@/lib/pos";
import { ensureColumnsOnce } from "@/lib/migrate";
import { getSoundSettings } from "@/lib/sound-settings";
import { denyApi } from "@/lib/auth";

/** Staff upload their own notification sound (MP3, WAV, OGG, M4A; max 1.5 MB). */
export async function POST(request: Request) {
  await connection();
  const denied = await denyApi("ajustes");
  if (denied) return denied;
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return Response.json({ error: "Falta el archivo." }, { status: 400 });
  if (!file.type.startsWith("audio/")) return Response.json({ error: "Usa un archivo de audio (MP3, WAV, OGG o M4A)." }, { status: 400 });
  if (file.size > 1.5 * 1024 * 1024) return Response.json({ error: "El sonido pesa más de 1,5 MB. Usa uno más corto." }, { status: 400 });
  await ensureColumnsOnce(db());
  const id = randomUUID();
  await db().query("INSERT INTO site_images (id, mime, data) VALUES (?,?,?)", [id, file.type.slice(0, 50), Buffer.from(await file.arrayBuffer())]);
  const name = String(form?.get("name") ?? "").trim().slice(0, 40) || file.name.replace(/\.[a-z0-9]+$/i, "").slice(0, 40) || "Mi sonido";
  const { custom } = await getSoundSettings();
  custom.push({ id, name });
  await db().query("INSERT INTO settings (k, v) VALUES ('sound_custom', ?) ON DUPLICATE KEY UPDATE v=VALUES(v)", [JSON.stringify(custom)]);
  return Response.json({ id, name });
}
