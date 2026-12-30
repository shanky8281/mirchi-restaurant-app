import { Suspense } from "react";
import { connection } from "next/server";
import { toSVG } from "bwip-js/node";
import { BRAND, WEBSITE_ICONS } from "@/lib/brand";
import { getDb } from "@/lib/db";
import { clp } from "@/lib/money";
import { getT } from "@/lib/lang";
import { findBoleta, getSiiConfig } from "@/lib/sii";

export const metadata = { ...WEBSITE_ICONS, title: `Verificar boleta · ${BRAND.name}` };

/** Public page printed on every boleta ("Verifique documento"): anyone can check a boleta with its folio, date and total. */
export default function BoletaPage(props: PageProps<"/boleta">) {
  return (
    <article className="mx-auto max-w-lg space-y-4 rounded-2xl border border-stone-200 bg-card p-6 text-sm text-stone-700 shadow-sm">
      <Suspense><Check {...props} /></Suspense>
    </article>
  );
}

async function Check({ searchParams }: PageProps<"/boleta">) {
  await connection();
  const tr = await getT();
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v ?? "").trim();
  const folio = Number(one(sp.folio)), fecha = one(sp.fecha), total = Number(one(sp.total).replace(/[.$\s]/g, ""));
  const asked = !!(folio || fecha || total);
  const ok = folio > 0 && /^\d{4}-\d{2}-\d{2}$/.test(fecha) && total > 0;
  const found = ok && getDb() ? await findBoleta(folio, fecha, total) : null;
  const cfg = found ? await getSiiConfig() : null;
  const field = "mt-1 w-full rounded-xl border border-stone-300 bg-card px-3 py-2.5";
  return (
    <>
      <h1 className="text-2xl font-bold text-stone-900">{tr("Verificar boleta electrónica")}</h1>
      <p>{tr("Escribe los datos que aparecen en tu boleta de {0}.", BRAND.name)}</p>
      <form className="grid gap-3 sm:grid-cols-3">
        <label className="block font-medium">{tr("N° de boleta")}<input name="folio" inputMode="numeric" defaultValue={one(sp.folio)} required className={field} /></label>
        <label className="block font-medium">{tr("Fecha")}<input name="fecha" type="date" defaultValue={fecha} required className={field} /></label>
        <label className="block font-medium">{tr("Total ($)")}<input name="total" inputMode="numeric" defaultValue={one(sp.total)} required className={field} /></label>
        <button className="rounded-xl bg-brand py-2.5 font-semibold text-black sm:col-span-3">{tr("Verificar")}</button>
      </form>
      {asked && !found && <p className="rounded-xl bg-amber-50 p-3 text-amber-900">{tr("No encontramos una boleta con esos datos. Revisa el número, la fecha y el total.")}</p>}
      {found && cfg && (
        <div className="space-y-1 rounded-xl bg-emerald-50 p-4 text-emerald-900">
          <p className="font-bold">{tr("✓ Boleta electrónica N° {0} válida", found.folio)}</p>
          <p>{tr("Emisor: {0} · RUT {1}", cfg.razon, cfg.rut)}</p>
          <p>{tr("Fecha: {0} · Total: {1} · IVA: {2}", found.fecha, clp(found.total), clp(found.iva))}</p>
          <div className="mt-2 rounded bg-white p-2 text-black [&_svg]:h-auto [&_svg]:w-full"
            dangerouslySetInnerHTML={{ __html: toSVG({ bcid: "pdf417", text: found.ted, eclevel: 5, columns: 12, rowmult: 2 } as Parameters<typeof toSVG>[0]) }} />
        </div>
      )}
    </>
  );
}
