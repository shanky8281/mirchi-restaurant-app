import { guardAction } from "@/lib/auth";
import { removePrinter, setPrinter } from "@/lib/printer";

/** Ajustes: this computer has the receipt printer (or no longer has it). */
export async function POST(req: Request) {
  try {
    await guardAction("cobrar", "ajustes");
    const { id, name, on } = await req.json() as { id: string; name?: string; on: boolean };
    if (!id) throw new Error("Falta el equipo.");
    if (on) await setPrinter({ id: String(id).slice(0, 60), name: String(name ?? "").trim().slice(0, 40) || "Caja" });
    else await removePrinter(String(id));
    return Response.json({ ok: true });
  } catch (e) { return Response.json({ error: (e as Error).message }, { status: 400 }); }
}
