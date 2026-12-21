"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import type { ChatView, InboxRow } from "@/lib/chat-store";
import { BillSummary, DraftSummary } from "@/components/ChatCards";
import { clp } from "@/lib/money";
import { markSeenAction, pollChats, replyAction, saveInfoAction, saveKeyAction, saveWhatsappAction, setBotAction, subscribeAction, toggleChannelAction } from "./actions";

type Setup = {
  web: boolean; whatsapp: boolean; hasKey: boolean; info: string; greeting: string; dailyMax: number; usage: { day: number; month: number; usd: number };
  lastError: { at: string; message?: string } | null;
  wa: { hasToken: boolean; phoneId: string; wabaId: string; hasSecret: boolean; verifyToken: string; url: string; lastWebhook: string; lastRejected: { at: string; reason?: string } | null };
};
type Result = { ok: true; message: string } | { ok: false; error: string };

const field = "w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-base text-stone-900 placeholder:text-stone-400 focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-100";
const label = "mb-1.5 block text-sm font-semibold text-stone-700";
const card = "space-y-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm";
const primary = "rounded-xl bg-red-600 px-5 py-2.5 font-semibold text-white disabled:opacity-60";
const second = "rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-medium text-stone-700 disabled:opacity-60";
const time = (s: string) => new Date(s).toLocaleString("es-CL", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Santiago" });

export function ChatbotHome({ chats, canChat, setup }: { chats: InboxRow[]; canChat: boolean; setup: Setup | null }) {
  const [tab, setTab] = useState<"chats" | "setup">(canChat && (chats.length || !setup || setup.hasKey) ? "chats" : "setup");
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null);
  const notify = (r: Result) => { setToast(r.ok ? { text: r.message } : { text: r.error, error: true }); setTimeout(() => setToast(null), r.ok ? 3000 : 6000); };
  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-stone-900">Chatbot</h1>
        {canChat && setup && (
          <div className="flex gap-1 rounded-xl bg-stone-200 p-1">
            {(["chats", "setup"] as const).map((t) => <button key={t} onClick={() => setTab(t)} aria-pressed={tab === t} className={`rounded-lg px-4 py-2 text-sm font-semibold ${tab === t ? "bg-white text-stone-900 shadow-sm" : "text-stone-600"}`}>{t === "chats" ? "Conversaciones" : "Configuración"}</button>)}
          </div>
        )}
      </div>
      {tab === "setup" && setup ? <SetupView setup={setup} notify={notify} /> : <Conversations first={chats} notify={notify} />}
      {toast && <div role="status" className={`fixed inset-x-4 bottom-6 z-50 mx-auto w-fit rounded-xl px-4 py-3 text-sm font-medium text-white shadow-lg ${toast.error ? "bg-red-600" : "bg-stone-900"}`}>{toast.text}</div>}
    </div>
  );
}

function Conversations({ first, notify }: { first: InboxRow[]; notify: (r: Result) => void }) {
  const [chats, setChats] = useState(first);
  const [openId, setOpenId] = useState<string | null>(null);
  const [chat, setChat] = useState<ChatView | null>(null);
  const [text, setText] = useState("");
  const [pending, start] = useTransition();
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let stop = false;
    const tick = () => pollChats(openId).then((r) => { if (!stop) { setChats(r.chats); setChat(r.chat); } }).catch(() => null);
    if (openId) void tick();
    const t = setInterval(() => { if (!document.hidden) void tick(); }, 6000);
    return () => { stop = true; clearInterval(t); };
  }, [openId]);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [chat?.messages.length]);

  const act = (fn: () => Promise<Result>, done?: () => void) => start(async () => {
    const r = await fn();
    if (r.ok) done?.();
    notify(r);
    const next = await pollChats(openId);
    setChats(next.chats); setChat(next.chat);
  });
  const row = chats.find((c) => c.id === openId);

  if (!chats.length) return <p className="rounded-2xl border border-stone-200 bg-white p-10 text-center text-stone-500">Aquí aparecen las conversaciones de tus clientes con el bot.</p>;
  return (
    <div className="grid gap-4 md:h-[calc(100dvh-11rem)] md:grid-cols-[340px_1fr]">
      <ul className={`divide-y divide-stone-100 overflow-y-auto rounded-2xl border border-stone-200 bg-white ${openId ? "hidden md:block" : ""}`}>
        {chats.map((c) => (
          <li key={c.id}>
            <button onClick={() => { setChat(null); setOpenId(c.id); setText(""); }} className={`w-full px-4 py-3 text-left ${openId === c.id ? "bg-red-50" : "hover:bg-stone-50"}`}>
              <span className="flex items-center justify-between gap-2"><span className="truncate font-semibold text-stone-900">{c.who}</span><span className="shrink-0 text-xs text-stone-500">{time(c.at)}</span></span>
              <span className="mt-0.5 block truncate text-sm text-stone-600">{c.last}</span>
              <span className="mt-1.5 flex flex-wrap gap-1.5 text-xs font-semibold">
                {c.needsStaff && <span className="rounded-full bg-red-600 px-2 py-0.5 text-white">Espera a una persona</span>}
                <span className="rounded-full bg-stone-100 px-2 py-0.5 text-stone-700">{c.channel === "whatsapp" ? "WhatsApp" : "Web"}</span>
                {c.status === "human" && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-900">Bot en pausa</span>}
                {c.orders > 0 && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-800">{c.orders === 1 ? "1 pedido" : `${c.orders} pedidos`}</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {!openId ? <p className="hidden place-items-center rounded-2xl border border-stone-200 bg-white text-stone-500 md:grid">Elige una conversación.</p> : (
        <section className="flex min-h-[70dvh] flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white md:min-h-0">
          <header className="flex flex-wrap items-center gap-2 border-b border-stone-200 px-4 py-3">
            <button onClick={() => setOpenId(null)} aria-label="Volver" className="rounded-lg px-2 py-1 text-xl md:hidden">←</button>
            <h2 className="min-w-0 flex-1 truncate font-bold text-stone-900">{row?.who ?? "Conversación"}</h2>
            {row?.needsStaff && <button disabled={pending} onClick={() => act(() => markSeenAction(openId))} className={second}>Marcar atendido</button>}
            {chat && <button disabled={pending} onClick={() => act(() => setBotAction(openId, chat.status === "human"))} className={second}>{chat.status === "human" ? "Devolver al bot" : "Pausar el bot"}</button>}
          </header>
          <div className="flex-1 space-y-3 overflow-y-auto bg-stone-50 p-4">
            {!chat && <p className="text-stone-500">Cargando…</p>}
            {chat?.messages.map((m) => (
              <div key={m.id} className={`w-fit max-w-[85%] ${m.role === "customer" ? "" : "ml-auto"}`}>
                <p className="mb-0.5 text-xs text-stone-500">{m.role === "customer" ? "Cliente" : m.role === "staff" ? "Equipo" : "Bot"} · {time(m.at)}</p>
                <div className={`whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2.5 text-[15px] ${m.role === "customer" ? "bg-white ring-1 ring-stone-200" : m.role === "staff" ? "bg-red-600 text-white" : "bg-stone-200 text-stone-900"}`}>{m.text}</div>
                {m.card?.type === "draft" && <div className="mt-1.5 rounded-2xl bg-white p-3 ring-1 ring-stone-200"><DraftSummary card={m.card} /></div>}
                {m.card?.type === "bill" && <div className="mt-1.5 rounded-2xl bg-white p-3 ring-1 ring-stone-200"><BillSummary card={m.card} /></div>}
                {m.card?.type === "order" && <p className="mt-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">Pedido {m.card.code} · {clp(m.card.total)}{m.card.pay ? " · pago online" : " · paga al retirar"}</p>}
              </div>
            ))}
            <div ref={end} />
          </div>
          <form onSubmit={(e) => { e.preventDefault(); const t = text; act(() => replyAction(openId, t), () => setText("")); }} className="flex items-end gap-2 border-t border-stone-200 p-3">
            <textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} aria-label="Respuesta" placeholder="Responder como una persona (el bot se pausa)" className={`${field} resize-none`} />
            <button disabled={pending || !text.trim()} className={primary}>Enviar</button>
          </form>
        </section>
      )}
    </div>
  );
}

function SetupView({ setup: s, notify }: { setup: Setup; notify: (r: Result) => void }) {
  const [pending, start] = useTransition();
  const save = (fn: (fd: FormData) => Promise<Result>) => (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault(); // keeps what was typed when something is missing
    const form = e.currentTarget, fd = new FormData(form);
    start(async () => { const r = await fn(fd); notify(r); if (r.ok) form.querySelectorAll<HTMLInputElement>("input[type=password]").forEach((i) => { i.value = ""; }); });
  };
  const w = s.wa;
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      {s.lastError?.message && <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"><b>Último error ({time(s.lastError.at)}):</b> {s.lastError.message}</p>}
      <section className={card}>
        <h2 className="text-lg font-bold text-stone-900">Dónde responde</h2>
        {([["web", "Tienda web", "Botón de chat en la página de pedidos.", s.web], ["whatsapp", "WhatsApp", "Responde en el número conectado más abajo.", s.whatsapp]] as const).map(([k, title, hint, on]) => (
          <div key={k} className="flex items-center justify-between gap-4">
            <div><p className="font-semibold text-stone-900">{title}</p><p className="text-sm text-stone-600">{hint}</p></div>
            <button role="switch" aria-checked={on} aria-label={title} disabled={pending} onClick={() => start(async () => notify(await toggleChannelAction(k, !on)))}
              className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${on ? "bg-emerald-600" : "bg-stone-300"}`}><span className={`absolute left-1 top-1 h-6 w-6 rounded-full bg-white shadow transition-transform ${on ? "translate-x-6" : ""}`} /></button>
          </div>
        ))}
        <p className="text-sm text-stone-600">Este mes: <b>{s.usage.month}</b> {s.usage.month === 1 ? "respuesta" : "respuestas"}, cerca de <b>US${s.usage.usd.toFixed(2)}</b> en IA. En las últimas 24 horas: {s.usage.day} de {s.dailyMax}.</p>
      </section>

      <form onSubmit={save(saveKeyAction)} className={card}>
        <h2 className="text-lg font-bold text-stone-900">Inteligencia artificial (Claude de Anthropic)</h2>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-stone-600">
          <li>Crea una cuenta en <a href="https://platform.claude.com" target="_blank" className="font-semibold text-red-700 underline">platform.claude.com</a> y carga saldo en Billing.</li>
          <li>En API keys crea una clave para este restaurante y pégala aquí.</li>
        </ol>
        <div><label htmlFor="ckey" className={label}>API key</label><input id="ckey" name="key" type="password" autoComplete="new-password" placeholder={s.hasKey ? "Guardada (déjala vacía para probarla de nuevo)" : "sk-ant-…"} className={field} /></div>
        <button disabled={pending} className={primary}>{pending ? "Probando…" : "Guardar y probar"}</button>
      </form>

      <form onSubmit={save(saveInfoAction)} className={card}>
        <h2 className="text-lg font-bold text-stone-900">Qué sabe el bot</h2>
        <p className="text-sm text-stone-600">Ya conoce la carta Delivery con precios, y la dirección, horario, teléfono, despacho y pagos de la Tienda web. Agrega aquí lo demás.</p>
        <div><label htmlFor="cinfo" className={label}>Información extra</label><textarea id="cinfo" name="info" rows={8} maxLength={8000} defaultValue={s.info} placeholder={"Ej:\nNo tomamos reservas por chat, solo por teléfono.\nHay estacionamiento en la calle.\nAceptamos mascotas en la terraza."} className={field} /></div>
        <div><label htmlFor="cgreet" className={label}>Saludo en la web</label><input id="cgreet" name="greeting" maxLength={300} defaultValue={s.greeting} className={field} /></div>
        <div className="max-w-56"><label htmlFor="cmax" className={label}>Máximo de respuestas al día</label><input id="cmax" name="dailyMax" inputMode="numeric" defaultValue={s.dailyMax} className={field} /></div>
        <button disabled={pending} className={primary}>Guardar</button>
      </form>

      <form onSubmit={save(saveWhatsappAction)} className={card}>
        <h2 className="text-lg font-bold text-stone-900">Conectar WhatsApp</h2>
        <p className="text-sm text-stone-600">Usa la misma cuenta de WhatsApp Business de Marketing. Meta regala 1.000 respuestas al mes por número y después cobra cada una.</p>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-stone-600">
          <li>En <a href="https://developers.facebook.com/apps" target="_blank" className="font-semibold text-red-700 underline">developers.facebook.com/apps</a> abre tu app con WhatsApp y copia los datos de abajo.</li>
          <li>En WhatsApp → Configuración → Webhook, pega la URL y el token de verificación, y suscribe el campo <b>messages</b>.</li>
          <li>Guarda aquí, toca “Activar mensajes” y enciende WhatsApp arriba.</li>
        </ol>
        <Copy name="URL del webhook" value={w.url} /><Copy name="Token de verificación" value={w.verifyToken} />
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label htmlFor="wphone" className={label}>Identificador del número</label><input id="wphone" name="phoneId" inputMode="numeric" defaultValue={w.phoneId} className={field} /></div>
          <div><label htmlFor="wwaba" className={label}>Identificador de la cuenta (WABA)</label><input id="wwaba" name="wabaId" inputMode="numeric" defaultValue={w.wabaId} className={field} /></div>
          <div><label htmlFor="wtoken" className={label}>Token permanente</label><input id="wtoken" name="token" type="password" autoComplete="new-password" placeholder={w.hasToken ? "Guardado" : ""} className={field} /></div>
          <div><label htmlFor="wsecret" className={label}>Clave secreta de la app</label><input id="wsecret" name="appSecret" type="password" autoComplete="new-password" placeholder={w.hasSecret ? "Guardada" : ""} className={field} /></div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button disabled={pending} className={primary}>Guardar</button>
          <button type="button" disabled={pending || !w.hasToken || !w.wabaId} onClick={() => start(async () => notify(await subscribeAction()))} className={second}>Activar mensajes</button>
        </div>
        <p className="text-sm text-stone-600">{w.lastWebhook ? `Último mensaje recibido de Meta: ${time(w.lastWebhook)}.` : "Meta todavía no envía mensajes a la app."}</p>
        {w.lastRejected && <p className="text-sm text-red-700">Mensaje rechazado ({time(w.lastRejected.at)}): {w.lastRejected.reason}.</p>}
      </form>
    </div>
  );
}

function Copy({ name, value }: { name: string; value: string }) {
  const [done, setDone] = useState(false);
  return (
    <div><span className={label}>{name}</span>
      <div className="flex gap-2"><input readOnly aria-label={name} value={value} onFocus={(e) => e.target.select()} className={`${field} bg-stone-50 font-mono text-sm`} />
        <button type="button" onClick={() => { void navigator.clipboard?.writeText(value); setDone(true); setTimeout(() => setDone(false), 1500); }} className={second}>{done ? "Copiado" : "Copiar"}</button></div>
    </div>
  );
}
