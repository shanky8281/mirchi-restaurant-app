"use client";

import { useT } from "@/components/Lang";
import { useLive } from "@/components/live";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

/**
 * Printing bills from the browser. Each device decides for itself (saved in this browser):
 *  - "auto": print new orders (delivery, web, Uber…) as soon as they arrive, on this device only
 *  - "onClose": print the bill when closing a cuenta
 * The bill is printed from a hidden frame with /imprimir/<id>. For printing without the print window,
 * open Chrome with --kiosk-printing and set the receipt printer as the default printer.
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

/** Opens the SII boleta of a cuenta (80 mm, with the timbre) to print. */
export function printBoleta(tabId: string) {
  window.open(`/imprimir/${tabId}?win=1`, `boleta-${tabId}`, "width=420,height=700");
}

export function usePrintPrefs(): Prefs {
  const v = useSyncExternalStore(subscribe, read, () => "00");
  return { auto: v[0] === "1", onClose: v[1] === "1" };
}

/**
 * Print a bill. When a person taps a button we open the bill in a small window and print it there:
 * this works on phones, tablets and computers. Automatic printing (no tap) uses a hidden frame,
 * which only works on computers (best with Chrome --kiosk-printing).
 */
export function printTab(tabId: string, opts: { auto?: boolean; boleta?: boolean } = {}) {
  if (!opts.auto) {
    // boleta=1: the window waits for the SII boleta being issued and then shows it to print
    const w = window.open(`/imprimir/${tabId}?auto=1&win=1${opts.boleta ? "&boleta=1" : ""}`, `print-${tabId}`, "width=420,height=700");
    if (w) return Promise.resolve();
  }
  return printInFrame(tabId);
}

// One print at a time, each in its own off-screen frame
let chain: Promise<void> = Promise.resolve();
function printInFrame(tabId: string) {
  chain = chain.then(() => new Promise<void>((resolve) => {
    const f = document.createElement("iframe");
    // Off screen but with a real size: some browsers print a blank page from hidden or zero-size frames
    f.style.cssText = "position:fixed;left:-10000px;top:0;width:80mm;height:1200px;border:0";
    const done = () => { window.removeEventListener("message", onMsg); clearTimeout(t); setTimeout(() => f.remove(), 1000); resolve(); };
    const onMsg = (e: MessageEvent) => { if (e.data?.printed === tabId) done(); };
    const t = setTimeout(done, 60000);
    window.addEventListener("message", onMsg);
    f.src = `/imprimir/${tabId}?auto=1`;
    document.body.appendChild(f);
  }));
  return chain;
}

/** Watches for new orders and prints them, when "auto" is on for this device. Mounted on every staff page. */
export function AutoPrinter() {
  const { auto } = usePrintPrefs();
  const check = useRef<() => void>(() => {});
  useLive(() => check.current(), { on: auto, background: true });
  useEffect(() => {
    if (!auto) return;
    let stop = false, busy = false, again = false;
    const printed = new Set<string>(JSON.parse(localStorage.getItem("printed_ids") ?? "[]"));
    const save = () => localStorage.setItem("printed_ids", JSON.stringify([...printed].slice(-300)));
    const tick = async () => {
      try {
        const res = await fetch("/api/print/new", { cache: "no-store" });
        if (!res.ok) return;
        const ids: string[] = (await res.json()).ids ?? [];
        if (!localStorage.getItem("print_seeded")) { // first run after switching on: skip what's already there
          ids.forEach((id) => printed.add(id)); save(); localStorage.setItem("print_seeded", "1"); return;
        }
        // Several staff tabs may be open on this device: a short lock so each order prints once
        for (const id of ids) {
          if (printed.has(id) || stop) continue;
          const lock = `print_lock_${id}`;
          if (localStorage.getItem(lock)) continue;
          localStorage.setItem(lock, String(Date.now()));
          printed.add(id); save();
          await printTab(id, { auto: true });
        }
      } catch { /* offline: try again next time */ }
    };
    // One at a time; what arrives meanwhile is looked at afterwards
    check.current = async () => {
      if (busy) { again = true; return; }
      busy = true;
      do { again = false; await tick(); } while (again && !stop);
      busy = false;
    };
    check.current();
    const timer = setInterval(() => check.current(), 60_000); // safety net
    return () => { stop = true; check.current = () => {}; clearInterval(timer); };
  }, [auto]);
  return null;
}

/** Switches for this device, shown on the dashboard. */
export function PrintSettings() {
  const tr = useT();
  const prefs = usePrintPrefs();
  const [help, setHelp] = useState(false);
  const row = (k: keyof Prefs, title: string, text: string) => (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-stone-200 bg-card p-3">
      <input type="checkbox" checked={prefs[k]} onChange={(e) => setPrintPref(k, e.target.checked)} className="mt-1 h-5 w-5 accent-brand" />
      <span className="text-sm text-stone-700"><b className="text-stone-900">{tr(title)}</b><br />{tr(text)}</span>
    </label>
  );
  return (
    <div className="space-y-2">
      {row("auto", "Imprimir pedidos nuevos al llegar", "Delivery, web y apps. Solo en este equipo: actívalo en el equipo con la impresora y deja la app abierta.")}
      {row("onClose", "Imprimir al cerrar cuenta", "Al cerrar una cuenta se imprime la boleta interna con el detalle.")}
      <button onClick={() => setHelp(!help)} className="text-xs font-semibold text-stone-500 underline">{tr("¿Imprimir sin la ventana de impresión?")}</button>
      {help && <p className="rounded-xl bg-stone-50 p-3 text-xs text-stone-600">{tr("Pon la impresora de boletas como predeterminada y abre Chrome con la opción")}{" "}<code>--kiosk-printing</code>{" "}{tr("(en el acceso directo de Chrome: Propiedades → Destino, agrega")}{" "}<code>--kiosk-printing</code>{" "}{tr("al final). Así imprime directo, sin preguntar.")}</p>}
    </div>
  );
}
