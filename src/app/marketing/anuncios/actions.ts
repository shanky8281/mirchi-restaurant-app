"use server";

import { refresh } from "next/cache";
import { checkAdIds, type AdIds } from "@/lib/ads";
import { setSetting } from "@/lib/rappi";
import { guardAction } from "@/lib/auth";

export async function saveAdIds(input: AdIds): Promise<{ ok: true } | { ok: false; error: string }> {
  await guardAction("marketing");
  const r = checkAdIds(input);
  if ("error" in r) return { ok: false, error: r.error };
  for (const [k, v] of r.save) await setSetting(k, v);
  refresh();
  return { ok: true };
}
