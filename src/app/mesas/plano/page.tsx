import { Suspense } from "react";
import { connection } from "next/server";
import { NotConnected } from "@/components/NotConnected";
import { guardPage } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { floorForEditor, getFloorDesign } from "@/lib/floor";
import { fillRoom } from "@/lib/floor-rules";
import { getT } from "@/lib/lang";
import { FloorEditor } from "./FloorEditor";

export const metadata = { title: "Plano de mesas" };

export default async function PlanoPage() {
  const tr = await getT();
  return <Suspense fallback={<p>{tr("Cargando mesas…")}</p>}><Editor /></Suspense>;
}

async function Editor() {
  await connection();
  await guardPage("menu", "ajustes");
  if (!getDb()) return <NotConnected />;
  const [sectors, design] = await Promise.all([floorForEditor(), getFloorDesign()]);
  return <FloorEditor key={design?.at ?? 0} at={design?.at ?? 0} startStyle={design?.style ?? "real"}
    start={sectors.map((s) => ({ ...s, room: fillRoom(design?.rooms[s.id], s.tables) }))} />;
}
