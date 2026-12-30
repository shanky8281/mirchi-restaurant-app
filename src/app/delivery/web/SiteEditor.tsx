"use client";

import { useT } from "@/components/Lang";
import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import type { SiteInfo, Promo } from "@/lib/site";
import { saveSite, type Result } from "./actions";

const field = "w-full rounded-xl border border-stone-300 bg-card px-3.5 py-2.5 text-base text-stone-900 placeholder:text-stone-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30";
const label = "mb-1.5 block text-sm font-semibold text-stone-700";

/** Shrinks a photo in the browser (max 1600 px, JPEG) before uploading it. */
async function shrink(file: File): Promise<Blob> {
  if (file.type === "image/gif") return file;
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return new Promise((ok) => canvas.toBlob((b) => ok(b ?? file), "image/jpeg", 0.85));
}

export function PhotoField({ value, onChange, aspect = "aspect-[16/9]", labelText }: { value: string; onChange: (url: string) => void; aspect?: string; labelText: string }) {
  const tr = useT();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const upload = async (file: File) => {
    setBusy(true); setError(null);
    try {
      const fd = new FormData();
      fd.append("file", new File([await shrink(file)], "foto.jpg", { type: file.type === "image/gif" ? "image/gif" : "image/jpeg" }));
      const r = await fetch("/api/site/upload", { method: "POST", body: fd });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "No se pudo subir la foto.");
      onChange(j.url);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div>
      <span className={label}>{labelText}</span>
      <button type="button" onClick={() => input.current?.click()}
        className={`relative grid w-full place-items-center overflow-hidden rounded-xl border-2 border-dashed border-stone-300 bg-stone-50 ${aspect} hover:border-brand`}>
        {value
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={value} alt="" className="absolute inset-0 h-full w-full object-cover" />
          : <span className="text-sm font-semibold text-stone-500">{busy ? tr("Subiendo…") : tr("＋ Subir foto")}</span>}
        {value && <span className="absolute bottom-2 right-2 rounded-lg bg-black/70 px-2.5 py-1 text-xs font-semibold text-white">{busy ? tr("Subiendo…") : tr("Cambiar foto")}</span>}
      </button>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
      <div className="mt-1 flex gap-3 text-xs">
        {value && <button type="button" onClick={() => onChange("")} className="font-semibold text-red-600">{tr("Quitar foto")}</button>}
        {error && <span className="text-red-600">{tr(error)}</span>}
      </div>
    </div>
  );
}

const EMPTY_PROMO: Promo = { title: "", text: "", image: "", button: "Pedir ahora", link: "/pedir" };

export function SiteEditor({ site, previewUrl, notify }: { site: SiteInfo; previewUrl: string; notify: (r: Result) => void }) {
  const tr = useT();
  const [s, setS] = useState<SiteInfo>(site);
  const [pending, start] = useTransition();
  const set = <K extends keyof SiteInfo>(k: K, v: SiteInfo[K]) => setS((x) => ({ ...x, [k]: v }));
  const setPromo = (i: number, p: Partial<Promo>) => set("promos", s.promos.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const move = (i: number, d: -1 | 1) => {
    const list = [...s.promos]; const j = i + d;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    set("promos", list);
  };

  return (
    <form onSubmit={(e) => { e.preventDefault(); start(async () => notify(await saveSite(s))); }} className="space-y-6 rounded-2xl border border-stone-200 bg-card p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-stone-900">{tr("Tu sitio web")}</h2>
          <p className="text-sm text-stone-500">{tr("Portada, promociones y datos del local.")}</p>
        </div>
        <a href={previewUrl} target="_blank" className="rounded-lg border border-stone-300 px-3 py-2 text-sm font-semibold text-stone-700">{tr("Ver sitio ↗")}</a>
      </div>

      <fieldset className="space-y-3">
        <legend className="mb-2 text-sm font-bold uppercase tracking-wide text-brand">{tr("Portada")}</legend>
        <PhotoField labelText={tr("Foto grande de portada")} value={s.heroImage} onChange={(v) => set("heroImage", v)} />
        <div><label htmlFor="htitle" className={label}>{tr("Título grande")}</label><input id="htitle" value={s.heroTitle} onChange={(e) => set("heroTitle", e.target.value)} className={field} /></div>
        <div><label htmlFor="stag" className={label}>{tr("Frase bajo el título")}</label><input id="stag" value={s.tagline} onChange={(e) => set("tagline", e.target.value)} className={field} /></div>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="mb-2 text-sm font-bold uppercase tracking-wide text-brand">{tr("Promociones")}</legend>
        {s.promos.map((p, i) => (
          <div key={i} className="grid gap-3 rounded-2xl border border-stone-200 p-3 sm:grid-cols-[220px_1fr]">
            <PhotoField labelText={tr("Foto")} aspect="aspect-[16/10]" value={p.image} onChange={(v) => setPromo(i, { image: v })} />
            <div className="space-y-2">
              <input aria-label={tr("Título de la promoción")} placeholder={tr("Título (ej: 2x1 en curries los martes)")} value={p.title} onChange={(e) => setPromo(i, { title: e.target.value })} className={`${field} font-semibold`} />
              <textarea aria-label={tr("Texto de la promoción")} rows={2} placeholder={tr("Texto corto")} value={p.text} onChange={(e) => setPromo(i, { text: e.target.value })} className={field} />
              <div className="grid grid-cols-2 gap-2">
                <input aria-label={tr("Texto del botón")} placeholder={tr("Botón (ej: Pedir ahora)")} value={p.button} onChange={(e) => setPromo(i, { button: e.target.value })} className={field} />
                <select aria-label={tr("El botón lleva a")} value={p.link} onChange={(e) => setPromo(i, { link: e.target.value })} className={field}>
                  <option value="/pedir">{tr("Pedir online")}</option>
                  <option value="/carta">{tr("La carta")}</option>
                  <option value="/#local">{tr("Local y horario")}</option>
                </select>
              </div>
              <div className="flex gap-2 text-sm">
                <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="rounded-lg border border-stone-300 px-2.5 py-1 disabled:opacity-30">↑</button>
                <button type="button" onClick={() => move(i, 1)} disabled={i === s.promos.length - 1} className="rounded-lg border border-stone-300 px-2.5 py-1 disabled:opacity-30">↓</button>
                <button type="button" onClick={() => set("promos", s.promos.filter((_, j) => j !== i))} className="ml-auto font-semibold text-red-600">{tr("Eliminar promoción")}</button>
              </div>
            </div>
          </div>
        ))}
        <button type="button" onClick={() => set("promos", [...s.promos, { ...EMPTY_PROMO }])} className="w-full rounded-xl border-2 border-dashed border-stone-300 py-3 font-semibold text-stone-600 hover:border-brand hover:text-red-600">{tr("＋ Agregar promoción")}</button>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="mb-2 text-sm font-bold uppercase tracking-wide text-brand">{tr("El local")}</legend>
        <div><label htmlFor="sabout" className={label}>{tr("Sobre nosotros")}{" "}<span className="font-normal text-stone-400">{tr("(opcional)")}</span></label><textarea id="sabout" rows={3} value={s.about} onChange={(e) => set("about", e.target.value)} className={field} /></div>
        <div><label htmlFor="addr" className={label}>{tr("Dirección")}</label><input id="addr" value={s.address} onChange={(e) => set("address", e.target.value)} placeholder={tr("Ej: Av. Providencia 1234, Providencia")} className={field} /></div>
        {s.hoursAuto
          ? <div><p className={label}>{tr("Horario")}</p><p className="whitespace-pre-line text-sm text-stone-600">{s.hours}</p><Link href="/horario" className="mt-1 inline-block text-sm font-semibold text-brand underline">{tr("Cambiar en Horario")}</Link></div>
          : <div><label htmlFor="shours" className={label}>{tr("Horario")}</label><textarea id="shours" rows={3} value={s.hours} onChange={(e) => set("hours", e.target.value)} placeholder={tr("Lun a Vie: 12:00 a 22:00\nSáb y Dom: 13:00 a 23:00")} className={field} /></div>}
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label htmlFor="sphone" className={label}>{tr("Teléfono")}</label><input id="sphone" type="tel" value={s.phone} onChange={(e) => set("phone", e.target.value)} className={field} /></div>
          <div><label htmlFor="swa" className={label}>{tr("WhatsApp")}</label><input id="swa" type="tel" value={s.whatsapp} onChange={(e) => set("whatsapp", e.target.value)} placeholder="+56 9…" className={field} /></div>
          <div><label htmlFor="sig" className={label}>{tr("Instagram")}</label><input id="sig" value={s.instagram} onChange={(e) => set("instagram", e.target.value)} placeholder={tr("@casaaji")} className={field} /></div>
          <div><label htmlFor="sfb" className={label}>{tr("Facebook")}</label><input id="sfb" value={s.facebook} onChange={(e) => set("facebook", e.target.value)} placeholder={tr("casaaji")} className={field} /></div>
          <div><label htmlFor="stt" className={label}>{tr("TikTok")}</label><input id="stt" value={s.tiktok} onChange={(e) => set("tiktok", e.target.value)} placeholder={tr("@casaaji")} className={field} /></div>
        </div>
      </fieldset>

      <button disabled={pending} className="rounded-xl bg-brand px-6 py-3 font-semibold text-black disabled:opacity-60">{pending ? tr("Guardando…") : tr("Guardar sitio web")}</button>
    </form>
  );
}
