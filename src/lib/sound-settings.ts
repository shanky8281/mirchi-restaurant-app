import "server-only";
import { q } from "./pos";
import { SOUND_EVENTS } from "./sounds";

export type CustomSound = { id: string; name: string };
/** Which sound each event plays (shared by all devices) and the uploaded sounds. */
export async function getSoundSettings() {
  const rows = await q<{ k: string; v: string }>("SELECT k, v FROM settings WHERE k IN ('sound_map','sound_custom')");
  const v = Object.fromEntries(rows.map((r) => [r.k, r.v]));
  let map: Record<string, string> = {}, custom: CustomSound[] = [];
  try { map = JSON.parse(v.sound_map ?? "{}"); } catch { /* ignore */ }
  try { custom = JSON.parse(v.sound_custom ?? "[]"); } catch { /* ignore */ }
  return { map: Object.fromEntries(SOUND_EVENTS.map((e) => [e.key, map[e.key] ?? e.def])), custom: Array.isArray(custom) ? custom : [] };
}
