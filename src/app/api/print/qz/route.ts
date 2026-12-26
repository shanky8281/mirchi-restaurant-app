import { connection } from "next/server";
import { denyApi } from "@/lib/auth";
import { publicPrintCert, signPrint } from "@/lib/print-cert";

const failed = (e: unknown) => new Response((e as Error).message, { status: 500 });

/** The public certificate for QZ Tray: the app shows it when connecting, and Ajustes offers it as a file to install once. */
export async function GET() {
  await connection();
  const no = await denyApi();
  if (no) return no;
  try {
    return new Response(await publicPrintCert(), { headers: { "Content-Type": "application/x-x509-ca-cert", "Content-Disposition": 'attachment; filename="impresora-qz.crt"', "Cache-Control": "no-store" } });
  } catch (e) { return failed(e); }
}

/** Signs a print request, so QZ Tray prints without asking. */
export async function POST(req: Request) {
  const no = await denyApi();
  if (no) return no;
  const hash = await req.text();
  if (!/^[0-9a-f]{64}$/.test(hash)) return new Response("Solicitud no válida", { status: 400 });
  try { return new Response(await signPrint(hash)); } catch (e) { return failed(e); }
}
