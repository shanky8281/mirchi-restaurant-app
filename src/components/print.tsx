"use client";

import { useT } from "@/components/Lang";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { Printer } from "@/lib/printer";
import { qzPrint, qzPrinter, qzPrinters, setQzPrinter } from "./qz";

/**
 * Printing bills from the browser. Each device decides for itself (saved in this browser):
 *  - "auto": print new orders (delivery, web, Uber…) as soon as they arrive, on this device only
 *  - "onClose": print the bill when closing a cuenta
 * One computer can have the receipt printer (Ajustes): then every "Imprimir", on any device, comes out there.
 */
const KEYS = { auto: "print_auto", onClose: "print_on_close" } as const;
type Prefs = { auto: boolean; onClose: boolean };

const listeners = new Set<() => void>();
const read = (): string => typeof window === "undefined" ? "00" : `${localStorage.getItem(KEYS.auto) === "1" ? 1 : 0}${localStorage.getItem(KEYS.onClose) === "1" ? 1 : 0}`;
function subscribe(fn: () => void) {
  listeners.add(fn);
  window.addEventListener("storage", fn);
  return () => { listeners.delete(fn); window.removeEventListener("storage", fn); };
}

export function setPrintPref(k: keyof Prefs, on: boolean) {
  localStorage.setItem(KEYS[k], on ? "1" : "0");
  if (k === "auto" && on) localStorage.removeItem("print_seeded"); // don't print orders that are already on the board
  listeners.forEach((f) => f());
}

export function usePrintPrefs(): Prefs {
  const v = useSyncExternalStore(subscribe, read, () => "00");
  return { auto: v[0] === "1", onClose: v[1] === "1" };
}

// ── The computer with the receipt printer (src/lib/printer.ts) ──
let printer: Printer | null = null;
const deviceId = () => {
  let id = localStorage.getItem("print_device");
  if (!id) localStorage.setItem("print_device", id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join(""));
  return id;
};
const readPrinter = () => !printer ? "" : `${printer.id === deviceId() ? "here" : "other"}:${printer.name}`;
const setPrinter = (p: Printer | null) => { printer = p; listeners.forEach((f) => f()); };
/** Which computer has the printer: "here", "other" or null (none chosen: every device prints by itself). */
function usePrinter() {
  const [at, ...name] = useSyncExternalStore(subscribe, readPrinter, () => "").split(":");
  return { at: (at || null) as "here" | "other" | null, name: name.join(":") };
}
/** True when bills go to the printer computer and not to a print window of this device. */
export const hasPrinter = () => printer !== null;

/** Tells the browser which computer has the printer. Rendered with the staff menu. */
export function PrinterInfo({ id, name }: { id: string | null; name: string | null }) {
  useEffect(() => { setPrinter(id ? { id, name: name ?? "" } : null); }, [id, name]);
  return null;
}

// Short message after tapping Imprimir on a device without the printer
type Notice = { text: string; arg?: string; printHere?: string } | null;
let notice: Notice = null, noticeTimer: ReturnType<typeof setTimeout> | undefined;
function show(n: Notice) {
  notice = n;
  clearTimeout(noticeTimer);
  if (n) noticeTimer = setTimeout(() => show(null), n.printHere ? 15000 : 4000);
  listeners.forEach((f) => f());
}

/**
 * Print a bill (with its SII boleta when it has one). With a printer computer chosen in Ajustes it always comes out there,
 * with no print window when that computer uses QZ Tray. Without one, this device prints in a small window.
 */
export function printTab(tabId: string, opts: { boleta?: boolean } = {}) {
  if (!printer) return printInWindow(tabId, opts.boleta);
  if (printer.id === deviceId()) return void printInFrame(tabId);
  void send(tabId);
}

async function send(tabId: string) {
  show({ text: "Enviando a la impresora…" });
  try {
    const res = await fetch("/api/print/send", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: tabId }) });
    const r = await res.json() as { sent?: boolean; name?: string | null; error?: string };
    if (r.sent) show({ text: "Se imprime en {0} ✓", arg: r.name ?? "" });
    else if (r.error) show({ text: r.error });
    else show({ text: "El equipo de la impresora ({0}) no responde. Abre la app en ese equipo.", arg: r.name ?? "", printHere: tabId });
  } catch { show({ text: "No se pudo enviar a la impresora. Revisa la conexión.", printHere: tabId }); }
}

/** Small window that prints and closes itself: works on phones, tablets and computers. Needs a tap. */
function printInWindow(tabId: string, boleta = false) {
  // boleta=1: the window waits for the SII boleta being issued and then shows it to print
  window.open(`/imprimir/${tabId}?auto=1&win=1${boleta ? "&boleta=1" : ""}`, `print-${tabId}`, "width=420,height=700");
}

// One print at a time (computers only)
let chain: Promise<void> = Promise.resolve();
const printInFrame = (tabId: string) => chain = chain.then(() => qzPrinter() ? printWithQz(tabId) : openFrame(tabId).then(() => {}));

type FrameResult = { ticket?: string; error?: string } | null;
/** Opens the bill in an off-screen frame, which prints itself; with raw it answers with the ticket for QZ Tray instead. */
function openFrame(tabId: string, raw = false): Promise<FrameResult> {
  return new Promise((resolve) => {
    const f = document.createElement("iframe");
    // Off screen but with a real size: some browsers print a blank page from hidden or zero-size frames
    f.style.cssText = "position:fixed;left:-10000px;top:0;width:80mm;height:1200px;border:0";
    const done = (r: FrameResult) => { window.removeEventListener("message", onMsg); clearTimeout(t); setTimeout(() => f.remove(), 1000); resolve(r); };
    const onMsg = (e: MessageEvent) => { if (e.source === f.contentWindow && e.data?.printed === tabId) done(e.data); };
    const t = setTimeout(() => done(null), 60000);
    window.addEventListener("message", onMsg);
    f.src = `/imprimir/${tabId}?auto=1${raw ? "&raw=1" : ""}`;
    document.body.appendChild(f);
  });
}

async function printWithQz(tabId: string) {
  const r = await openFrame(tabId, true);
  if (!r?.ticket) { show({ text: "No se pudo preparar la cuenta para imprimir.", printHere: tabId }); return; }
  try {
    // QZ Tray closed: say so and keep trying for 5 minutes, the bill comes out as soon as it's open
    for (const until = Date.now() + 5 * 60_000; await qzPrint(r.ticket) === "off";) {
      if (Date.now() > until) return;
      show({ text: "QZ Tray no responde en este equipo. Ábrelo y la cuenta se imprime sola." });
      await new Promise((ok) => setTimeout(ok, 4000));
    }
  } catch (e) {
    console.error("QZ Tray", e);
    show({ text: "La impresora “{0}” no imprimió. Revisa que esté encendida y elegida en Ajustes.", arg: qzPrinter() ?? "", printHere: tabId });
  }
}

/** Calls fn every so often, also while the window is behind others or minimised (Chrome slows down normal timers there). */
function every(seconds: number, fn: () => void) {
  try {
    const url = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${seconds * 1000})`], { type: "text/javascript" }));
    const w = new Worker(url);
    w.onmessage = fn;
    return () => { w.terminate(); URL.revokeObjectURL(url); };
  } catch {
    const t = setInterval(fn, seconds * 1000);
    return () => clearInterval(t);
  }
}

/** Prints what other devices sent here (when this computer has the printer) and new orders ("auto"). Mounted on every staff page. */
export function AutoPrinter() {
  const tr = useT();
  const { auto } = usePrintPrefs();
  const here = usePrinter().at === "here";
  useEffect(() => {
    if (!auto && !here) return;
    let busy = false, turn = 0;
    const printed = new Set<string>(JSON.parse(localStorage.getItem("printed_ids") ?? "[]"));
    const save = () => localStorage.setItem("printed_ids", JSON.stringify([...printed].slice(-300)));
    const tick = async () => {
      if (busy) return;
      busy = true;
      try {
        // Sent bills are asked for every 3 seconds, new orders about every 10
        const orders = auto && (!here || turn++ % 3 === 0);
        const res = await fetch(`/api/print/new?auto=${orders ? 1 : 0}${here ? `&printer=${deviceId()}` : ""}`, { cache: "no-store" });
        if (!res.ok) return;
        const { ids, jobs } = await res.json() as { ids: string[]; jobs: string[] | null };
        if (jobs === null) setPrinter(null); // another computer has the printer now; the next page load says which
        for (const id of jobs ?? []) void printInFrame(id);
        if (!orders) return;
        if (!localStorage.getItem("print_seeded")) { // first run after switching on: skip what's already there
          ids.forEach((id) => printed.add(id)); save(); localStorage.setItem("print_seeded", "1"); return;
        }
        // Several staff tabs may be open on this device: a short lock so each order prints once
        for (const id of ids) {
          if (printed.has(id)) continue;
          const lock = `print_lock_${id}`;
          if (localStorage.getItem(lock)) continue;
          localStorage.setItem(lock, String(Date.now()));
          printed.add(id); save();
          void printInFrame(id);
        }
      } catch { /* offline: try again next time */ } finally { busy = false; }
    };
    void tick();
    return every(here ? 3 : 10, tick);
  }, [auto, here]);
  const n = useSyncExternalStore(subscribe, () => notice, () => null);
  if (!n) return null;
  return (
    <div role="status" className="fixed inset-x-4 bottom-4 z-[60] mx-auto flex max-w-md items-center gap-3 rounded-xl border border-stone-300 bg-card p-4 text-sm font-semibold text-stone-900 shadow-2xl">
      <span className="flex-1">{tr(n.text, n.arg ?? "")}</span>
      {n.printHere && <button onClick={() => { printInWindow(n.printHere!); show(null); }} className="shrink-0 rounded-lg bg-brand px-3 py-2 text-black">{tr("Imprimir aquí")}</button>}
    </div>
  );
}

// ESC/POS: start, "Prueba de impresion OK", feed and cut
const TEST_TICKET = "G0BQcnVlYmEgZGUgaW1wcmVzaW9uIE9LChtkAh1WQgA=";

/** Switches for this device, shown on the dashboard. */
export function PrintSettings() {
  const tr = useT();
  const prefs = usePrintPrefs();
  const at = usePrinter();
  const [name, setName] = useState("Caja");
  const [error, setError] = useState<string | null>(null);
  const choose = async (on: boolean) => {
    setError(null);
    const p = { id: deviceId(), name: name.trim() || "Caja" };
    const r = await fetch("/api/print/printer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...p, on }) }).then((x) => x.json()).catch(() => ({ error: "No se pudo guardar. Revisa la conexión." }));
    if (r.error) setError(r.error); else setPrinter(on ? p : null);
  };
  const row = (k: keyof Prefs, title: string, text: string) => (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-stone-200 bg-card p-3">
      <input type="checkbox" checked={prefs[k]} onChange={(e) => setPrintPref(k, e.target.checked)} className="mt-1 h-5 w-5 shrink-0 accent-brand" />
      <span className="text-sm text-stone-700"><b className="text-stone-900">{tr(title)}</b><br />{tr(text)}</span>
    </label>
  );
  return (
    <div className="space-y-2">
      <div className="rounded-xl border border-stone-200 bg-card p-3 text-sm text-stone-700">
        <label className="flex cursor-pointer items-start gap-3">
          <input type="checkbox" checked={at.at === "here"} onChange={(e) => void choose(e.target.checked)} className="mt-1 h-5 w-5 shrink-0 accent-brand" />
          <span><b className="text-stone-900">{tr("La impresora de boletas está en este equipo")}</b><br />{tr("Todo lo que se imprime desde cualquier equipo, celular o tablet sale aquí. Deja la app abierta en este equipo.")}</span>
        </label>
        {at.at === "here"
          ? <p className="mt-2 pl-8 font-semibold text-emerald-700">{tr("Este equipo imprime todo ({0}).", at.name)}</p>
          : <div className="mt-2 pl-8">
              {at.at === "other" && <p className="mb-2">{tr("Ahora imprime el equipo “{0}”. Si marcas este, reemplaza al otro.", at.name)}</p>}
              <label className="flex items-center gap-2">{tr("Nombre de este equipo")}<input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} className="w-32 rounded-lg border border-stone-300 bg-card px-2 py-1.5" /></label>
            </div>}
        {at.at === "here" && <QzSettings />}
        {error && <p className="mt-2 pl-8 text-red-700">{tr(error)}</p>}
      </div>
      {row("auto", "Imprimir pedidos nuevos al llegar", "Delivery, web y apps. Solo en este equipo: actívalo en el equipo con la impresora y deja la app abierta.")}
      {row("onClose", "Imprimir al cerrar cuenta", "Al cerrar una cuenta se imprime la boleta interna con el detalle.")}
    </div>
  );
}

/** On the computer with the printer: print through QZ Tray, without the print window, in any browser. */
function QzSettings() {
  const tr = useT();
  const chosen = useSyncExternalStore(subscribe, qzPrinter, () => null);
  const [printers, setPrinters] = useState<string[] | null>(null);
  const [state, setState] = useState<"busy" | "off" | "sent" | null>(null);
  const choose = (name: string | null) => { setQzPrinter(name); listeners.forEach((f) => f()); };
  const find = async () => {
    setState("busy");
    try { setPrinters(await qzPrinters()); setState(null); } catch (e) { console.error("QZ Tray", e); setState("off"); }
  };
  const test = async () => {
    setState("busy");
    try { setState(await qzPrint(TEST_TICKET) === "ok" ? "sent" : "off"); } catch (e) { console.error("QZ Tray", e); setState("off"); }
  };
  const btn = "rounded-lg border border-stone-300 px-3 py-2 font-semibold text-stone-900 disabled:opacity-50";
  return (
    <div className="mt-3 ml-8 space-y-3 border-t border-stone-200 pt-3">
      <p><b className="text-stone-900">{tr("Imprimir sin la ventana de impresión (QZ Tray)")}</b><br />{chosen ? tr("Las cuentas salen directo en “{0}”.", chosen) : tr("Funciona en cualquier navegador. Se prepara una sola vez, en este equipo:")}</p>
      {!chosen && <ol className="list-decimal space-y-1.5 pl-5">
        <li>{tr("Instala y abre QZ Tray, si no está:")} <a href="https://qz.io/download/" target="_blank" rel="noreferrer" className="font-semibold underline">qz.io/download</a></li>
        <li><a href="/api/print/qz" download="impresora-qz.crt" className="font-semibold underline">{tr("Descarga el certificado")}</a> {tr("(sirve para los dos restaurantes).")}</li>
        <li>{tr("Clic derecho en el ícono de QZ Tray, junto al reloj → Advanced → Site Manager → + → Browse. Elige el certificado y responde Yes a todo.")}</li>
        <li>{tr("Vuelve aquí y presiona “Buscar impresoras”. Si el navegador pregunta por acceso a otras apps de este equipo, elige Permitir.")}</li>
      </ol>}
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => void find()} disabled={state === "busy"} className={btn}>{tr("Buscar impresoras")}</button>
        {printers && <select value={chosen ?? ""} onChange={(e) => choose(e.target.value || null)} aria-label={tr("Impresora de boletas")} className="rounded-lg border border-stone-300 bg-card px-2 py-2">
          <option value="">{tr("Elige la impresora de boletas")}</option>
          {[...new Set([...(chosen ? [chosen] : []), ...printers])].map((p) => <option key={p}>{p}</option>)}
        </select>}
        {chosen && <button onClick={() => void test()} disabled={state === "busy"} className={btn}>{tr("Imprimir prueba")}</button>}
        {chosen && <button onClick={() => choose(null)} className="px-2 py-2 text-stone-500 underline">{tr("Dejar de usar QZ Tray")}</button>}
      </div>
      {state === "sent" && <p className="font-semibold text-emerald-700">{tr("Prueba enviada a la impresora ✓")}</p>}
      {state === "off" && <p className="text-red-700">{tr("No se pudo usar QZ Tray. Revisa que esté abierto en este equipo, que tenga el certificado y que el navegador tenga permiso para acceder a otras apps.")}</p>}
    </div>
  );
}
