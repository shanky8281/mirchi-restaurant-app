"use client";
import { useT } from "@/components/Lang";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Campaign, Recipient } from "@/lib/marketing";
import { sendBatchAction, markRecipientAction, stopCampaignAction } from "../actions";
import { audienceText, btn, box, CHANNEL, STATUS } from "../ui";

type Row = Recipient & { link: string | null };
const R_STATUS: Record<Recipient["status"], { label: string; cls: string }> = {
  pending: { label: "Pendiente", cls: "bg-stone-100 text-stone-600" },
  sent: { label: "Enviado", cls: "bg-emerald-100 text-emerald-800" },
  failed: { label: "Error", cls: "bg-red-100 text-red-700" },
  skipped: { label: "Saltado", cls: "bg-stone-100 text-stone-400" },
};

export function CampaignSend({ campaign, recipients }: { campaign: Campaign; recipients: Row[] }) {
  const tr = useT();
  const router = useRouter();
  const [rows, setRows] = useState(recipients);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [paused, setPaused] = useState(false);
  const running = useRef(false);
  const email = campaign.channel === "email";
  // Sent by the server in batches: email, and WhatsApp through Meta's API (a WhatsApp campaign without a template is sent by hand)
  const auto = email || !!campaign.wa_template;
  // New list from the server (after each batch or mark): take it
  const [prev, setPrev] = useState(recipients);
  if (prev !== recipients) { setPrev(recipients); setRows(recipients); }

  const count = (s: Recipient["status"]) => rows.filter((r) => r.status === s).length;
  const done = rows.length - count("pending");
  const sending = rows.some((r) => r.status === "pending");

  // Email: keep asking the server for the next batch until nobody is waiting
  useEffect(() => {
    if (!auto || !sending || paused || error || running.current) return;
    running.current = true;
    (async () => {
      try {
        for (;;) {
          const r = await sendBatchAction(campaign.id);
          if (!r.ok) { setError(r.error); break; }
          router.refresh();
          if (r.left === 0) break;
        }
      } finally { running.current = false; }
    })();
  }, [auto, sending, paused, error, campaign.id, router]);

  const mark = (id: string, status: "sent" | "skipped" | "pending") => {
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, status } : r)));
    start(async () => { await markRecipientAction(id, status); router.refresh(); });
  };
  const next = rows.find((r) => r.status === "pending");
  const openNext = () => { if (next?.link) { window.open(next.link, "_blank", "noopener"); mark(next.id, "sent"); } };
  const stop = () => start(async () => { setPaused(true); await stopCampaignAction(campaign.id); router.refresh(); });

  const status = sending ? STATUS.sending : STATUS.sent;
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div>
        <Link href="/marketing" className="text-sm text-stone-500 hover:underline">{tr("← Marketing")}</Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold text-stone-900">{CHANNEL[campaign.channel].icon} {campaign.name}</h1>
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${status.cls}`}>{tr(status.label)}</span>
        </div>
        <p className="text-sm text-stone-500">{audienceText(campaign.audience)}{campaign.subject ? ` · “${campaign.subject}”` : ""}</p>
      </div>

      <section className={box}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex gap-6 text-sm">
            <Stat n={count("sent")} label={tr("Enviados")} />
            {count("failed") > 0 && <Stat n={count("failed")} label={tr("Con error")} cls="text-red-600" />}
            {count("skipped") > 0 && <Stat n={count("skipped")} label={tr("Saltados")} cls="text-stone-400" />}
            {count("pending") > 0 && <Stat n={count("pending")} label={tr("Pendientes")} />}
            {!sending && <Stat n={campaign.orders_after} label={tr("Pidieron después")} cls="text-emerald-700" />}
          </div>
          {sending && (
            <div className="flex gap-2">
              {auto && (paused || error) && <button onClick={() => { setPaused(false); setError(null); }} className={`${btn} bg-stone-900 text-black`}>{tr("Seguir enviando")}</button>}
              {auto && !paused && !error && <button onClick={() => setPaused(true)} className={`${btn} border border-stone-300 bg-card text-stone-700`}>{tr("Pausar")}</button>}
              <button onClick={stop} disabled={pending} className={`${btn} border border-stone-300 bg-card text-stone-700`}>{tr("Terminar (saltar pendientes)")}</button>
            </div>
          )}
        </div>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-stone-100">
          <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${rows.length ? (done / rows.length) * 100 : 0}%` }} />
        </div>
        {auto && sending && !paused && !error && <p className="mt-2 text-sm text-stone-500">{tr("Enviando… deja esta página abierta hasta que termine.")}</p>}
        {error && <p className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{tr("Se detuvo el envío: {0}", tr(error))}</p>}
        {!auto && next && (
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-emerald-50 p-3">
            <button onClick={openNext} className={`${btn} bg-emerald-600 px-6 text-white hover:bg-emerald-500`}>{tr("💬 Abrir WhatsApp de {0}", next.name || next.address)}</button>
            <button onClick={() => mark(next.id, "skipped")} className={`${btn} text-stone-600`}>{tr("Saltar")}</button>
            <span className="text-sm text-emerald-900">{tr("Se abre el chat con el mensaje listo: presiona enviar en WhatsApp y vuelve aquí para el siguiente.")}</span>
          </div>
        )}
      </section>

      <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-card shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-stone-200 bg-stone-50 text-xs uppercase text-stone-500">
            <tr><th className="px-3 py-2">{tr("Cliente")}</th><th className="px-3 py-2">{email ? tr("Correo") : tr("Celular")}</th><th className="px-3 py-2">{tr("Estado")}</th><th className="px-3 py-2" /></tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="px-3 py-2 font-medium text-stone-900">{r.name || tr("Sin nombre")}</td>
                <td className="px-3 py-2 break-all text-stone-600">{email ? r.address : `+${r.address}`}</td>
                <td className="px-3 py-2">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${R_STATUS[r.status].cls}`}>{tr(R_STATUS[r.status].label)}</span>
                  {r.error && <div className="mt-1 text-xs text-red-600">{tr(r.error)}</div>}
                </td>
                <td className="px-3 py-2 text-right whitespace-nowrap">
                  {!email && r.link && (r.status === "pending"
                    ? <a href={r.link} target="_blank" rel="noopener" onClick={() => mark(r.id, "sent")} className="font-semibold text-emerald-700 hover:underline">{tr("Abrir WhatsApp")}</a>
                    : <button onClick={() => mark(r.id, "pending")} className="text-xs text-stone-400 hover:underline">{tr("Deshacer")}</button>)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Stat({ n, label, cls = "text-stone-900" }: { n: number; label: string; cls?: string }) {
  const tr = useT();
  return <div><div className={`text-2xl font-bold tabular-nums ${cls}`}>{n}</div><div className="text-xs text-stone-500">{tr(label)}</div></div>;
}
