import { LogoSquare } from "@/components/Logo";
import { getT } from "@/lib/lang";
import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getDb } from "@/lib/db";
import { BRAND, WEBSITE_ICONS } from "@/lib/brand";
import { unsubscribe, validUnsubscribe } from "@/lib/marketing";

export const metadata: Metadata = { ...WEBSITE_ICONS, title: `Darse de baja · ${BRAND.name}`, robots: { index: false } };

/**
 * Public page behind the "No quiero recibir más correos" link in marketing emails.
 * Opening the link only asks; the button does it (email security scanners open links on their own).
 */
export default function BajaPage(props: PageProps<"/baja">) {
  return <Suspense fallback={null}><Baja {...props} /></Suspense>;
}

async function confirmBaja(form: FormData) {
  "use server";
  const c = String(form.get("c") ?? ""), t = String(form.get("t") ?? "");
  const ok = await unsubscribe(c, t).catch(() => false);
  redirect(ok ? "/baja?listo=1" : `/baja?c=${encodeURIComponent(c)}&t=${encodeURIComponent(t)}`);
}

async function Baja({ searchParams }: PageProps<"/baja">) {
  const tr = await getT();
  await connection();
  const sp = await searchParams;
  const c = typeof sp.c === "string" ? sp.c : "", t = typeof sp.t === "string" ? sp.t : "";
  const done = sp.listo === "1";
  const valid = !done && !!getDb() && (await validUnsubscribe(c, t).catch(() => false));
  return (
    <div className="mx-auto mt-10 max-w-md rounded-2xl border border-stone-200 bg-card p-6 text-center shadow-sm">
      <LogoSquare alt={BRAND.name} className="mx-auto h-16 w-16 rounded-xl" />
      {done ? (
        <>
          <h1 className="mt-4 text-xl font-bold text-stone-900">{tr("Listo, no te enviaremos más promociones")}</h1>
          <p className="mt-2 text-sm text-stone-600">{tr("Seguirás recibiendo solo los avisos de tus pedidos. Gracias por ser cliente de {0}.", BRAND.name)}</p>
        </>
      ) : valid ? (
        <form action={confirmBaja}>
          <h1 className="mt-4 text-xl font-bold text-stone-900">{tr("¿Dejar de recibir promociones de {0}?", BRAND.name)}</h1>
          <p className="mt-2 text-sm text-stone-600">{tr("No te enviaremos más correos ni mensajes de promociones.")}</p>
          <input type="hidden" name="c" value={c} /><input type="hidden" name="t" value={t} />
          <button className="mt-5 rounded-xl bg-stone-900 px-5 py-2.5 text-sm font-semibold text-page hover:bg-stone-800">{tr("Sí, darme de baja")}</button>
        </form>
      ) : (
        <>
          <h1 className="mt-4 text-xl font-bold text-stone-900">{tr("No pudimos procesar el enlace")}</h1>
          <p className="mt-2 text-sm text-stone-600">{tr("Abre de nuevo el enlace desde el correo, o escríbenos y te sacamos de la lista.")}</p>
        </>
      )}
    </div>
  );
}
