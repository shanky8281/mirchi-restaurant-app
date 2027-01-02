"use client";
import { useT } from "@/components/Lang";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PrintSettings } from "@/components/print";
import { setSoundPref, useSoundPrefs } from "@/components/sound";
import { BUILTIN_SOUNDS, SOUND_EVENTS, playSound } from "@/lib/sounds";
import { saveBillSettings, saveSoundMap, deleteCustomSound, saveSii, uploadCaf, disableCaf, sendBoletasNow, runTestSet } from "../dashboard-actions";

type Sii = {
  enabled: boolean; auto: boolean; env: "cert" | "prod"; rut: string; razon: string; giro: string; dir: string; comuna: string;
  resNro: string; resFecha: string; rutEnvia: string; web: string; certInfo: { name: string; rut: string | null; validTo: string } | null; hasCert: boolean;
  missing: string[];
  cafs: { id: number; env: "cert" | "prod"; desde: number; hasta: number; next_folio: number; fecha_aut: string | null; active: number }[];
  stats: { counts: Record<string, number>; problems: { folio: number; status: string; detail: string | null; trackid: number | null; fecha: string; total: number }[] };
  testSet: { folio: number; ref: string; status: string; trackid: number | null; detail: string | null; total: number }[];
};
type Props = { reviewUrl: string | null; footer: string | null; soundMap: Record<string, string>; custom: { id: string; name: string }[]; sii: Sii };
const box = "rounded-2xl border border-stone-200 bg-card p-5 shadow-sm";

export function Settings(props: Props | { device: true }) {
  const tr = useT();
  if ("device" in props) return (
    <div className="mx-auto max-w-xl space-y-5">
      <h1 className="text-2xl font-bold text-stone-900">{tr("Ajustes")}</h1>
      <section className={box}><h2 className="mb-3 font-semibold text-stone-900">{tr("🖨️ Impresión en este equipo")}</h2><PrintSettings /></section>
    </div>
  );
  const { reviewUrl, footer, soundMap, custom, sii } = props;
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <h1 className="text-2xl font-bold text-stone-900">{tr("Ajustes")}</h1>
      <SiiForm sii={sii} />
      <Sounds soundMap={soundMap} custom={custom} />
      <div className="grid gap-5 lg:grid-cols-2">
        <section className={box}><h2 className="mb-3 font-semibold text-stone-900">{tr("🖨️ Impresión en este equipo")}</h2><PrintSettings /></section>
        <BillForm reviewUrl={reviewUrl} footer={footer} />
      </div>
    </div>
  );
}

function Sounds({ soundMap, custom }: { soundMap: Record<string, string>; custom: Props["custom"] }) {
  const tr = useT();
  const router = useRouter();
  const prefs = useSoundPrefs();
  const [map, setMap] = useState(soundMap);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const change = (ev: string, v: string) => {
    const next = { ...map, [ev]: v };
    setMap(next); playSound(v, prefs.volume);
    start(async () => { await saveSoundMap(next); setMsg(tr("Guardado ✓")); setTimeout(() => setMsg(null), 1500); });
  };
  const upload = async (f: File) => {
    setUploading(true); setMsg(null);
    const fd = new FormData(); fd.append("file", f);
    const res = await fetch("/api/sound/upload", { method: "POST", body: fd }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setUploading(false);
    if (!res?.ok) return setMsg(data?.error ?? tr("No se pudo subir el sonido."));
    setMsg(tr("“{0}” agregado ✓", data.name)); router.refresh();
  };
  const options = [...BUILTIN_SOUNDS.map((s) => [s.key, tr(s.name)]), ...custom.map((c) => [`custom:${c.id}`, `🎵 ${c.name}`])];
  return (
    <section className={box}>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="mr-auto font-semibold text-stone-900">{tr("🔔 Sonidos")}</h2>
        {msg && <span className="text-sm text-stone-600">{tr(msg)}</span>}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-4 rounded-xl bg-stone-50 p-3">
        <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-stone-800">
          <input type="checkbox" checked={prefs.on} onChange={(e) => setSoundPref("on", e.target.checked)} className="h-5 w-5 accent-brand" />
          {tr("Sonido activado en este equipo")}
        </label>
        <label className="flex items-center gap-2 text-sm text-stone-700">{tr("Volumen")}
          <input type="range" min={0.1} max={1} step={0.1} value={prefs.volume} onChange={(e) => setSoundPref("volume", Number(e.target.value))} className="accent-brand" />
        </label>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-stone-700">
          <input type="checkbox" checked={prefs.repeat} onChange={(e) => setSoundPref("repeat", e.target.checked)} className="h-5 w-5 accent-brand" />
          {tr("Repetir el sonido de pedido nuevo hasta aceptarlo o marcarlo Visto")}
        </label>
        <span className="text-xs text-stone-500">{tr("Actívalo en cada equipo que deba sonar (caja, cocina…). Deja la app abierta.")}</span>
      </div>

      <ul className="mt-4 divide-y divide-stone-100">
        {SOUND_EVENTS.map((e) => (
          <li key={e.key} className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_260px_auto] sm:items-center">
            <div><p className="font-semibold text-stone-900">{tr(e.name)}</p><p className="text-xs text-stone-500">{tr(e.text)}</p></div>
            <select value={map[e.key] ?? e.def} disabled={pending} onChange={(ev) => change(e.key, ev.target.value)} className="rounded-xl border border-stone-300 bg-card px-3 py-2.5 text-sm">
              <option value="none">{tr("Sin sonido")}</option>
              {options.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
            </select>
            <button type="button" onClick={() => playSound(map[e.key], prefs.volume)} disabled={(map[e.key] ?? "none") === "none"}
              className="rounded-xl border border-stone-300 px-3 py-2.5 text-sm font-semibold text-stone-700 disabled:opacity-40">{tr("▶ Probar")}</button>
          </li>
        ))}
      </ul>

      <div className="mt-4 rounded-xl border border-dashed border-stone-300 p-4">
        <p className="font-semibold text-stone-900">{tr("Tus sonidos")}</p>
        <p className="text-xs text-stone-500">{tr("Sube un MP3, WAV, OGG o M4A corto (máx. 1,5 MB), por ejemplo una grabación del aviso de Uber Eats, Rappi o PedidosYa, y elígelo arriba.")}</p>
        <ul className="mt-2 flex flex-wrap gap-2">
          {custom.map((c) => (
            <li key={c.id} className="flex items-center gap-1 rounded-full border border-stone-200 bg-card py-1 pl-3 pr-1 text-sm">
              <button type="button" onClick={() => playSound(`custom:${c.id}`, prefs.volume)}>▶ {c.name}</button>
              <button type="button" aria-label={tr("Eliminar {0}", c.name)} onClick={() => { if (confirm(tr("¿Eliminar “{0}”?", c.name))) start(async () => { await deleteCustomSound(c.id); router.refresh(); }); }}
                className="grid h-6 w-6 place-items-center rounded-full text-stone-400 hover:bg-red-50 hover:text-red-600">✕</button>
            </li>
          ))}
        </ul>
        <input ref={file} type="file" accept="audio/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ""; }} />
        <button type="button" disabled={uploading} onClick={() => file.current?.click()} className="mt-3 rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-semibold text-page disabled:opacity-60">
          {uploading ? tr("Subiendo…") : tr("+ Subir sonido")}
        </button>
      </div>
    </section>
  );
}

function BillForm({ reviewUrl, footer }: { reviewUrl: string | null; footer: string | null }) {
  const tr = useT();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <form action={(fd) => start(async () => { setMsg(null); try { await saveBillSettings(fd); setMsg(tr("Guardado ✓")); } catch (e) { setMsg((e as Error).message); } })} className={`${box} space-y-3`}>
      <h2 className="font-semibold text-stone-900">{tr("🧾 Cuenta impresa")}</h2>
      <label className="block text-sm font-medium text-stone-700">{tr("Link de reseñas de Google (para el código QR)")}
        <input name="bill_review_url" defaultValue={reviewUrl ?? ""} placeholder="https://g.page/r/…/review" className="mt-1 w-full rounded-xl border border-stone-300 bg-card px-3 py-2.5" />
        <span className="mt-1 block text-xs text-stone-500">{tr("En tu Perfil de Empresa de Google: “Pedir reseñas” → copiar link.")}</span>
      </label>
      <label className="block text-sm font-medium text-stone-700">{tr("Mensaje al final")}
        <input name="bill_footer" defaultValue={footer ?? ""} placeholder={tr("¡Gracias por tu visita!")} className="mt-1 w-full rounded-xl border border-stone-300 bg-card px-3 py-2.5" />
      </label>
      <div className="flex items-center gap-3">
        <button disabled={pending} className="rounded-xl bg-brand px-5 py-2.5 font-semibold text-black disabled:opacity-60">{tr("Guardar")}</button>
        {msg && <span className="text-sm text-stone-600">{tr(msg)}</span>}
      </div>
    </form>
  );
}

const input = "mt-1 w-full rounded-xl border border-stone-300 bg-card px-3 py-2.5";
const label = "block text-sm font-medium text-stone-700";
const STATUS: Record<string, string> = { pendiente: "Por enviar", enviado: "Enviadas, esperando al SII", aceptado: "Aceptadas", reparo: "Aceptadas con reparos", rechazado: "Rechazadas", error: "Error al enviar" };

function SiiForm({ sii }: { sii: Sii }) {
  const tr = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; message: string } | null>(null);
  const [cafMsg, setCafMsg] = useState<{ ok: boolean; message: string } | null>(null);
  const [sendMsg, setSendMsg] = useState<{ ok: boolean; message: string } | null>(null);
  const submit = (fd: FormData) => start(async () => { setMsg(null); setMsg(await saveSii(fd)); router.refresh(); });
  const envName = (e: string) => (e === "prod" ? tr("Producción") : tr("Certificación"));
  const cafs = sii.cafs.filter((c) => c.active);
  return (
    <section className={`${box} space-y-5`}>
      <div>
        <h2 className="font-semibold text-stone-900">{tr("🧾 Boletas electrónicas SII")}</h2>
        <p className="text-sm text-stone-600">{tr("La app firma cada boleta con tu certificado digital, usa tus folios (CAF) y la envía directo al SII. No necesitas otro sistema.")}</p>
        {sii.missing.length > 0
          ? <p className="mt-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{tr("Falta: {0}.", sii.missing.map((m) => tr(m)).join(", "))}</p>
          : <p className="mt-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{tr("Todo listo para emitir boletas en {0}.", envName(sii.env).toLowerCase())}</p>}
      </div>
      <form action={submit} className="space-y-4">
        <label className="flex items-center gap-2 text-sm font-semibold text-stone-800"><input type="checkbox" name="enabled" defaultChecked={sii.enabled} className="h-5 w-5 accent-brand" />{" "}{tr("Activar boletas SII")}</label>
        <label className="flex items-center gap-2 text-sm text-stone-700"><input type="checkbox" name="auto" defaultChecked={sii.auto} className="h-5 w-5 accent-brand" />{" "}{tr("Marcar “Emitir boleta” por defecto al cerrar una cuenta")}</label>
        <fieldset className="rounded-xl border border-stone-200 p-3">
          <legend className="px-1 text-sm font-semibold text-stone-800">{tr("Ambiente del SII")}</legend>
          <label className="mr-5 inline-flex items-center gap-2 text-sm"><input type="radio" name="env" value="cert" defaultChecked={sii.env === "cert"} className="accent-brand" />{" "}{tr("Certificación (pruebas)")}</label>
          <label className="inline-flex items-center gap-2 text-sm"><input type="radio" name="env" value="prod" defaultChecked={sii.env === "prod"} className="accent-brand" />{" "}{tr("Producción (boletas reales)")}</label>
          <p className="mt-1 text-xs text-stone-500">{tr("Usa Certificación mientras el SII aprueba la app (set de pruebas). Cambia a Producción solo después de la declaración de cumplimiento.")}</p>
        </fieldset>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={label}>{tr("RUT de la empresa")}<input name="rut" defaultValue={sii.rut} placeholder="76.123.456-7" className={input} /></label>
          <label className={label}>{tr("Razón social")}<input name="razon" defaultValue={sii.razon} className={input} /></label>
          <label className={label}>{tr("Giro")}<input name="giro" defaultValue={sii.giro} placeholder={tr("Restaurante")} className={input} /></label>
          <label className={label}>{tr("Dirección")}<input name="dir" defaultValue={sii.dir} className={input} /></label>
          <label className={label}>{tr("Comuna")}<input name="comuna" defaultValue={sii.comuna} className={input} /></label>
          <label className={label}>{tr("Página para verificar boletas")}<input name="web" defaultValue={sii.web} className={input} /><span className="mt-1 block text-xs text-stone-500">{tr("Sale impresa en cada boleta (el SII la exige).")}</span></label>
          <label className={label}>{tr("Fecha de resolución")}<input name="res_fecha" type="date" defaultValue={sii.resFecha} className={input} /><span className="mt-1 block text-xs text-stone-500">{tr("En certificación: la fecha que indica el SII para el set de pruebas.")}</span></label>
          <label className={label}>{tr("N° de resolución (producción)")}<input name="res_nro" defaultValue={sii.resNro} placeholder={tr("0 en certificación")} className={input} /></label>
        </div>
        <fieldset className="rounded-xl border border-stone-200 p-3">
          <legend className="px-1 text-sm font-semibold text-stone-800">{tr("Certificado digital")}</legend>
          {sii.certInfo
            ? <p className="mb-2 text-sm text-stone-700">{tr("Cargado:")}{" "}<b>{sii.certInfo.name || tr("certificado")}</b>{tr("{0} · vence {1}", sii.certInfo.rut ? (" " + tr("· RUT {0}", sii.certInfo.rut)) : "", sii.certInfo.validTo)}{!sii.hasCert && " " + tr("· falta la contraseña")}</p>
            : <p className="mb-2 text-sm text-stone-600">{tr("Sube el certificado del representante legal (.pfx o .p12) y su contraseña.")}</p>}
          <div className="grid gap-3 sm:grid-cols-3">
            <label className={label}>{tr("Archivo .pfx / .p12")}<input name="cert" type="file" accept=".pfx,.p12,application/x-pkcs12" className="mt-1 block w-full text-sm" /></label>
            <label className={label}>{tr("Contraseña del certificado")}<input name="cert_pass" type="password" autoComplete="new-password" placeholder={sii.hasCert ? tr("Guardada") : ""} className={input} /></label>
            <label className={label}>{tr("RUT del titular")}<input name="rut_envia" defaultValue={sii.rutEnvia} placeholder={tr("Se lee del certificado")} className={input} /></label>
          </div>
        </fieldset>
        <div className="flex flex-wrap items-center gap-2">
          <button disabled={pending} className="rounded-xl bg-brand px-5 py-2.5 font-semibold text-black disabled:opacity-60">{tr("Guardar")}</button>
          <button disabled={pending} name="test" value="1" className="rounded-xl border border-stone-300 px-4 py-2.5 font-semibold text-stone-700 disabled:opacity-60">{tr("Guardar y probar con el SII")}</button>
          {msg && <span className={`text-sm ${msg.ok ? "text-emerald-700" : "text-red-700"}`}>{tr(msg.message)}</span>}
        </div>
      </form>

      <div className="space-y-2 border-t border-stone-200 pt-4">
        <h3 className="font-semibold text-stone-900">{tr("Folios (CAF)")}</h3>
        <p className="text-sm text-stone-600">{tr("Descárgalos en sii.cl → Factura electrónica → Timbraje electrónico, tipo")}{" "}<b>{tr("39 Boleta electrónica")}</b>{tr(". Si los dos restaurantes usan el mismo RUT, cada app necesita su propio CAF (rangos distintos).")}</p>
        {cafs.length > 0 && (
          <table className="w-full text-sm">
            <thead><tr className="text-left text-stone-500"><th className="py-1">{tr("Ambiente")}</th><th>{tr("Folios")}</th><th>{tr("Siguiente")}</th><th>{tr("Quedan")}</th><th /></tr></thead>
            <tbody>{cafs.map((c) => (
              <tr key={c.id} className="border-t border-stone-100">
                <td className="py-1.5">{envName(c.env)}</td><td>{c.desde}–{c.hasta}</td><td>{c.next_folio <= c.hasta ? c.next_folio : "—"}</td><td>{Math.max(0, c.hasta - c.next_folio + 1)}</td>
                <td className="text-right"><button onClick={() => start(async () => { await disableCaf(c.id); router.refresh(); })} className="text-xs text-stone-500 underline">{tr("Dejar de usar")}</button></td>
              </tr>
            ))}</tbody>
          </table>
        )}
        <form action={(fd) => start(async () => { setCafMsg(await uploadCaf(fd)); router.refresh(); })} className="flex flex-wrap items-end gap-2">
          <label className={label}>{tr("Archivo CAF (.xml)")}<input name="caf" type="file" accept=".xml,text/xml" className="mt-1 block text-sm" /></label>
          <select name="env" defaultValue={sii.env} className="rounded-xl border border-stone-300 bg-card px-3 py-2.5 text-sm"><option value="cert">{tr("Certificación")}</option><option value="prod">{tr("Producción")}</option></select>
          <button disabled={pending} className="rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700 disabled:opacity-60">{tr("Subir folios")}</button>
          {cafMsg && <span className={`text-sm ${cafMsg.ok ? "text-emerald-700" : "text-red-700"}`}>{tr(cafMsg.message)}</span>}
        </form>
      </div>

      <div className="space-y-2 border-t border-stone-200 pt-4">
        <h3 className="font-semibold text-stone-900">{tr("Envíos al SII ({0})", envName(sii.env).toLowerCase())}</h3>
        {Object.keys(sii.stats.counts).length === 0
          ? <p className="text-sm text-stone-500">{tr("Todavía no hay boletas.")}</p>
          : <ul className="flex flex-wrap gap-2 text-sm">{Object.entries(sii.stats.counts).map(([k, n]) => <li key={k} className="rounded-full bg-stone-100 px-3 py-1">{tr(STATUS[k] ?? k)}: <b>{n}</b></li>)}</ul>}
        {sii.stats.problems.length > 0 && (
          <ul className="space-y-1 break-all text-sm text-red-800">{sii.stats.problems.map((p) => <li key={p.folio}>N° {p.folio} ({p.fecha}): {tr(STATUS[p.status] ?? p.status)}{p.detail ? ` · ${p.detail}` : ""}{p.trackid ? <> · <a href={`/api/sii/envio/${p.trackid}`} className="underline">{tr("XML del envío")}</a></> : null}</li>)}</ul>
        )}
        <div className="flex items-center gap-2">
          <button disabled={pending} onClick={() => start(async () => { setSendMsg(await sendBoletasNow()); router.refresh(); })} className="rounded-xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 disabled:opacity-60">{tr("Enviar pendientes ahora")}</button>
          {sii.stats.problems.some((p) => p.detail?.startsWith("Envío rechazado")) && (
            <button disabled={pending} onClick={() => start(async () => { setSendMsg(await sendBoletasNow(true)); router.refresh(); })} className="rounded-xl border border-red-300 px-4 py-2 text-sm font-semibold text-red-700 disabled:opacity-60">{tr("Reenviar rechazadas (mismos folios)")}</button>
          )}
          {sendMsg && <span className={`text-sm ${sendMsg.ok ? "text-emerald-700" : "text-red-700"}`}>{tr(sendMsg.message)}</span>}
        </div>
        <p className="text-xs text-stone-500">{tr("Las boletas se envían solas apenas se emiten; si el SII no responde, la app reintenta cada pocos minutos.")}</p>
      </div>
      {sii.env === "cert" && <TestSet sii={sii} />}
    </section>
  );
}

/** SII certification: paste the Set de Pruebas, check what was read, issue + send it, and print the samples. */
function TestSet({ sii }: { sii: Sii }) {
  const tr = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [text, setText] = useState("");
  const [res, setRes] = useState<Awaited<ReturnType<typeof runTestSet>> | null>(null);
  const run = (dry: boolean) => start(async () => { setRes(await runTestSet(text, dry)); if (!dry) router.refresh(); });
  return (
    <div className="space-y-2 border-t border-stone-200 pt-4">
      <h3 className="font-semibold text-stone-900">{tr("Set de pruebas del SII (certificación)")}</h3>
      <p className="text-sm text-stone-600">{tr("Pega aquí todo el texto del archivo “Set Prueba BE” que entrega el SII. La app emite una boleta por caso, con la referencia SET / CASO-n, y las envía juntas.")}</p>
      <input type="file" accept=".txt,text/plain" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setText(new TextDecoder("windows-1252").decode(await f.arrayBuffer())); }} className="block text-sm" />
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} placeholder="SII SET DE PRUEBA DE BOLETA ELECTRONICA…" className="w-full rounded-xl border border-stone-300 p-3 font-mono text-xs" />
      <div className="flex flex-wrap items-center gap-2">
        <button disabled={pending || !text.trim()} onClick={() => run(true)} className="rounded-xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 disabled:opacity-60">{tr("Revisar casos")}</button>
        <button disabled={pending || !res?.cases || !res.ok} onClick={() => run(false)} className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{tr("Emitir y enviar al SII")}</button>
        {pending && <span className="text-sm text-stone-500">{tr("Trabajando…")}</span>}
      </div>
      {res && <p className={`text-sm ${res.ok ? "text-emerald-700" : "text-red-700"}`}>{tr(res.message)}</p>}
      {res?.cases && (
        <ul className="grid gap-2 text-sm sm:grid-cols-2">{res.cases.map((c) => (
          <li key={c.caso} className="rounded-xl bg-stone-50 p-2"><b>{c.caso}</b>{c.lines.map((l, i) => <div key={i} className="text-stone-700">{l}</div>)}</li>
        ))}</ul>
      )}
      {sii.testSet.length > 0 && (
        <table className="w-full text-sm">
          <thead><tr className="text-left text-stone-500"><th className="py-1">{tr("Caso")}</th><th>{tr("Folio")}</th><th>{tr("Total")}</th><th>{tr("Estado")}</th><th /></tr></thead>
          <tbody>{sii.testSet.map((b) => (
            <tr key={b.folio} className="border-t border-stone-100">
              <td className="py-1.5">{b.ref}</td><td>{b.folio}</td><td>${b.total.toLocaleString("es-CL")}</td>
              <td>{tr(STATUS[b.status] ?? b.status)}{b.trackid ? ` · ${tr("envío")} ${b.trackid}` : ""}{b.detail ? <div className="text-xs text-red-700">{b.detail}</div> : null}</td>
              <td className="text-right"><a href={`/imprimir/sii/${b.folio}`} target="_blank" className="text-xs text-red-700 underline">{tr("Ver impresa")}</a></td>
            </tr>
          ))}</tbody>
        </table>
      )}
    </div>
  );
}
