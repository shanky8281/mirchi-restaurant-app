import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { menuWorkbook, priceLists } from "@/lib/menu-excel";
import { BRAND } from "@/lib/brand";
import { denyApi } from "@/lib/auth";

/** Staff only (the proxy asks for the login): the menu as Excel, or with ?plantilla=1 an empty template. */
export async function GET(req: NextRequest) {
  const denied = await denyApi("menu");
  if (denied) return denied;
  const db = getDb();
  if (!db) return NextResponse.json({ error: "Sin base de datos" }, { status: 500 });
  const template = req.nextUrl.searchParams.has("plantilla");
  const lists = await priceLists();
  const file = await menuWorkbook(db, lists, template);
  const day = new Date().toISOString().slice(0, 10);
  const name = template ? `plantilla-menu-${BRAND.key}.xlsx` : `menu-${BRAND.key}-${day}.xlsx`;
  return new NextResponse(new Uint8Array(file), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}
