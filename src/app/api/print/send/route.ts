import { guardAction } from "@/lib/auth";
import { sendToPrinter } from "@/lib/printer";

/** "Imprimir" on a device without the printer: the cuenta goes to the computer that has it. */
export async function POST(req: Request) {
  try {
    await guardAction();
    const { id } = await req.json() as { id: string };
    return Response.json(await sendToPrinter(String(id)));
  } catch (e) { return Response.json({ error: (e as Error).message }, { status: 400 }); }
}
