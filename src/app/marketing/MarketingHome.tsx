"use client";
import { useT } from "@/components/Lang";
import Link from "next/link";
import { useState, useTransition } from "react";
import type { Campaign, SegmentKey } from "@/lib/marketing";
import { saveEmailConfigAction, saveWhatsappConfigAction } from "./actions";
import { audienceText, btn, box, CHANNEL, STATUS } from "./ui";

type Counts = { segments: Record<string, { email: number; whatsapp: number }>; total: number; optedOut: number };
type Segment = { key: SegmentKey; label: string; help: string; days?: number };
export type EmailSettings = { hasKey: boolean; fromEmail: string; fromName: string; testEmail: string };
export type WhatsappSettings = { hasToken: boolean; phoneId: string; wabaId: string };

const date = (loc: string, s: string | null) => (s ? new Date(s).toLocaleString(loc, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");

export function MarketingHome({ campaigns, counts, segments, email, whatsapp }: { campaigns: Campaign[]; counts: Counts; segments: Segment[]; email: EmailSettings; whatsapp: WhatsappSettings }) {
  const tr = useT();
  const [tab, setTab] = useState<"campanas" | "audiencias" | "config">("campanas");
  const tabs = [["campanas", tr("Campañas")], ["audiencias", tr("Audiencias")], ["config", tr("Configuración")]] as const;
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-stone-900">{tr("Marketing")}</h1>
        <div className="flex gap-2">
          <Link href="/marketing/nueva?canal=email" className={`${btn} bg-brand text-black hover:bg-brand-dark`}>{tr("✉️ Nueva campaña de email")}</Link>
          <Link href="/marketing/nueva?canal=whatsapp" className={`${btn} bg-emerald-600 text-white hover:bg-emerald-500`}>{tr("💬 Nueva de WhatsApp")}</Link>
        </div>
      </div>
      <div className="flex gap-1 border-b border-stone-200">
        {tabs.map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-semibold ${tab === k ? "border-brand text-stone-900" : "border-transparent text-stone-500 hover:text-stone-800"}`}>
            {tr(label)}
          </button>
        ))}
        <Link href="/marketing/anuncios" className="-mb-px border-b-2 border-transparent px-4 py-2 text-sm font-semibold text-stone-500 hover:text-stone-800">{tr("Anuncios")}</Link>
      </div>
      {tab === "campanas" && <Campaigns campaigns={campaigns} />}
      {tab === "audiencias" && <Audiences counts={counts} segments={segments} />}
      {tab === "config" && <EmailConfig email={email} whatsapp={whatsapp} />}
    </div>
  );
}

function Campaigns({ campaigns }: { campaigns: Campaign[] }) {
  const tr = useT();
  if (!campaigns.length) return (
    <div className={`${box} text-center text-stone-600`}>
      <p className="text-lg font-semibold text-stone-900">{tr("Todavía no hay campañas")}</p>
      <p className="mt-1 text-sm">{tr("Envía una promoción por correo o WhatsApp a tus clientes. Por ejemplo: un cupón de descuento para los que no vuelven hace 2 meses.")}</p>
    </div>
  );
  return (
    <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-card shadow-sm">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-stone-200 bg-stone-50 text-xs uppercase text-stone-500">
          <tr><th className="px-3 py-2">{tr("Campaña")}</th><th className="px-3 py-2">{tr("Audiencia")}</th><th className="px-3 py-2">{tr("Estado")}</th>
            <th className="px-3 py-2 text-right">{tr("Enviados")}</th><th className="px-3 py-2 text-right" title={tr("Clientes de la campaña que pidieron después de recibirla")}>{tr("Pidieron después")}</th><th className="px-3 py-2">{tr("Fecha")}</th></tr>
        </thead>
        <tbody className="divide-y divide-stone-100">
          {campaigns.map((c) => (
            <tr key={c.id} className="hover:bg-stone-50">
              <td className="px-3 py-2">
                <Link href={`/marketing/${c.id}`} className="font-medium text-stone-900 hover:underline">{CHANNEL[c.channel].icon} {c.name}</Link>
                {c.subject && <div className="truncate text-xs text-stone-500 max-w-xs">{c.subject}</div>}
              </td>
              <td className="px-3 py-2 text-stone-600">{audienceText(c.audience)}</td>
              <td className="px-3 py-2"><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS[c.status].cls}`}>{tr(STATUS[c.status].label)}</span></td>
              <td className="px-3 py-2 text-right tabular-nums">{c.recipients ? `${c.sent} / ${c.recipients}` : "—"}{c.failed ? <span className="text-red-600">{" "}{tr("({0} con error)", c.failed)}</span> : null}</td>
              <td className="px-3 py-2 text-right tabular-nums">{c.status === "draft" ? "—" : c.orders_after}</td>
              <td className="px-3 py-2 whitespace-nowrap text-stone-600">{date(tr.locale, c.sent_at ?? c.created_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Audiences({ counts, segments }: { counts: Counts; segments: Segment[] }) {
  const tr = useT();
  return (
    <div className="space-y-3">
      <p className="text-sm text-stone-500">
        {tr("{0} clientes en total. {1} Los números cuentan solo clientes con un correo válido o un celular que sirve para WhatsApp.", counts.total, counts.optedOut ? tr("{0} pidieron no recibir promociones y nunca se les envía nada.", counts.optedOut) : tr("Nadie se ha dado de baja todavía."))}
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {segments.map((s) => (
          <div key={s.key} className={box}>
            <h3 className="font-semibold text-stone-900">{s.key === "inactive" ? tr("Sin pedir hace {0}+ días", s.days) : tr(s.label)}</h3>
            <p className="mt-1 text-sm text-stone-500">{tr(s.help)}</p>
            <div className="mt-3 flex gap-4 text-sm">
              <span>✉️ <b className="tabular-nums">{counts.segments[s.key]?.email ?? 0}</b></span>
              <span>💬 <b className="tabular-nums">{counts.segments[s.key]?.whatsapp ?? 0}</b></span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function EmailConfig({ email, whatsapp }: { email: EmailSettings; whatsapp: WhatsappSettings }) {
  const tr = useT();
  const [apiKey, setKey] = useState("");
  const [fromEmail, setFrom] = useState(email.fromEmail);
  const [fromName, setName] = useState(email.fromName);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const input = "w-full rounded-xl border border-stone-300 bg-card px-3 py-2.5 text-sm";
  const save = () => start(async () => {
    const r = await saveEmailConfigAction({ apiKey, fromEmail, fromName });
    setMsg(r.ok ? { ok: true, text: tr("Guardado.") } : { ok: false, text: r.error });
    if (r.ok) setKey("");
  });
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className={box}>
        <h2 className="font-semibold text-stone-900">{tr("✉️ Envío de correos (Brevo)")}</h2>
        <p className="mt-1 text-sm text-stone-500">
          {tr("Los correos salen por Brevo (gratis hasta 300 por día). En Brevo: crea la cuenta, agrega tu dominio en")}{" "}<i>{tr("Remitentes y dominios")}</i>{" "}{tr("y copia la clave en")}{" "}<i>{tr("SMTP y API → Claves API")}</i>.
        </p>
        <div className="mt-4 space-y-3">
          <label className="block text-sm font-medium text-stone-700">{tr("Clave API de Brevo")}
            <input type="password" value={apiKey} onChange={(e) => setKey(e.target.value)} className={`${input} mt-1`}
              placeholder={email.hasKey ? tr("Guardada (escribe otra para cambiarla)") : tr("xkeysib-…")} autoComplete="off" />
          </label>
          <label className="block text-sm font-medium text-stone-700">{tr("Correo remitente")}
            <input value={fromEmail} onChange={(e) => setFrom(e.target.value)} className={`${input} mt-1`} placeholder={tr("hola@tudominio.cl")} />
          </label>
          <label className="block text-sm font-medium text-stone-700">{tr("Nombre remitente")}
            <input value={fromName} onChange={(e) => setName(e.target.value)} className={`${input} mt-1`} />
          </label>
          <div className="flex items-center gap-3">
            <button onClick={save} disabled={pending} className={`${btn} bg-stone-900 text-black hover:bg-stone-800`}>{pending ? tr("Guardando…") : tr("Guardar")}</button>
            {msg && <span className={`text-sm ${msg.ok ? "text-emerald-700" : "text-red-700"}`}>{tr(msg.text)}</span>}
          </div>
        </div>
      </section>
      <div className="space-y-4">
        <WhatsappConfig whatsapp={whatsapp} />
        <section className={box}>
          <h2 className="font-semibold text-stone-900">{tr("🔕 Bajas")}</h2>
          <p className="mt-1 text-sm text-stone-500">
            {tr("Cada correo trae un enlace “No quiero recibir más correos”. Quien lo usa queda marcado y no recibe más campañas, ni por correo ni por WhatsApp.")}
          </p>
        </section>
      </div>
    </div>
  );
}

function WhatsappConfig({ whatsapp }: { whatsapp: WhatsappSettings }) {
  const tr = useT();
  const [token, setToken] = useState("");
  const [phoneId, setPhone] = useState(whatsapp.phoneId);
  const [wabaId, setWaba] = useState(whatsapp.wabaId);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const input = "w-full rounded-xl border border-stone-300 bg-card px-3 py-2.5 text-sm";
  const ready = whatsapp.hasToken && !!whatsapp.phoneId && !!whatsapp.wabaId;
  const save = () => start(async () => {
    const r = await saveWhatsappConfigAction({ token, phoneId, wabaId });
    setMsg(r.ok ? { ok: true, text: tr("Guardado.") } : { ok: false, text: r.error });
    if (r.ok) setToken("");
  });
  return (
    <section className={box}>
      <h2 className="font-semibold text-stone-900">{tr("💬 WhatsApp Business (Meta)")}</h2>
      <p className="mt-1 text-sm text-stone-500">
        {tr("{0} Los datos están en Meta for Developers → tu app → WhatsApp → Configuración de la API. Usa un token permanente de usuario del sistema. Meta cobra cerca de $78 por mensaje de marketing en Chile.", ready ? tr("Conectado. Cada campaña se manda primero a Meta para aprobar el mensaje (minutos a horas) y después se envía a todos de una vez.")
          : tr("Mientras no esté conectado, las campañas de WhatsApp se envían una por una desde el celular del local."))}
      </p>
      <div className="mt-4 space-y-3">
        <label className="block text-sm font-medium text-stone-700">{tr("Token de acceso")}
          <input type="password" value={token} onChange={(e) => setToken(e.target.value)} className={`${input} mt-1`} autoComplete="off"
            placeholder={whatsapp.hasToken ? tr("Guardado (escribe otro para cambiarlo)") : tr("EAAG…")} />
        </label>
        <label className="block text-sm font-medium text-stone-700">{tr("Identificador del número de teléfono")}
          <input value={phoneId} onChange={(e) => setPhone(e.target.value)} className={`${input} mt-1`} inputMode="numeric" />
        </label>
        <label className="block text-sm font-medium text-stone-700">{tr("Identificador de la cuenta de WhatsApp Business")}
          <input value={wabaId} onChange={(e) => setWaba(e.target.value)} className={`${input} mt-1`} inputMode="numeric" />
        </label>
        <div className="flex items-center gap-3">
          <button onClick={save} disabled={pending} className={`${btn} bg-stone-900 text-black hover:bg-stone-800`}>{pending ? tr("Guardando…") : tr("Guardar")}</button>
          {msg && <span className={`text-sm ${msg.ok ? "text-emerald-700" : "text-red-700"}`}>{tr(msg.text)}</span>}
        </div>
      </div>
    </section>
  );
}
