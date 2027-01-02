"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { Icon } from "@/components/Icon";
import { useT } from "@/components/Lang";
import { findDishes, plain, readPicante, readQuantity } from "@/lib/dish-search";
import { cleanGroupName, cleanOptionName } from "@/lib/modifiers";
import { PICANTE, picanteLevel } from "@/lib/picante";
import type { PosGroup } from "@/lib/pos";
import { sendChatOrder } from "./actions";

export type ChatDish = { id: string; name: string; category: string; sub: string | null; sold: number; groups: string[]; sister: boolean };
type Table = { id: string; name: string; busy: boolean };
type Props = { name: string; sister: string; dishes: ChatDish[]; groups: Record<string, PosGroup>; tables: Table[] };
type Picks = Record<string, number>; // option → how many
type Line = { id: string; dish: ChatDish; qty: number; picks: Picks; note: string };
/** A dish whose options are being asked, one question at a time. */
type Job = { dish: ChatDish; qty: number; picks: Picks; ask: string[]; level: number | null; /** "1 de 3" when each one has its own spice */ part?: string; /** Changing a line already in the order */ line?: string };
type Target = { table: string } | { takeaway: string } | null;
type Message = { id: number; me?: boolean; text: string; /** Order just sent */ sent?: { tab: string; table: string | null } };
type Saved = { lines: Line[]; target: Target };

const KEY = "chat-pedido"; // the order being taken survives a reload or a visit to another page
const nothing = () => () => {};
function saved(): Saved {
  try { const s = JSON.parse(localStorage.getItem(KEY) ?? "") as Saved; if (Array.isArray(s.lines)) return s; } catch { /* first time */ }
  return { lines: [], target: null };
}
const newId = () => crypto.randomUUID();

export function OrderChat(props: Props) {
  const inBrowser = useSyncExternalStore(nothing, () => true, () => false);
  return inBrowser ? <Chat {...props} /> : null;
}

/** On phones and tablets the chat fills what the keyboard leaves free. */
function useVisibleArea() {
  const [area, setArea] = useState<{ top: number; height: number } | null>(null);
  useEffect(() => {
    const v = window.visualViewport;
    if (!v) return;
    const read = () => setArea({ top: v.offsetTop, height: v.height });
    read();
    v.addEventListener("resize", read); v.addEventListener("scroll", read);
    return () => { v.removeEventListener("resize", read); v.removeEventListener("scroll", read); };
  }, []);
  return area;
}

function Chat({ name, sister, dishes, groups, tables }: Props) {
  const tr = useT();
  const router = useRouter();
  const area = useVisibleArea();
  const [first] = useState(saved);
  // Dishes taken off the menu meanwhile are left out
  const [lines, setLines] = useState<Line[]>(() => first.lines.flatMap((l) => { const dish = dishes.find((d) => d.id === l.dish.id && d.sister === l.dish.sister); return dish ? [{ ...l, dish }] : []; }));
  const [target, setTarget] = useState<Target>(first.target);
  const [log, setLog] = useState<Message[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [asking, setAsking] = useState<"where" | "name" | null>(null);
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null), end = useRef<HTMLDivElement>(null), ids = useRef(0);

  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify({ lines, target })); } catch { /* private window */ } }, [lines, target]);
  const job = jobs[0], group = job ? groups[job.ask[0]] : null;
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [log, lines, jobs, asking, noteFor, error, area]);

  const say = (...m: Omit<Message, "id">[]) => setLog((l) => [...l, ...m.map((x) => ({ ...x, id: ++ids.current }))].slice(-60));
  const tableName = (t: Target) => t && "table" in t ? tables.find((x) => x.id === t.table)?.name ?? null : null;
  const targetName = target ? "table" in target ? tr("Mesa {0}", tableName(target) ?? "?") : target.takeaway ? tr("Para llevar · {0}", target.takeaway) : tr("Para llevar") : null;

  // ───── Options ─────
  const isPicante = (g: PosGroup) => g.options.some((o) => picanteLevel(o.name) >= 0);
  const least = (g: PosGroup) => Math.min(g.min_select, g.options.reduce((s, o) => s + (o.max_qty || 1), 0));
  const countOf = (g: PosGroup, picks: Picks) => g.options.reduce((s, o) => s + (picks[o.id] ?? 0), 0);
  const optionName = (n: string) => picanteLevel(n) >= 0 ? `${PICANTE[picanteLevel(n)].name} (${tr(PICANTE[picanteLevel(n)].hint)})` : tr(cleanOptionName(n));
  const picksText = (g: PosGroup, picks: Picks) => g.options.filter((o) => picks[o.id]).map((o) => `${picks[o.id] > 1 ? `${picks[o.id]}× ` : ""}${optionName(o.name)}`).join(", ");
  const askTitle = (g: PosGroup) => isPicante(g) ? tr("¿Qué tan picante?") : `${tr(cleanGroupName(g.name))}:`;

  /** Goes on with the first dish: answers what was already written, asks the next question or puts it in the order. */
  const go = (list: Job[]) => {
    const rest = [...list];
    let add: Line[] = [], changed = lines;
    while (rest.length) {
      // A question that no longer exists must never hold up the order
      const j = { ...rest[0], picks: { ...rest[0].picks }, ask: rest[0].ask.filter((id) => groups[id]) };
      while (j.ask.length) {
        const g = groups[j.ask[0]], o = j.level === null ? undefined : g.options.find((x) => picanteLevel(x.name) === j.level);
        if (!o) break;
        j.picks[o.id] = 1; j.ask = j.ask.slice(1);
      }
      if (j.ask.length) { rest[0] = j; break; }
      if (j.line) changed = changed.map((l) => l.id === j.line ? { ...l, picks: j.picks } : l);
      else add = [...add, { id: newId(), dish: j.dish, qty: j.qty, picks: j.picks, note: "" }];
      rest.shift();
    }
    for (const a of add) {
      const same = changed.find((l) => l.dish.id === a.dish.id && l.dish.sister === a.dish.sister && !l.note && JSON.stringify(Object.entries(l.picks).sort()) === JSON.stringify(Object.entries(a.picks).sort()));
      changed = same ? changed.map((l) => l === same ? { ...l, qty: l.qty + a.qty } : l) : [...changed, a];
    }
    setLines(changed); setJobs(rest);
  };

  const pick = (dish: ChatDish, qty: number, level: number | null) => {
    const all = dish.groups.map((g) => groups[g]).filter((g) => g?.options.length);
    // Spice is always asked. Other options only when they are needed; the optional ones are added from the order
    const ask = all.filter((g) => least(g) > 0 || isPicante(g)).sort((a, b) => Number(isPicante(b)) - Number(isPicante(a))).map((g) => g.id);
    const spice = level !== null && all.some(isPicante) ? ` · ${PICANTE[level].name}` : "";
    say({ me: true, text: `${qty > 1 ? `${qty}× ` : ""}${dish.name}${spice}` });
    setText(""); setError(null); setAsking(null);
    go([...jobs, { dish, qty, picks: {}, ask, level }]);
    // Little room over the keyboard and something to choose: put the keyboard away
    if (ask.length && level === null && area && area.height < 440 && matchMedia("(pointer: coarse)").matches) input.current?.blur(); else input.current?.focus();
  };
  const answer = (picks: Picks) => {
    if (!job || !group) return;
    say({ me: true, text: `${job.part ? `${job.part}: ` : ""}${picksText(group, picks) || tr("Sin elegir")}` });
    setText("");
    go([{ ...job, picks, ask: job.ask.slice(1) }, ...jobs.slice(1)]);
  };
  const tapOption = (oid: string, delta = 1) => {
    if (!job || !group) return;
    const o = group.options.find((x) => x.id === oid)!, clean = { ...job.picks };
    if (group.max_select === 1) {
      for (const x of group.options) delete clean[x.id];
      return answer({ ...clean, [oid]: 1 }); // one choice: the tap is the answer
    }
    const now = clean[oid] ?? 0, max = o.max_qty || 1;
    const next = delta < 0 ? now - 1 : now >= max ? (max === 1 ? 0 : now) : group.max_select && countOf(group, clean) >= group.max_select ? now : now + 1;
    if (next > 0) clean[oid] = next; else delete clean[oid];
    setText("");
    setJobs([{ ...job, picks: clean }, ...jobs.slice(1)]);
  };
  const splitSpice = () => job && setJobs([...Array.from({ length: job.qty }, (_, i) => ({ ...job, qty: 1, part: tr("{0} de {1}", i + 1, job.qty) })), ...jobs.slice(1)]);
  const change = (l: Line, g: PosGroup) => {
    const picks = { ...l.picks };
    if (g.max_select === 1) for (const o of g.options) delete picks[o.id];
    setAsking(null); setNoteFor(null);
    setJobs([{ dish: l.dish, qty: l.qty, picks, ask: [g.id], level: null, line: l.id }, ...jobs]);
  };
  const setQty = (l: Line, qty: number) => setLines(qty > 0 ? lines.map((x) => x.id === l.id ? { ...x, qty: Math.min(99, qty) } : x) : lines.filter((x) => x.id !== l.id));
  const saveNote = (id: string, note: string) => {
    setLines(lines.map((l) => l.id === id ? { ...l, note } : l));
    setNoteFor(null); setText("");
  };

  // ───── Sending ─────
  const send = (to: Target) => {
    if (!lines.length || pending) return;
    if (!to) { setAsking("where"); setText(""); router.refresh(); return; } // refresh: which tables are taken now
    setError(null);
    start(async () => {
      let r: Awaited<ReturnType<typeof sendChatOrder>>;
      try {
        r = await sendChatOrder(to, lines.map((l) => ({ id: l.id, productId: l.dish.id, sister: l.dish.sister, quantity: l.qty, note: l.note, options: Object.entries(l.picks).map(([id, quantity]) => ({ id, quantity })) })));
      } catch { r = { error: "No se pudo enviar. Revisa la conexión y toca Enviar otra vez." }; }
      if ("error" in r) return setError(r.error);
      const where = "table" in to ? tr("Mesa {0}", tableName(to) ?? "?") : to.takeaway ? tr("Para llevar · {0}", to.takeaway) : tr("Para llevar");
      say({ text: `${where}\n${lines.map((l) => `${l.qty}× ${l.dish.name}${l.dish.groups.map((g) => groups[g]).filter(Boolean).map((g) => picksText(g, l.picks)).filter(Boolean).map((t) => ` · ${t}`).join("")}${l.note ? ` · ${l.note}` : ""}`).join("\n")}`, sent: { tab: r.tab, table: "table" in to ? to.table : null } });
      setLines([]); setTarget(null); setAsking(null); setNoteFor(null);
    });
  };
  /** With an order waiting only for its table, choosing the table sends it. */
  const choose = (to: NonNullable<Target>) => {
    const sending = asking !== null && lines.length > 0 && !jobs.length && wantsSend;
    say({ me: true, text: "table" in to ? tr("Mesa {0}", tableName(to) ?? "?") : to.takeaway ? tr("Para llevar · {0}", to.takeaway) : tr("Para llevar") });
    setTarget(to); setAsking(null); setText("");
    if (sending) send(to);
  };
  const [wantsSend, setWantsSend] = useState(false);

  // ───── What is being typed ─────
  const typed = text.trim();
  const found = useMemo(() => {
    if (!typed) return { list: [], qty: 1, level: null as number | null };
    const { qty, rest } = readQuantity(typed), whole = findDishes(dishes, rest);
    if (whole.length) return { list: whole, qty, level: null };
    const spice = readPicante(rest);
    return { list: spice.level === null ? [] : findDishes(dishes, spice.rest), qty, level: spice.level };
  }, [typed, dishes]);
  const popular = useMemo(() => dishes.filter((d) => !d.sister && d.sold > 0).sort((a, b) => b.sold - a.sold).slice(0, 10), [dishes]);
  const tableTyped = typed.match(/^(?:mesa|m)?\s*(\d{1,3})$/i)?.[1];
  const tablesFound = tableTyped ? tables.filter((t) => t.name === tableTyped) : [];
  const last = lines[lines.length - 1];
  const looksLikeNote = !!last && typed.length > 2 && (/^(sin|con|poco|poca|extra|bien|aparte|para)\b/i.test(typed) || !found.list.length);
  const optionsShown = group ? group.options.filter((o) => !typed || plain(`${o.name} ${picanteLevel(o.name) >= 0 ? PICANTE[picanteLevel(o.name)].hint : ""}`).includes(plain(typed))) : [];

  const submit = () => {
    if (noteFor) return saveNote(noteFor, typed);
    if (asking === "name") return choose({ takeaway: typed });
    if (group) { if (typed && optionsShown.length) tapOption(optionsShown[0].id); return; }
    if (tablesFound.length) return choose({ table: tablesFound[0].id });
    if (asking === "where") return;
    if (looksLikeNote && !found.list.length) return saveNote(last.id, typed);
    if (found.list.length) pick(found.list[0], found.qty, found.level);
  };
  const placeholder = noteFor ? tr("Ej: sin cebolla") : asking === "name" ? tr("Nombre del cliente") : asking === "where" ? tr("Número de mesa") : group ? tr("Toca una opción o escríbela") : tr("Escribe un plato: pollo, tikka, naan…");

  const bubble = "w-fit max-w-[85%] whitespace-pre-line rounded-2xl px-3.5 py-2 text-[15px] leading-snug";
  const bot = `${bubble} rounded-bl-md border mesa-free text-stone-900`;
  const chip = "rounded-full border border-stone-300 bg-card px-3.5 py-2 text-sm font-semibold text-stone-900 active:bg-stone-200";
  const whereButton = (t: Table) => (
    <button key={t.id} type="button" disabled={pending} onClick={() => choose({ table: t.id })}
      className={`flex min-h-14 flex-col items-center justify-center rounded-xl border ${t.busy ? "border-brand bg-brand text-black" : "border-stone-300 bg-card text-stone-900"}`}>
      <span className="text-xl font-extrabold leading-none">{t.name}</span><span className="mt-1 text-[11px] font-semibold leading-none">{t.busy ? tr("ocupada") : tr("libre")}</span>
    </button>
  );

  return (
    <div style={area ? { "--top": `${area.top}px`, "--high": `${area.height}px` } as React.CSSProperties : undefined}
      className="chat-shell flex flex-col bg-page sm:mx-auto sm:max-w-2xl sm:overflow-hidden sm:rounded-3xl sm:border sm:border-stone-300">
      <header className="flex shrink-0 items-center gap-2 border-b border-stone-200 px-3 py-2">
        <Link prefetch={false} href="/" aria-label={tr("Volver")} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-stone-300 bg-card text-lg text-stone-900 sm:pointer-fine:hidden">←</Link>
        <p className="min-w-0 flex-1 truncate pl-1 text-lg font-bold text-stone-900">{tr("Tomar pedido")}</p>
        <button type="button" onClick={() => { setWantsSend(false); setAsking(asking === "where" ? null : "where"); setText(""); router.refresh(); }}
          className={`max-w-[55%] truncate rounded-full border px-4 py-2 text-sm font-bold ${target ? "border-brand bg-brand text-black" : "border-stone-400 text-stone-900"}`}>{targetName ?? tr("Elegir mesa")}</button>
      </header>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-3" aria-live="polite">
        <p className={bot}>{tr("Hola {0}. Escribe el plato y tócalo en la lista.", name)}</p>
        {log.map((m) => m.sent ? (
          <div key={m.id} className={`${bot} !border-emerald-600`}>
            <p className="font-bold text-emerald-700">✓ {tr("Enviado a cocina")}</p>
            <p className="mt-0.5">{m.text}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {m.sent.table && <button type="button" onClick={() => { setTarget({ table: m.sent!.table! }); input.current?.focus(); }} className={chip}>{tr("Pedir más para esta mesa")}</button>}
              <Link prefetch={false} href={`/cuenta/${m.sent.tab}`} className={chip}>{tr("Ver cuenta")}</Link>
            </div>
          </div>
        ) : <p key={m.id} className={m.me ? `${bubble} ml-auto rounded-br-md bg-brand font-semibold text-black` : bot}>{m.text}</p>)}

        {/* The order so far: always the last thing of the conversation */}
        {lines.length > 0 && !group && asking === null && (
          <section aria-label={tr("Pedido")} className="mesa-free overflow-hidden rounded-2xl rounded-bl-md border sm:max-w-[85%]">
            <p className="px-3.5 pt-2.5 text-sm font-bold text-brand">{targetName ? tr("Pedido · {0}", targetName) : tr("Pedido")}</p>
            <ul className="divide-y divide-stone-300 px-3.5">
              {lines.map((l) => {
                const gs = l.dish.groups.map((g) => groups[g]).filter((g) => g?.options.length);
                return (
                  <li key={l.id} className="flex items-start gap-2 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold leading-snug text-stone-900">{l.dish.name}{l.dish.sister && <span className="ml-1.5 text-xs font-bold text-brand">{sister}</span>}</p>
                      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[13px] font-semibold">
                        {gs.map((g) => { const t = picksText(g, l.picks); return <button key={g.id} type="button" onClick={() => change(l, g)} className={`py-0.5 text-left underline decoration-dotted underline-offset-4 ${t ? "text-stone-900" : "text-stone-600"}`}>{t || `+ ${tr(cleanGroupName(g.name))}`}</button>; })}
                        <button type="button" onClick={() => { setNoteFor(l.id); setText(l.note); input.current?.focus(); }} className={`py-0.5 text-left underline decoration-dotted underline-offset-4 ${l.note ? "text-red-700" : "text-stone-600"}`}>{l.note ? `⚠ ${l.note}` : tr("+ Nota")}</button>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center rounded-lg bg-stone-200 text-stone-900">
                      <button type="button" aria-label={l.qty > 1 ? tr("Quitar uno") : tr("Quitar")} onClick={() => setQty(l, l.qty - 1)} className="h-10 w-9 text-lg font-bold">{l.qty > 1 ? "−" : "✕"}</button>
                      <span className="w-6 text-center font-bold">{l.qty}</span>
                      <button type="button" aria-label={tr("Agregar uno")} onClick={() => setQty(l, l.qty + 1)} className="h-10 w-9 text-lg font-bold">+</button>
                    </div>
                  </li>
                );
              })}
            </ul>
            <p className="border-t border-stone-300 px-3.5 py-2.5 text-[15px] text-stone-900">{targetName ? tr("¿Algo más? Escribe otro plato o envía el pedido a cocina.") : tr("¿Algo más? Escribe otro plato o elige la mesa para enviar.")}</p>
          </section>
        )}
        {noteFor && <p className={bot}>{tr("Nota para {0}:", lines.find((l) => l.id === noteFor)?.dish.name ?? "")}</p>}

        {/* The question being asked */}
        {job && group && (
          <div className={`${bot} !w-full !max-w-full sm:!max-w-[85%]`}>
            <p><b>{job.dish.name}{job.part ? ` (${job.part})` : job.qty > 1 ? ` ×${job.qty}` : ""}</b></p>
            <p className="mb-2">{askTitle(group)}{group.max_select !== 1 && <span className="text-sm text-stone-600"> {least(group) ? tr("elige {0}", least(group) === group.max_select || !group.max_select ? least(group) : `${least(group)} a ${group.max_select}`) : group.max_select ? tr("hasta {0}", group.max_select) : ""} · {countOf(group, job.picks)} ✓</span>}</p>
            <div className="grid grid-cols-2 gap-2">
              {optionsShown.map((o) => {
                const n = job.picks[o.id] ?? 0, level = picanteLevel(o.name);
                return (
                  <div key={o.id} className={`flex items-stretch rounded-xl border-2 ${n ? "border-brand bg-brand text-black" : "border-stone-300 bg-card text-stone-900"}`}>
                    <button type="button" onClick={() => tapOption(o.id)} className="min-h-12 min-w-0 flex-1 px-3 py-1.5 text-left text-sm font-semibold leading-tight">
                      {level < 0 ? <>{n > 1 ? `${n}× ` : ""}{tr(cleanOptionName(o.name))}</> : <><span className="block text-[15px] font-bold">{tr(PICANTE[level].hint)}</span><span className="text-xs text-stone-600">{level} · {PICANTE[level].name} {"🌶️".repeat(level)}</span></>}
                    </button>
                    {n > 0 && (o.max_qty || 1) > 1 && group.max_select !== 1 && <button type="button" aria-label={tr("Quitar uno")} onClick={() => tapOption(o.id, -1)} className="w-10 border-l border-black/20 text-lg font-bold">−</button>}
                  </div>
                );
              })}
            </div>
            {!optionsShown.length && <p className="text-sm text-stone-600">{tr("No hay ninguna opción con ese nombre.")}</p>}
            <div className="mt-2 flex flex-wrap gap-2 empty:hidden">
              {job.qty > 1 && !job.line && isPicante(group) && <button type="button" onClick={splitSpice} className={chip}>{tr("Distinto para cada uno")}</button>}
              {(group.max_select !== 1 || !least(group)) && <button type="button" disabled={countOf(group, job.picks) < least(group)} onClick={() => answer(job.picks)} className="rounded-full bg-emerald-600 px-5 py-2 text-sm font-bold text-white disabled:bg-stone-300 disabled:text-stone-600">{countOf(group, job.picks) ? tr("Seguir") : least(group) ? tr("Seguir") : tr("Sin elegir")}</button>}
              <button type="button" onClick={() => { setJobs(jobs.slice(1)); setText(""); }} className="px-2 py-2 text-sm font-semibold text-stone-600 underline">{job.line ? tr("Volver") : tr("Quitar plato")}</button>
            </div>
          </div>
        )}
        {!group && asking === "where" && (
          <div className={`${bot} !w-full !max-w-full sm:!max-w-[85%]`}>
            <p className="mb-2">{wantsSend && lines.length ? tr("¿Para qué mesa? Al tocarla, el pedido sale a cocina.") : tr("¿Para qué mesa?")}</p>
            <div className="grid grid-cols-5 gap-2">{(tablesFound.length ? tablesFound : tables).map(whereButton)}</div>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" onClick={() => { setAsking("name"); setText(""); input.current?.focus(); }} className={chip}>{tr("Para llevar")}</button>
              <button type="button" onClick={() => setAsking(null)} className="px-2 py-2 text-sm font-semibold text-stone-600 underline">{tr("Volver")}</button>
            </div>
          </div>
        )}
        {!group && asking === "name" && <div className={bot}><p>{tr("Para llevar: ¿a nombre de quién?")}</p><button type="button" onClick={() => choose({ takeaway: "" })} className={`${chip} mt-2`}>{tr("Sin nombre")}</button></div>}
        {error && <p role="alert" className={`${bubble} border border-red-200 bg-red-50 font-semibold text-red-800`}>{tr(error)}</p>}
        <div ref={end} />
      </div>

      {/* The next step is always in sight, whatever the length of the order */}
      {lines.length > 0 && !group && asking === null && !noteFor && !typed && (
        <div className="shrink-0 border-t border-stone-200 p-2.5 pb-1">
          <button type="button" disabled={pending} onClick={() => { setWantsSend(true); send(target); }} className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3.5 text-lg font-bold text-white disabled:opacity-60">
            <Icon name="flame" />{pending ? tr("Enviando…") : targetName ? tr("Enviar a cocina · {0}", targetName) : tr("Elegir mesa y enviar")}</button>
        </div>
      )}

      {/* Under the conversation; on tablets on top, where the keyboard can never cover the list (globals.css) */}
      <div className="chat-typing flex min-h-0 shrink-0 flex-col border-t border-stone-200 bg-page">
        {!noteFor && !group && asking === null && typed && (
          <ul aria-label={tr("Platos encontrados")} className="chat-found overflow-y-auto border-b border-stone-200">
            {tablesFound.map((t) => <li key={t.id}><button type="button" onClick={() => choose({ table: t.id })} className="flex min-h-12 w-full items-center gap-2 border-b border-stone-200 px-4 text-left font-semibold text-stone-900"><Icon name="table" />{tr("Mesa {0}", t.name)}<span className="text-sm font-medium text-stone-600">{t.busy ? tr("ocupada") : tr("libre")}</span></button></li>)}
            {found.list.map((d) => (
              <li key={`${d.sister}${d.id}`}><button type="button" onClick={() => pick(d, found.qty, found.level)} className="flex min-h-12 w-full items-center gap-3 border-b border-stone-200 px-4 py-1.5 text-left active:bg-stone-200">
                <span className="min-w-0 flex-1"><span className="block font-semibold leading-snug text-stone-900">{found.qty > 1 && <span className="text-brand">{found.qty}× </span>}<Marked name={d.name} typed={found.level === null ? readQuantity(typed).rest : readPicante(readQuantity(typed).rest).rest} /></span>
                  <span className="block text-xs text-stone-600">{d.category}{d.sister ? ` · ${sister}` : ""}{found.level !== null && d.groups.some((g) => groups[g] && isPicante(groups[g])) ? ` · ${PICANTE[found.level].name}` : ""}</span></span>
                <span aria-hidden className="text-xl font-bold text-brand">+</span>
              </button></li>
            ))}
            {looksLikeNote && <li><button type="button" onClick={() => saveNote(last.id, typed)} className="flex min-h-12 w-full items-center gap-2 px-4 py-1.5 text-left text-sm font-semibold text-stone-900"><span className="text-red-700">⚠</span>{tr("Nota para {0}: {1}", last.dish.name, typed)}</button></li>}
            {!found.list.length && !tablesFound.length && !looksLikeNote && <li className="px-4 py-3 text-sm text-stone-600">{tr("No encuentro “{0}”. Prueba con otra palabra del plato.", typed)}</li>}
          </ul>
        )}
        {!typed && !group && asking === null && !noteFor && popular.length > 0 && (
          <div aria-label={tr("Más vendidos")} role="group" className="chat-popular no-scrollbar flex gap-2 overflow-x-auto px-3 pt-2">
            {popular.map((d) => <button key={d.id} type="button" onClick={() => pick(d, 1, null)} className={`${chip} shrink-0`}>{d.name}</button>)}
          </div>
        )}
        {noteFor && <div className="no-scrollbar flex gap-2 overflow-x-auto px-3 pt-2">{["Sin cebolla", "Sin cilantro", "Sin ajo", "Salsa aparte", "Para compartir"].map((n) => <button key={n} type="button" onClick={() => saveNote(noteFor, n)} className={`${chip} shrink-0`}>{tr(n)}</button>)}</div>}
        <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="chat-form flex gap-2 p-3">
          <input ref={input} value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} aria-label={placeholder} autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint={noteFor || asking === "name" ? "done" : "next"}
            className="min-w-0 flex-1 rounded-full border border-stone-400 bg-card px-4 py-3 text-base text-stone-900 focus:border-brand focus:outline-none" />
          <button aria-label={tr("Agregar")} className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-brand text-xl font-bold text-black">↑</button>
        </form>
      </div>
    </div>
  );
}

/** The dish with the typed letters in colour. */
function Marked({ name, typed }: { name: string; typed: string }) {
  const words = plain(typed).split(" ").filter(Boolean);
  return <>{name.split(/(\s+)/).map((w, i) => {
    const hit = words.filter((t) => plain(w).startsWith(t)).sort((a, b) => b.length - a.length)[0];
    return hit && plain(w).length === w.length ? <span key={i}><span className="text-brand">{w.slice(0, hit.length)}</span>{w.slice(hit.length)}</span> : w;
  })}</>;
}
