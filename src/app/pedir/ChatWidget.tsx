"use client";

import { useT } from "@/components/Lang";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import type { ChatMessage, ChatView } from "@/lib/chat-store";
import { BillSummary, DraftSummary } from "@/components/ChatCards";
import { usePathname } from "next/navigation";
import { saveChat, savedChat as saved, useChatDock } from "./chat-dock";
import { savedSource } from "./ad-events";
import { confirmChatOrder, loadChat, sendChat } from "./chat-actions";

/**
 * Kept for this tab, so the chat looks the same on every page and after coming back from the payment page:
 * open, closed (the customer closed it), or paying (hidden on a phone while they pay, opens again with the answer).
 */
const MODE = "casaaji-chat-mode", SEEN = "casaaji-chat-seen";
type Mode = "open" | "closed" | "paying" | null;
// Read straight from the browser, never through an effect: a late "closed" would let the payment message open the chat again
const kept: Record<string, string> = {}, watchers = new Set<() => void>();
const remember = (k: string, v: string) => {
  kept[k] = v;
  try { sessionStorage.setItem(k, v); } catch { /* private window: kept until the page is left */ }
  watchers.forEach((w) => w());
};
const recall = (k: string) => { try { return sessionStorage.getItem(k) ?? kept[k] ?? null; } catch { return kept[k] ?? null; } };
const watch = (w: () => void) => { watchers.add(w); return () => { watchers.delete(w); }; };
const useKept = (k: string) => useSyncExternalStore(watch, () => recall(k), () => null);
const isPhone = () => window.matchMedia("(max-width: 639px)").matches;
const LIVE_MS = 6000;

/** Chat bubble of the online store: the virtual assistant, or a person of the team when they take over. */
export function ChatWidget({ brand, logo, greeting }: { brand: string; logo: string; greeting: string }) {
  const tr = useT();
  const { raised, covered } = useChatDock();
  const onOrderPage = usePathname().startsWith("/pedir/estado/");
  const mode = useKept(MODE) as Mode;
  const open = mode === "open";
  const setMode = useCallback((m: Exclude<Mode, null>) => remember(MODE, m), []);
  const seen = Number(useKept(SEEN) ?? 0);
  const [chat, setChat] = useState<ChatView | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  const keep = useCallback((c: ChatView) => {
    setChat(c);
    saveChat(c.id);
  }, []);
  const refresh = useCallback(async () => {
    const id = saved();
    const c = id ? await loadChat(id).catch(() => null) : null;
    if (c) setChat(c);
  }, []);

  // Opening brings back this browser's conversation
  useEffect(() => {
    if (!open) return;
    if (!isPhone()) input.current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/set-state-in-effect -- answers later, from the server
    void refresh();
  }, [open, refresh]);
  // A person is answering, or the order page is waiting for the payment: look for new messages
  const live = onOrderPage || (open && chat?.status === "human");
  useEffect(() => {
    if (!live) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- answers later, from the server
    void refresh();
    const t = setInterval(() => { if (!document.hidden) void refresh(); }, LIVE_MS);
    return () => clearInterval(t);
  }, [live, refresh]);
  // "Recibimos tu pago" opens the chat by itself, unless the customer closed it (or it would cover their phone)
  const last = chat?.messages.at(-1);
  const news = last && last.role !== "customer" && last.id > seen ? last : null;
  const paidNews = news?.card?.type === "bill" ? news.id : null;
  useEffect(() => {
    if (!paidNews || !onOrderPage || open || mode === "closed" || (mode !== "paying" && isPhone())) return;
    setMode("open");
  }, [paidNews, onOrderPage, open, mode, setMode]);
  const lastId = last?.id;
  useEffect(() => {
    if (open && lastId) remember(SEEN, String(lastId)); // shown now, so it is no longer new
  }, [open, lastId]);
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight }); }, [chat?.messages.length, sending, open]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setMode("closed"); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open, setMode]);

  const run = async (shown: string, call: () => ReturnType<typeof sendChat>, onFail?: () => void) => {
    if (sending != null) return;
    setSending(shown); setError(null);
    try {
      const r = await call();
      if (r.ok) keep(r.chat); else { setError(r.error); onFail?.(); }
    } catch { setError(tr("Sin conexión. Intenta de nuevo.")); onFail?.(); }
    setSending(null);
  };
  const submit = () => {
    const t = text.trim();
    if (!t || sending != null) return;
    setText("");
    void run(t, () => sendChat(chat?.id ?? saved(), t), () => setText(t));
  };

  if (!open) {
    return (
      <div className={`fixed right-4 z-[60] flex-col items-end gap-2 transition-[bottom] ${covered ? "hidden sm:flex" : "flex"} ${raised ? "bottom-24" : "bottom-5"}`}>
      {paidNews && (
        <button onClick={() => setMode("open")} className="max-w-72 rounded-2xl bg-card p-3.5 text-left text-sm text-stone-900 shadow-xl ring-1 ring-stone-200">
          <span className="line-clamp-3">{tr(news!.text)}</span><span className="mt-1 block font-bold text-brand">{news!.card!.lang === "en" ? tr("See the bill") : tr("Ver la cuenta")}</span>
        </button>
      )}
      <button onClick={() => setMode("open")} aria-label={tr("Abrir el chat")}
        className={`flex items-center gap-2 rounded-full border border-brand bg-black py-3.5 pl-4 ${onOrderPage ? "pr-4 sm:pr-5" : "pr-5"} font-semibold text-brand shadow-xl hover:bg-stone-200`}>
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden><path d="M4 5h16v11H9l-5 4z" /></svg>
        <span className={onOrderPage ? "hidden sm:inline" : ""}>{tr("¿Te ayudo?")}</span>
      </button>
      </div>
    );
  }
  return (
    <section role="dialog" aria-label={tr("Chat con {0}", brand)}
      className="fixed inset-0 z-[60] flex flex-col overflow-hidden bg-stone-50 sm:inset-auto sm:bottom-5 sm:right-5 sm:h-[min(620px,calc(100dvh-2.5rem))] sm:w-[390px] sm:rounded-3xl sm:shadow-2xl sm:ring-1 sm:ring-stone-200">
      <header className="flex items-center gap-3 bg-black px-4 py-2 text-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logo} alt="" className="h-11 w-11 object-contain mix-blend-lighten" />
        <div className="min-w-0 flex-1">
          <h2 className="display text-2xl leading-tight">{brand}</h2>
          <p className="text-xs text-neutral-300">{chat?.status === "human" ? tr("Te responde una persona del equipo") : tr("Asistente virtual con IA")}</p>
        </div>
        <button onClick={() => setMode("closed")} aria-label={tr("Cerrar el chat")} className="grid h-10 w-10 place-items-center rounded-full text-lg hover:bg-white/10">✕</button>
      </header>
      <div ref={list} aria-live="polite" className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
        <Bubble mine={false}>{greeting}</Bubble>
        {chat?.messages.map((m) => <Message key={m.id} m={m} active={m.card?.type === "draft" && m.card.draftId === chat.draftId} busy={sending != null}
          onConfirm={(draftId) => run("", () => confirmChatOrder(chat.id, draftId, savedSource()))} onChange={() => { setText(tr("Quiero cambiar") + " "); input.current?.focus(); }}
          onLeave={() => { if (isPhone()) setMode(m.card?.type === "order" && m.card.pay ? "paying" : "closed"); }} />)}
        {sending != null && (
          <>
            {sending && <Bubble mine>{sending}</Bubble>}
            {chat?.status !== "human" && <p role="status" className="text-sm text-stone-500">{sending ? tr("Escribiendo…") : tr("Enviando tu pedido…")}</p>}
          </>
        )}
        {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{tr(error)}</p>}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="border-t border-stone-200 bg-card px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-3">
        <div className="flex items-end gap-2">
          <textarea ref={input} rows={1} value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} aria-label={tr("Tu mensaje")} placeholder={tr("Escribe tu mensaje")}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }}
            className="max-h-32 min-h-12 flex-1 resize-none rounded-2xl border border-stone-300 px-4 py-3 text-base [field-sizing:content] focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30" />
          <button disabled={!text.trim() || sending != null} aria-label={tr("Enviar")} className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-brand text-black disabled:bg-stone-200 disabled:text-stone-400">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden><path d="M3 20.5 21.5 12 3 3.5 3 10l12 2-12 2z" /></svg>
          </button>
        </div>
        <p className="mt-1.5 text-center text-xs text-stone-500">{tr("La IA puede equivocarse. Guardamos el chat para atenderte.")}{" "}<Link href="/privacidad" target="_blank" className="underline">{tr("Privacidad")}</Link></p>
      </form>
    </section>
  );
}

function Bubble({ mine, children }: { mine: boolean; children: React.ReactNode }) {
  return <div className={`w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2.5 text-[15px] leading-snug ${mine ? "ml-auto bg-brand text-black" : "bg-card text-stone-900 ring-1 ring-stone-200"}`}>{children}</div>;
}

function Message({ m, active, busy, onConfirm, onChange, onLeave }: { m: ChatMessage; active: boolean; busy: boolean; onConfirm: (draftId: string) => void; onChange: () => void; /** Going to the order or payment page: on a phone the chat covers it. */ onLeave: () => void }) {
  const tr = useT();
  const c = m.card;
  return (
    <div className="space-y-2">
      {m.text && <Bubble mine={m.role === "customer"}>{tr(m.text)}</Bubble>}
      {c?.type === "draft" && (
        <div className={`rounded-2xl bg-card p-3.5 ring-1 ring-stone-200 ${active ? "" : "opacity-60"}`}>
          <DraftSummary card={c} />
          {active && (
            <div className="mt-3 flex gap-2">
              <button disabled={busy} onClick={() => onConfirm(c.draftId)} className="flex-1 rounded-xl bg-brand py-3 font-bold text-black disabled:opacity-60">{c.lang === "en" ? tr("Confirm order") : tr("Confirmar pedido")}</button>
              <button disabled={busy} onClick={onChange} className="rounded-xl border border-stone-300 px-3 py-3 text-sm font-medium text-stone-700">{c.lang === "en" ? tr("Change") : tr("Cambiar")}</button>
            </div>
          )}
        </div>
      )}
      {c?.type === "bill" && (
        <div className="rounded-2xl bg-card p-3.5 ring-1 ring-stone-200">
          <BillSummary card={c} />
          <Link href={`/pedir/estado/${c.token}`} onClick={onLeave} className="mt-3 block rounded-xl border border-stone-300 py-2.5 text-center text-sm font-semibold text-stone-800">{c.lang === "en" ? tr("Follow my order") : tr("Seguir mi pedido")}</Link>
        </div>
      )}
      {c?.type === "order" && (
        <Link onClick={onLeave} href={`/pedir/estado/${c.token}${c.pay ? "?pagar=1" : ""}`} className="block rounded-xl bg-brand py-3 text-center font-bold text-black">
          {c.pay ? (c.lang === "en" ? tr("Pay now") : tr("Pagar ahora")) : c.lang === "en" ? tr("See my order") : tr("Ver mi pedido")}
        </Link>
      )}
    </div>
  );
}
