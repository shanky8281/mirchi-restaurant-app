import "server-only";
import { randomUUID } from "node:crypto";
import { q } from "./pos";

/*
 * One computer has the receipt printer. "Imprimir" on any other device leaves the cuenta in print_jobs and that computer
 * prints it. It asks for work every 3 seconds, one short request: the hosting has no room for requests that stay open.
 */
export type Printer = { id: string; name: string };

const PRINTER = "printer_device", SEEN = "printer_seen";
/** Without news from the printer computer for this long, it counts as off. */
const OFFLINE_SECONDS = 45;
const save = (k: string, v: string) => q("INSERT INTO settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v=VALUES(v)", [k, v]);
const now = () => Math.floor(Date.now() / 1000);

async function read(): Promise<{ printer: Printer | null; seen: number }> {
  const v = Object.fromEntries((await q<{ k: string; v: string }>("SELECT k, v FROM settings WHERE k IN (?, ?)", [PRINTER, SEEN])).map((r) => [r.k, r.v]));
  return { printer: v[PRINTER] ? JSON.parse(v[PRINTER]) as Printer : null, seen: Number(v[SEEN] ?? 0) };
}

export const getPrinter = async () => (await read()).printer;

export async function setPrinter(p: Printer) {
  await save(PRINTER, JSON.stringify(p));
  await save(SEEN, String(now()));
}

/** Only the computer that has the printer can take itself off. */
export async function removePrinter(id: string) {
  if ((await getPrinter())?.id === id) await q("DELETE FROM settings WHERE k IN (?, ?)", [PRINTER, SEEN]);
}

export type SendResult = { sent: true; name: string } | { sent: false; name: string | null };

/** Leaves a cuenta to print. Not left when the computer is off: the person is told and can print where they are. */
export async function sendToPrinter(tabId: string): Promise<SendResult> {
  const { printer, seen } = await read();
  if (!printer || now() - seen > OFFLINE_SECONDS) return { sent: false, name: printer?.name ?? null };
  await q("DELETE FROM print_jobs WHERE created_at < NOW() - INTERVAL 1 DAY");
  await q("INSERT INTO print_jobs (tab_id) SELECT id FROM tabs WHERE id=?", [tabId]);
  return { sent: true, name: printer.name };
}

/** For the printer computer: takes the waiting cuentas, each only once. null = another computer has the printer now. */
export async function takeJobs(id: string): Promise<string[] | null> {
  const { printer, seen } = await read();
  if (printer?.id !== id) return null;
  if (now() - seen >= 15) await save(SEEN, String(now()));
  const [waiting] = await q("SELECT 1 FROM print_jobs WHERE taken_by IS NULL LIMIT 1");
  if (!waiting) return [];
  const take = randomUUID();
  // Older ones are not printed: nobody is waiting for them any more
  await q("UPDATE print_jobs SET taken_by=? WHERE taken_by IS NULL AND created_at >= NOW() - INTERVAL 5 MINUTE", [take]);
  return (await q<{ tab_id: string }>("SELECT tab_id FROM print_jobs WHERE taken_by=? ORDER BY id", [take])).map((r) => r.tab_id);
}
