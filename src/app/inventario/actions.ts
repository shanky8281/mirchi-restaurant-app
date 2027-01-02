"use server";

import { refresh } from "next/cache";
import { guardAction } from "@/lib/auth";
import { BRAND } from "@/lib/brand";
import { stock, StockError, type IngredientInput } from "@/lib/inventory";
import type { RecipeKind, StockMove } from "@/lib/inventory-rules";
import { syncSister } from "@/lib/sister";

export type Res = { ok: true; message: string } | { ok: false; error: string };
const problem = (e: unknown) => {
  if (!(e instanceof StockError)) console.error("inventario", (e as Error).message);
  return { ok: false as const, error: e instanceof StockError ? e.message : "El inventario no responde ahora. Intenta de nuevo en unos minutos." };
};
async function run(fn: () => Promise<string>): Promise<Res> {
  try { const message = await fn(); refresh(); return { ok: true, message }; } catch (e) { return problem(e); }
}

export async function saveCountAction(items: { id: string; qty: number }[]) {
  const me = await guardAction("inventario");
  return run(async () => {
    await syncSister(); // what was just sold is deducted before comparing
    await stock({ do: "count", who: { brand: BRAND.key, by: me.name }, items }, 15_000);
    return "Conteo guardado.";
  });
}

export async function addMoveAction(id: string, kind: "in" | "waste", qty: number, note: string) {
  const me = await guardAction("inventario");
  return run(async () => { await stock({ do: "move", who: { brand: BRAND.key, by: me.name }, id, kind, qty, note }); return kind === "in" ? "Compra anotada." : "Merma anotada."; });
}

export async function undoMoveAction(id: string) {
  await guardAction("inventario");
  return run(async () => { await stock({ do: "undoMove", id }); return "Borrado."; });
}

export async function movesAction(id: string): Promise<{ ok: true; moves: StockMove[] } | { ok: false; error: string }> {
  await guardAction("inventario", "recetas");
  try { return { ok: true, moves: await stock<StockMove[]>({ do: "moves", id }) }; } catch (e) { return problem(e); }
}

export async function startFromCountAction(id: string) {
  await guardAction("recetas");
  return run(async () => { await stock({ do: "base", id }); return "Listo: el proyectado parte del último conteo."; });
}

export async function saveIngredientAction(input: IngredientInput) {
  await guardAction("recetas");
  return run(async () => { await stock({ do: "ingredient", input }); return "Ingrediente guardado."; });
}

export async function removeIngredientAction(id: string) {
  await guardAction("recetas");
  return run(async () => { await stock({ do: "removeIngredient", id }); return "Ingrediente eliminado."; });
}

export async function saveRecipeAction(kind: RecipeKind, key: string, name: string, lines: { id: string; qty: number }[]) {
  const me = await guardAction("recetas");
  return run(async () => { await stock({ do: "recipe", who: { brand: BRAND.key, by: me.name }, kind, key, name, lines }, 15_000); return "Receta guardada para los dos restaurantes."; });
}
