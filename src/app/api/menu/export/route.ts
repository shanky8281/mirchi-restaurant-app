import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { exportMenu } from "@/lib/menu-copy";
import { BRAND } from "@/lib/brand";

/** Staff only (the proxy asks for the login): downloads the whole menu as a file, to load into another restaurant's app. */
export async function GET() {
  const db = getDb();
  if (!db) return NextResponse.json({ error: "Sin base de datos" }, { status: 500 });
  const file = await exportMenu(db, BRAND.name);
  const day = new Date().toISOString().slice(0, 10);
  return new NextResponse(JSON.stringify(file), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="menu-${BRAND.key}-${day}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
