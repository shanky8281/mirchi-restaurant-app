"use server";

import { redirect } from "next/navigation";
import { guardAction } from "@/lib/auth";
import { saveFloor, type FloorSave } from "@/lib/floor";

export async function saveFloorPlan(input: FloorSave): Promise<{ error: string }> {
  await guardAction("menu", "ajustes");
  try { await saveFloor(input); }
  catch (e) { console.error("[plano]", (e as Error).message); return { error: (e as { code?: string }).code ? "No se pudo guardar el plano. Intenta otra vez." : (e as Error).message }; }
  redirect("/mesas");
}
