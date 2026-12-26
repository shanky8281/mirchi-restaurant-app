"use client";

/**
 * Printing through QZ Tray, the free program Justo also uses: it runs on the computer with the printer and prints without a
 * print window, from any browser. The browser talks to it directly on that computer; our server only signs (src/lib/print-cert.ts).
 */
const KEY = "print_qz";
/** The printer chosen on this computer, or null when it prints through the browser. */
export const qzPrinter = () => localStorage.getItem(KEY);
export const setQzPrinter = (name: string | null) => { if (name) localStorage.setItem(KEY, name); else localStorage.removeItem(KEY); };

// Redirected = the staff session ended and this is the login page
const text = async (r: Response) => { if (r.redirected) throw new Error("Tu sesión terminó."); if (!r.ok) throw new Error(await r.text()); return r.text(); };

type Qz = typeof import("qz-tray");
let connecting: Promise<Qz> | null = null;
function connect() {
  return connecting ??= (async () => {
    const qz = (await import("qz-tray") as unknown as { default: Qz }).default;
    if (qz.websocket.isActive()) return qz;
    qz.security.setCertificatePromise((resolve, reject) => { fetch("/api/print/qz").then(text).then(resolve, reject); }, { rejectOnFailure: true });
    qz.security.setSignatureAlgorithm("SHA512");
    qz.security.setSignaturePromise((hash) => (resolve, reject) => { fetch("/api/print/qz", { method: "POST", body: hash }).then(text).then(resolve, reject); });
    await qz.websocket.connect();
    return qz;
  })().finally(() => { connecting = null; });
}

/** The printers installed on this computer. Fails when QZ Tray is not open. */
export async function qzPrinters(): Promise<string[]> {
  const found = await (await connect()).printers.find();
  return Array.isArray(found) ? found : [found];
}

/** Sends a finished ticket (base64 ESC/POS). "off" = QZ Tray didn't answer and nothing was sent, so it's safe to try again. */
export async function qzPrint(ticket: string): Promise<"ok" | "off"> {
  let qz;
  try { qz = await connect(); } catch { return "off"; }
  await qz.print(qz.configs.create(qzPrinter()!, { jobName: "Cuenta" }), [{ type: "raw", format: "command", flavor: "base64", data: ticket }]);
  return "ok";
}
