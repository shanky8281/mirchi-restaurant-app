"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useT } from "@/components/Lang";
import { Icon } from "@/components/Icon";
import { printBoleta, printTab } from "@/components/print";
import { cuentaStatus, cuentaTitle, type CuentaView } from "@/lib/cuenta-status";
import { getCuenta, type CuentaDetail } from "./dashboard-actions";
import { CuentaPanel, DeliveryInfo, SisterWarning, useTabActions } from "./cuenta/[id]/CuentaPanel";

type Props = { row: CuentaView; /** The page's list: a new one means the page was refreshed. */ rows: CuentaView[]; sisterName: string; perms: string[]; onClose: () => void };

/** The chosen cuenta on the side of Inicio, with the same "Cuenta" panel as the order page. */
export function CuentaSide({ row, rows, sisterName, perms, onClose }: Props) {
  const tr = useT();
  const id = row.id;
  const [detail, setDetail] = useState<CuentaDetail | null | undefined>(undefined);
  const reload = useCallback(async () => setDetail(await getCuenta(id)), [id]);
  // First load, and again each time the page refreshes
  useEffect(() => {
    let on = true;
    getCuenta(id).then((d) => { if (on) setDetail(d); }).catch(() => { if (on) setDetail((d) => d ?? null); });
    return () => { on = false; };
  }, [id, rows]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", esc);
    // Covering the page (phones and tablets): the list behind must not scroll
    const cover = window.matchMedia("(max-width: 1023.98px)");
    const lock = () => { document.body.style.overflow = cover.matches ? "hidden" : ""; };
    lock();
    cover.addEventListener("change", lock);
    return () => { window.removeEventListener("keydown", esc); cover.removeEventListener("change", lock); document.body.style.overflow = ""; };
  }, [onClose]);
  const st = cuentaStatus(row);
  return (
    <section aria-label={tr("Detalle de la cuenta")} className="fixed inset-0 z-50 overflow-y-auto bg-page p-4 lg:static lg:z-auto lg:overflow-visible lg:bg-transparent lg:p-0">
      {/* Computer: stays in view while the list scrolls */}
      <div className="space-y-3 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="figures truncate text-2xl text-stone-900">{tr(cuentaTitle(row))}</h2>
          <p className="mt-1 flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-stone-200 px-2 py-0.5 font-mono text-xs text-stone-600">#{row.code}</span>
            <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${st.tone}`}>{tr(st.label)}</span>
          </p>
        </div>
        <button onClick={onClose} aria-label={tr("Cerrar")} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-stone-200 text-stone-700">✕</button>
      </div>
      {detail === undefined && <p className="rounded-2xl border border-stone-200 bg-card py-10 text-center text-stone-500">{tr("Cargando…")}</p>}
      {detail === null && <p className="rounded-2xl border border-stone-200 bg-card py-10 text-center text-stone-500">{tr("No se encontró la cuenta.")}</p>}
      {detail && <Body detail={detail} sisterName={sisterName} perms={perms} reload={reload} />}
      </div>
    </section>
  );
}

function Body({ detail: { tab, freeTables, sii }, sisterName, perms, reload }: { detail: CuentaDetail; sisterName: string; perms: string[]; reload: () => Promise<void> }) {
  const tr = useT();
  const router = useRouter();
  const actions = useTabActions(tab, sii, "stay", reload);
  const { pending, error, issueLater } = actions;
  const can = (p: string) => perms.includes(p);
  const open = tab.status === "open";
  const editable = open && (can("mesas") || ((tab.service === "delivery" || !!tab.channel) && can("delivery")));
  const button = "rounded-xl border border-stone-300 bg-card px-3 py-2.5 text-center text-sm font-semibold text-stone-700 disabled:opacity-50";
  return (
    <>
      {editable && <Link prefetch={false} href={`/cuenta/${tab.id}?desde=inicio`} className={`${button} block`}>{tr("+ Agregar productos")}</Link>}
      <DeliveryInfo tab={tab} />
      <SisterWarning tab={tab} sisterName={sisterName} />
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{tr(error)}</p>}
      <CuentaPanel tab={tab} sisterName={sisterName} freeTables={freeTables} perms={perms} actions={actions} showBoletaFail
        payButton={<span className="inline-flex items-center gap-2"><Icon name="card" />{tr("Cobrar")}</span>}
        onPay={() => router.push(`/cuenta/${tab.id}?desde=inicio&cobrar=1`)} />
      {!open && (
        <div className="grid gap-2">
          <button onClick={() => printTab(tab.id)} className={button}><span className="inline-flex items-center gap-2"><Icon name="print" />{tr("Imprimir cuenta")}</span></button>
          {tab.boleta_folio
            ? <button onClick={() => printBoleta(tab.id)} className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2.5 text-sm font-semibold text-emerald-800">{tr("🧾 Boleta N° {0}", tab.boleta_folio)}</button>
            : sii.enabled && tab.status === "closed" && can("cobrar") && <button disabled={pending} onClick={issueLater} className={button}>{tr("🧾 Emitir boleta SII")}</button>}
        </div>
      )}
    </>
  );
}
