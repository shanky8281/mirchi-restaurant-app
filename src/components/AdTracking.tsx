import { Suspense } from "react";
import { connection } from "next/server";
import { AdTags } from "@/app/pedir/AdTags";
import { getAdIds, hasTags } from "@/lib/ads";
import { getDb } from "@/lib/db";

/** Ad measurement on the customer pages. The ids are set in Marketing → Anuncios. */
export function AdTracking() {
  return <Suspense><Tags /></Suspense>;
}

async function Tags() {
  await connection();
  const ids = getDb() ? await getAdIds().catch(() => null) : null;
  return <AdTags on={!!ids && hasTags(ids)} />;
}
