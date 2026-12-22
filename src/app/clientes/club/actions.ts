"use server";

import { refresh } from "next/cache";
import { guardAction } from "@/lib/auth";
import { BRAND } from "@/lib/brand";
import { club, ClubError } from "@/lib/club";
import type { ClubConfig } from "@/lib/club-rules";

export type Res = { ok: true; message: string } | { ok: false; error: string };
async function run(fn: () => Promise<string>): Promise<Res> {
  try { const message = await fn(); refresh(); return { ok: true, message }; }
  catch (e) {
    if (!(e instanceof ClubError)) console.error("club admin", (e as Error).message);
    return { ok: false, error: e instanceof ClubError ? e.message : "El club no responde ahora. Intenta de nuevo en unos minutos." };
  }
}

export async function saveClubRules(config: ClubConfig) {
  await guardAction("ajustes");
  return run(async () => { await club({ do: "saveConfig", config }); return "Reglas guardadas para los dos restaurantes."; });
}

export async function adjustMember(id: string, points: number, note: string) {
  await guardAction("descuentos");
  return run(async () => { await club({ do: "adjust", id, points, note, brand: BRAND.key }); return "Listo, ajuste guardado."; });
}

export async function newMemberPin(id: string) {
  await guardAction("clientes");
  return run(async () => `PIN nuevo: ${(await club<{ pin: string }>({ do: "newPin", id })).pin}. Díselo al socio, no se vuelve a mostrar.`);
}
