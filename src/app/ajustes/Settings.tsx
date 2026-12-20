"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PrintSettings } from "@/components/print";
import { setSoundPref, useSoundPrefs } from "@/components/sound";
import { BUILTIN_SOUNDS, SOUND_EVENTS, playSound } from "@/lib/sounds";
import { saveBillSettings, saveSoundMap, deleteCustomSound, saveSii } from "../dashboard-actions";

type Sii = { enabled: boolean; auto: boolean; rut: string; hasKey: boolean };
type Props = { reviewUrl: string | null; footer: string | null; soundMap: Record<string, string>; custom: { id: string; name: string }[]; sii: Sii };
const box = "rounded-2xl border border-stone-200 bg-white p-5 shadow-sm";

export function Settings(props: Props | { device: true }) {
  if ("device" in props) return (
    <div className="mx-auto max-w-xl space-y-5">
      <h1 className="text-2xl font-bold text-stone-900">Ajustes</h1>
      <section className={box}><h2 className="mb-3 font-semibold text-stone-900">🖨️ Impresión en este equipo</h2><PrintSettings /></section>
    </div>
  );
  const { reviewUrl, footer, soundMap, custom, sii } = props;
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <h1 className="text-2xl font-bold text-stone-900">Ajustes</h1>
      <SiiForm sii={sii} />
      <Sounds soundMap={soundMap} custom={custom} />
      <div className="grid gap-5 lg:grid-cols-2">
        <section className={box}><h2 className="mb-3 font-semibold text-stone-900">🖨️ Impresión en este equipo</h2><PrintSettings /></section>
        <BillForm reviewUrl={reviewUrl} footer={footer} />
      </div>
    </div>
  );
}

function Sounds({ soundMap, custom }: { soundMap: Record<string, string>; custom: Props["custom"] }) {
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
    start(async () => { await saveSoundMap(next); setMsg("Guardado ✓"); setTimeout(() => setMsg(null), 1500); });
  };
  const upload = async (f: File) => {
    setUploading(true); setMsg(null);
    const fd = new FormData(); fd.append("file", f);
    const res = await fetch("/api/sound/upload", { method: "POST", body: fd }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setUploading(false);
    if (!res?.ok) return setMsg(data?.error ?? "No se pudo subir el sonido.");
    setMsg(`“${data.name}” agregado ✓`); router.refresh();
  };
  const options = [...BUILTIN_SOUNDS.map((s) => [s.key, s.name]), ...custom.map((c) => [`custom:${c.id}`, `🎵 ${c.name}`])];
  return (
    <section className={box}>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="mr-auto font-semibold text-stone-900">🔔 Sonidos</h2>
        {msg && <span className="text-sm text-stone-600">{msg}</span>}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-4 rounded-xl bg-stone-50 p-3">
        <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-stone-800">
          <input type="checkbox" checked={prefs.on} onChange={(e) => setSoundPref("on", e.target.checked)} className="h-5 w-5 accent-red-600" />
          Sonido activado en este equipo
        </label>
        <label className="flex items-center gap-2 text-sm text-stone-700">Volumen
          <input type="range" min={0.1} max={1} step={0.1} value={prefs.volume} onChange={(e) => setSoundPref("volume", Number(e.target.value))} className="accent-red-600" />
        </label>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-stone-700">
          <input type="checkbox" checked={prefs.repeat} onChange={(e) => setSoundPref("repeat", e.target.checked)} className="h-5 w-5 accent-red-600" />
          Repetir el sonido de pedido nuevo hasta aceptarlo
        </label>
        <span className="text-xs text-stone-500">Actívalo en cada equipo que deba sonar (caja, cocina…). Deja la app abierta.</span>
      </div>

      <ul className="mt-4 divide-y divide-stone-100">
        {SOUND_EVENTS.map((e) => (
          <li key={e.key} className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_260px_auto] sm:items-center">
            <div><p className="font-semibold text-stone-900">{e.name}</p><p className="text-xs text-stone-500">{e.text}</p></div>
            <select value={map[e.key] ?? e.def} disabled={pending} onChange={(ev) => change(e.key, ev.target.value)} className="rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm">
              <option value="none">Sin sonido</option>
              {options.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
            </select>
            <button type="button" onClick={() => playSound(map[e.key], prefs.volume)} disabled={(map[e.key] ?? "none") === "none"}
              className="rounded-xl border border-stone-300 px-3 py-2.5 text-sm font-semibold text-stone-700 disabled:opacity-40">▶ Probar</button>
          </li>
        ))}
      </ul>

      <div className="mt-4 rounded-xl border border-dashed border-stone-300 p-4">
        <p className="font-semibold text-stone-900">Tus sonidos</p>
        <p className="text-xs text-stone-500">Sube un MP3, WAV, OGG o M4A corto (máx. 1,5 MB), por ejemplo una grabación del aviso de Uber Eats, Rappi o PedidosYa, y elígelo arriba.</p>
        <ul className="mt-2 flex flex-wrap gap-2">
          {custom.map((c) => (
            <li key={c.id} className="flex items-center gap-1 rounded-full border border-stone-200 bg-white py-1 pl-3 pr-1 text-sm">
              <button type="button" onClick={() => playSound(`custom:${c.id}`, prefs.volume)}>▶ {c.name}</button>
              <button type="button" aria-label={`Eliminar ${c.name}`} onClick={() => { if (confirm(`¿Eliminar “${c.name}”?`)) start(async () => { await deleteCustomSound(c.id); router.refresh(); }); }}
                className="grid h-6 w-6 place-items-center rounded-full text-stone-400 hover:bg-red-50 hover:text-red-600">✕</button>
            </li>
          ))}
        </ul>
        <input ref={file} type="file" accept="audio/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ""; }} />
        <button type="button" disabled={uploading} onClick={() => file.current?.click()} className="mt-3 rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">
          {uploading ? "Subiendo…" : "+ Subir sonido"}
        </button>
      </div>
    </section>
  );
}

function BillForm({ reviewUrl, footer }: { reviewUrl: string | null; footer: string | null }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <form action={(fd) => start(async () => { setMsg(null); try { await saveBillSettings(fd); setMsg("Guardado ✓"); } catch (e) { setMsg((e as Error).message); } })} className={`${box} space-y-3`}>
      <h2 className="font-semibold text-stone-900">🧾 Cuenta impresa</h2>
      <label className="block text-sm font-medium text-stone-700">Link de reseñas de Google (para el código QR)
        <input name="bill_review_url" defaultValue={reviewUrl ?? ""} placeholder="https://g.page/r/…/review" className="mt-1 w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5" />
        <span className="mt-1 block text-xs text-stone-500">En tu Perfil de Empresa de Google: “Pedir reseñas” → copiar link.</span>
      </label>
      <label className="block text-sm font-medium text-stone-700">Mensaje al final
        <input name="bill_footer" defaultValue={footer ?? ""} placeholder="¡Gracias por tu visita!" className="mt-1 w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5" />
      </label>
      <div className="flex items-center gap-3">
        <button disabled={pending} className="rounded-xl bg-red-600 px-5 py-2.5 font-semibold text-white disabled:opacity-60">Guardar</button>
        {msg && <span className="text-sm text-stone-600">{msg}</span>}
      </div>
    </form>
  );
}

function SiiForm({ sii }: { sii: Sii }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; message: string } | null>(null);
  const submit = (fd: FormData) => start(async () => { setMsg(null); setMsg(await saveSii(fd)); });
  return (
    <form action={submit} className={`${box} space-y-3`}>
      <h2 className="font-semibold text-stone-900">🧾 Boletas SII (LibreDTE)</h2>
      <p className="text-sm text-stone-600">La app emite la boleta electrónica al cerrar la cuenta, usando tu cuenta de <b>LibreDTE</b>. En LibreDTE deben estar tu empresa, el certificado digital y los folios (CAF) de boleta electrónica.</p>
      <label className="flex items-center gap-2 text-sm font-semibold text-stone-800"><input type="checkbox" name="enabled" defaultChecked={sii.enabled} className="h-5 w-5 accent-red-600" /> Activar boletas SII</label>
      <label className="flex items-center gap-2 text-sm text-stone-700"><input type="checkbox" name="auto" defaultChecked={sii.auto} className="h-5 w-5 accent-red-600" /> Marcar “Emitir boleta” por defecto al cerrar una cuenta</label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium text-stone-700">RUT de la empresa
          <input name="rut" defaultValue={sii.rut} placeholder="76.123.456-7" className="mt-1 w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5" />
        </label>
        <label className="block text-sm font-medium text-stone-700">Llave de API de LibreDTE
          <input name="key" type="password" autoComplete="new-password" placeholder={sii.hasKey ? "Guardada (déjala vacía para mantenerla)" : "API key o hash de tu perfil"} className="mt-1 w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5" />
          <span className="mt-1 block text-xs text-stone-500">En LibreDTE: tu perfil → API (copia la “API key” o el “hash”).</span>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button disabled={pending} className="rounded-xl bg-red-600 px-5 py-2.5 font-semibold text-white disabled:opacity-60">Guardar</button>
        <button disabled={pending} name="test" value="1" className="rounded-xl border border-stone-300 px-4 py-2.5 font-semibold text-stone-700 disabled:opacity-60">Guardar y probar conexión</button>
        {msg && <span className={`text-sm ${msg.ok ? "text-emerald-700" : "text-red-700"}`}>{msg.message}</span>}
      </div>
    </form>
  );
}
