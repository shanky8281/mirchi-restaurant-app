import { connection } from "next/server";
import { verifyDeploySignature, readTarGz, installBuild, scheduleRestart, currentBuild, runningBuild } from "@/lib/deploy";
import { HOLD_MS } from "@/lib/live";

/**
 * One-click updates from GitHub Actions (.github/workflows/deploy.yml).
 * Off unless the cPanel app has the DEPLOY_SECRET environment variable.
 *   GET  → which build is running (used by the workflow to confirm the update)
 *         ?hold (signed): the same check, kept open like /api/live
 *   POST → body: the .tar.gz build; headers X-Deploy-Time and X-Deploy-Signature
 */
let busy = false;
void runningBuild(); // remember the build this process started with

export async function GET(request: Request) {
  await connection();
  const secret = process.env.DEPLOY_SECRET;
  if (!secret) return Response.json({ enabled: false }, { status: 404 });
  // ?hold: answers as late as the staff screens' /api/live can, to check that the hosting lets requests stay open
  if (new URL(request.url).searchParams.has("hold")) {
    if (!verifyDeploySignature(secret, request.headers.get("x-deploy-time"), request.headers.get("x-deploy-signature"), Buffer.alloc(0))) return new Response(null, { status: 401 });
    await new Promise((r) => setTimeout(r, HOLD_MS));
    return Response.json({ held: HOLD_MS }, { headers: { "Cache-Control": "no-store" } });
  }
  return Response.json({ enabled: true, ...(await currentBuild()) }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  await connection();
  const secret = process.env.DEPLOY_SECRET;
  if (!secret) return Response.json({ ok: false, error: "DEPLOY_SECRET no está configurado en esta app" }, { status: 404 });
  const body = Buffer.from(await request.arrayBuffer());
  if (!verifyDeploySignature(secret, request.headers.get("x-deploy-time"), request.headers.get("x-deploy-signature"), body)) {
    return Response.json({ ok: false, error: "firma no válida" }, { status: 401 });
  }
  if (busy) return Response.json({ ok: false, error: "ya hay una actualización en curso" }, { status: 409 });
  busy = true;
  try {
    const result = await installBuild(readTarGz(body), {
      commit: (request.headers.get("x-deploy-commit") ?? "").slice(0, 64),
      ref: (request.headers.get("x-deploy-ref") ?? "").slice(0, 100),
    });
    if (result.ok) await scheduleRestart();
    return Response.json(result, { status: result.ok ? 200 : result.needsNpmInstall ? 428 : 500 });
  } catch (e) {
    return Response.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  } finally {
    busy = false;
  }
}
