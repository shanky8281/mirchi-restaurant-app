"use client";
import { useT } from "@/components/Lang";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Campaign, CampaignInput, SegmentKey } from "@/lib/marketing";
import { saveCampaignAction, audienceSizeAction, startCampaignAction, sendTestAction, deleteCampaignAction, submitTemplateAction, refreshTemplateAction } from "../actions";
import { btn, box, CHANNEL } from "../ui";

type Segment = { key: SegmentKey; label: string; help: string; days?: number };
const input = "w-full rounded-xl border border-stone-300 bg-card px-3 py-2.5 text-sm";
const label = "block text-sm font-medium text-stone-700";

/** Same rule as the server: "{nombre}" becomes the first name, or disappears when there is none. */
const personalize = (t: string, name: string) => (name ? t.replace(/\{nombre\}/gi, name) : t.replace(/\s*\{nombre\}/gi, ""));

export function CampaignEditor({ campaign, segments, emailReady, waReady, testEmail, brandName }:
  { campaign: Campaign; segments: Segment[]; emailReady: boolean; waReady: boolean; testEmail: string; brandName: string }) {
  const tr = useT();
  const router = useRouter();
  const [id, setId] = useState(campaign.id || null);
  const [f, setF] = useState<CampaignInput>({
    name: campaign.name, channel: campaign.channel, audience: campaign.audience, subject: campaign.subject,
    body: campaign.body, button_text: campaign.button_text, button_url: campaign.button_url,
  });
  const [size, setSize] = useState<number | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [test, setTest] = useState(testEmail);
  const [pending, start] = useTransition();
  const email = f.channel === "email";
  const set = <K extends keyof CampaignInput>(k: K, v: CampaignInput[K]) => { setF((x) => ({ ...x, [k]: v })); setConfirm(false); };

  useEffect(() => {
    let live = true;
    audienceSizeAction(f.audience, f.channel).then((n) => { if (live) setSize(n); });
    return () => { live = false; };
  }, [f.audience, f.channel]);

  const save = async () => {
    const r = await saveCampaignAction(id, f);
    if (!r.ok) { setMsg({ ok: false, text: r.error }); return null; }
    if (!id && r.id) { setId(r.id); window.history.replaceState(null, "", `/marketing/${r.id}`); }
    return r.id ?? id;
  };
  const onSave = () => start(async () => { if (await save()) setMsg({ ok: true, text: tr("Borrador guardado.") }); });
  const onTest = () => start(async () => {
    const r = await sendTestAction(f, test);
    setMsg(r.ok ? { ok: true, text: tr("Prueba enviada a {0}.", test) } : { ok: false, text: r.error });
  });
  const onSend = () => start(async () => {
    const saved = await save();
    if (!saved) return;
    const r = await startCampaignAction(saved);
    if (!r.ok) { setMsg({ ok: false, text: r.error }); return; }
    router.push(`/marketing/${saved}`);
    router.refresh();
  });
  // WhatsApp API: the message goes to Meta for approval before it can be sent
  const waApi = !email && waReady;
  const changed = f.channel !== campaign.channel || f.body !== campaign.body || f.button_text !== campaign.button_text || f.button_url !== campaign.button_url;
  const waStatus = changed ? null : campaign.wa_status;
  const onSubmit = () => start(async () => {
    const saved = await save();
    if (!saved) return;
    const r = await submitTemplateAction(saved);
    setMsg(r.ok ? { ok: true, text: tr("Enviado a Meta. La revisión toma de minutos a unas horas: vuelve y presiona “Revisar estado”.") } : { ok: false, text: r.error });
    router.replace(`/marketing/${saved}`);
    router.refresh();
  });
  const onRefresh = () => start(async () => {
    const r = await refreshTemplateAction(campaign.id);
    if (!r.ok) setMsg({ ok: false, text: r.error });
    router.refresh();
  });
  const onDelete = () => start(async () => {
    if (id) await deleteCampaignAction(id);
    router.push("/marketing");
  });

  const seg = segments.find((s) => s.key === f.audience.segment) ?? segments[0];
  const preview = personalize(f.body, "Camila");
  const canSend = (email ? emailReady : !waApi || waStatus === "APPROVED") && !!size;

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Link href="/marketing" className="text-sm text-stone-500 hover:underline">{tr("← Marketing")}</Link>
          <h1 className="text-2xl font-bold text-stone-900">{CHANNEL[f.channel].icon} {id ? tr("Editar campaña") : tr("Nueva campaña de {0}", tr(CHANNEL[f.channel].label))}</h1>
        </div>
        {id && <button onClick={onDelete} disabled={pending} className={`${btn} border border-stone-300 bg-card text-stone-600 hover:bg-stone-50`}>{tr("Borrar borrador")}</button>}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <div className="space-y-4">
          <section className={`${box} space-y-3`}>
            <label className={label}>{tr("Nombre (solo lo ves tú)")}
              <input value={f.name} onChange={(e) => set("name", e.target.value)} className={`${input} mt-1`} placeholder={tr("Ej: Cupón 20% clientes que no vuelven")} />
            </label>
            <div>
              <span className={label}>{tr("¿A quién?")}</span>
              <div className="mt-1 grid gap-2 sm:grid-cols-2">
                {segments.map((s) => (
                  <button key={s.key} type="button" onClick={() => set("audience", s.key === "inactive" ? { segment: s.key, days: f.audience.days ?? s.days } : { segment: s.key })}
                    className={`rounded-xl border p-3 text-left text-sm transition ${f.audience.segment === s.key ? "border-brand bg-brand/10 text-brand ring-1 ring-brand" : "border-stone-200 hover:bg-stone-50"}`}>
                    <div className="font-semibold text-stone-900">{tr(s.label)}</div>
                    <div className="text-xs text-stone-500">{tr(s.help)}</div>
                  </button>
                ))}
              </div>
              {seg.key === "inactive" && (
                <label className="mt-2 flex items-center gap-2 text-sm text-stone-700">{tr("Sin pedir hace más de")}
                  <input type="number" min={1} value={f.audience.days ?? 60} onChange={(e) => set("audience", { segment: "inactive", days: Number(e.target.value) || 1 })}
                    className="w-20 rounded-lg border border-stone-300 px-2 py-1" />{" "}{tr("días")}
                </label>
              )}
              <p className="mt-2 text-sm text-stone-600">
                {size == null ? tr("Contando…") : <><b>{size}</b>{" "}{tr("clientes recibirán esta campaña{0}. Los que se dieron de baja no se cuentan.", email ? " " + tr("(con correo válido)") : " " + tr("(con celular)"))}</>}
              </p>
            </div>
          </section>

          <section className={`${box} space-y-3`}>
            {email && (
              <label className={label}>{tr("Asunto")}
                <input value={f.subject} onChange={(e) => set("subject", e.target.value)} className={`${input} mt-1`} placeholder={tr("Ej: {nombre}, te regalamos 20% 🎁")} />
              </label>
            )}
            <label className={label}>{tr("Mensaje")}
              <textarea value={f.body} onChange={(e) => set("body", e.target.value)} rows={email ? 9 : 6} className={`${input} mt-1 font-normal`} />
              <span className="mt-1 block text-xs font-normal text-stone-500">
                {tr("Escribe")}{" "}<code className="rounded bg-stone-100 px-1">{tr("{nombre}")}</code>{" "}{tr("y se cambia por el nombre de cada cliente. {0}", email ? tr("Deja una línea en blanco entre párrafos.") : "")}
              </span>
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              {(email || waApi) && (
                <label className={label}>{tr("Texto del botón{0}", waApi ? " " + tr("(máx. 25 letras)") : "")}
                  <input value={f.button_text} onChange={(e) => set("button_text", e.target.value)} className={`${input} mt-1`} placeholder={tr("Pedir ahora")} />
                </label>
              )}
              <label className={`${label} ${email || waApi ? "" : "sm:col-span-2"}`}>{email || waApi ? tr("Enlace del botón (opcional)") : tr("Enlace al final del mensaje (opcional)")}
                <input value={f.button_url} onChange={(e) => set("button_url", e.target.value)} className={`${input} mt-1`} placeholder="https://…" />
              </label>
            </div>
          </section>

          {msg && <p className={`rounded-xl border p-3 text-sm ${msg.ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800"}`}>{tr(msg.text)}</p>}
          {email && !emailReady && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
              {tr("Para enviar correos falta configurar Brevo en")}{" "}<Link href="/marketing" className="underline">{tr("Marketing → Configuración")}</Link>{tr(". Puedes guardar el borrador mientras tanto.")}
            </p>
          )}

          {waApi && (
            <div className={`rounded-xl border p-3 text-sm ${waStatus === "APPROVED" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : waStatus === "REJECTED" ? "border-red-200 bg-red-50 text-red-800" : "border-stone-200 bg-card text-stone-700"}`}>
              {!waStatus && <span>{tr("WhatsApp pide aprobar cada mensaje de marketing antes de enviarlo. Cuando esté listo, mándalo a revisión.")}</span>}
              {waStatus === "APPROVED" && <span>{tr("✅ Meta aprobó el mensaje. Ya puedes enviarlo.")}</span>}
              {waStatus === "REJECTED" && <span>{tr("Meta rechazó el mensaje{0}. Cámbialo y mándalo de nuevo.", campaign.wa_reason ? ` (${campaign.wa_reason})` : "")}</span>}
              {waStatus && !["APPROVED", "REJECTED"].includes(waStatus) && <span>{tr("⏳ En revisión por Meta ({0}).", waStatus)}</span>}
              <span className="ml-2 inline-flex gap-2 align-middle">
                {(!waStatus || waStatus === "REJECTED") && <button onClick={onSubmit} disabled={pending} className={`${btn} bg-emerald-600 py-1.5 text-white hover:bg-emerald-500`}>{tr("Enviar a aprobación de Meta")}</button>}
                {waStatus && waStatus !== "APPROVED" && waStatus !== "REJECTED" && <button onClick={onRefresh} disabled={pending} className={`${btn} border border-stone-300 bg-card py-1.5 text-stone-700`}>{tr("Revisar estado")}</button>}
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button onClick={onSave} disabled={pending} className={`${btn} border border-stone-300 bg-card text-stone-700 hover:bg-stone-50`}>{tr("Guardar borrador")}</button>
            {email && emailReady && (
              <span className="flex items-center gap-2">
                <input value={test} onChange={(e) => setTest(e.target.value)} placeholder={tr("tu@correo.cl")} className="w-48 rounded-xl border border-stone-300 px-3 py-2.5 text-sm" />
                <button onClick={onTest} disabled={pending || !test} className={`${btn} border border-stone-300 bg-card text-stone-700 hover:bg-stone-50`}>{tr("Enviarme una prueba")}</button>
              </span>
            )}
            <span className="flex-1" />
            {!confirm ? (
              <button onClick={() => setConfirm(true)} disabled={pending || !canSend} className={`${btn} ${email ? "bg-brand hover:bg-brand-dark" : "bg-emerald-600 hover:bg-emerald-500"} text-black`}>
                {tr("{0} a {1} clientes", email || waApi ? tr("Enviar") : tr("Preparar envío"), size ?? "…")}
              </button>
            ) : (
              <span className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 p-1.5 pl-3 text-sm text-amber-900">
                {email ? tr("¿Enviar ahora a {0} clientes? No se puede deshacer.", size) : waApi ? tr("¿Enviar ahora a {0} clientes? Meta cobra cada mensaje.", size) : tr("Se prepara la lista de {0} clientes.", size)}
                <button onClick={onSend} disabled={pending} className={`${btn} bg-stone-900 py-2 text-black`}>{pending ? "…" : tr("Sí, seguir")}</button>
                <button onClick={() => setConfirm(false)} className={`${btn} py-2 text-stone-600`}>{tr("No")}</button>
              </span>
            )}
          </div>
        </div>

        <aside className="space-y-2 lg:sticky lg:top-4 lg:self-start">
          <p className="text-xs font-semibold uppercase text-stone-500">{tr("Vista previa (cliente “Camila”)")}</p>
          {email ? (
            <div className="paper overflow-hidden rounded-2xl border border-stone-200 bg-stone-100">
              <div className="border-b border-stone-200 bg-card px-4 py-2 text-sm">
                <div className="text-stone-500">{tr("De: {0}", brandName)}</div>
                <div className="font-semibold text-stone-900">{personalize(f.subject, "Camila") || tr("(sin asunto)")}</div>
              </div>
              <div className="p-3">
                <div className="overflow-hidden rounded-xl bg-card">
                  <div className="bg-black py-3 text-center text-sm font-bold text-white">{brandName}</div>
                  <div className="space-y-3 p-4 text-sm leading-relaxed text-stone-800">
                    {preview.trim().split(/\n{2,}/).map((p, i) => <p key={i} className="whitespace-pre-line">{p}</p>)}
                    {f.button_text && f.button_url && <p className="pt-2 text-center"><span className="inline-block rounded-xl bg-red-600 px-5 py-2.5 font-bold text-white">{f.button_text}</span></p>}
                  </div>
                  <p className="px-4 pb-4 text-center text-[11px] text-stone-400">{tr("No quiero recibir más correos")}</p>
                </div>
              </div>
            </div>
          ) : (
            <div className="paper rounded-2xl bg-[#e5ddd5] p-4 shadow-sm">
              <div className="ml-auto max-w-[85%] rounded-xl rounded-tr-sm bg-[#d9fdd3] px-3 py-2 text-sm text-stone-900 shadow">
                <p className="whitespace-pre-line">{preview.trim()}{!waApi && f.button_url && !preview.includes(f.button_url) ? `\n\n${f.button_url}` : ""}</p>
                {waApi && f.button_url && <p className="mt-2 border-t border-black/10 pt-2 text-center font-semibold text-sky-700">↗ {f.button_text || "Pedir ahora"}</p>}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
