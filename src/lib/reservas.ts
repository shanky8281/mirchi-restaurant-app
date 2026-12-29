import "server-only";
import { randomBytes, randomInt, randomUUID } from "node:crypto";
import type { RowDataPacket } from "mysql2";
import { BRAND } from "./brand";
import { currentCustomerId } from "./customers";
import { cleanEmail } from "./email";
import { getShopHours } from "./hours";
import { emailHtml, getEmailConfig, sendEmail, waNumber } from "./marketing";
import { db, getSetting, q } from "./pos";
import { HOLDS, OCCASIONS, RESERVA_DEFAULT, longDay, peak, people, openSlots, type Reserva, type ReservaBlock, type ReservaConfig, type ReservaStatus, type Slot } from "./reserva-rules";
import { nowInRestaurant, toHHMM } from "./schedule";
import { getSiteInfo } from "./site";
import { addDays, chileYmd } from "./time";

/** Table reservations of this restaurant: the website and the staff app use the same database. */
export class ReservaError extends Error {}

const KEY = "reservas_config";
const int = (v: unknown, min: number, max: number, def: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def; };

export function cleanConfig(raw: Partial<ReservaConfig>): ReservaConfig {
  const d = RESERVA_DEFAULT;
  const hours = (Array.isArray(raw.hours) ? raw.hours : d.hours).slice(0, 12).map((h) => ({
    days: [...new Set((h.days ?? []).map(Number).filter((x) => x >= 1 && x <= 7))].sort(), from: int(h.from, 0, 1435, 720), to: int(h.to, 0, 1435, 1260),
  })).filter((h) => h.days.length && h.from <= h.to);
  return {
    on: raw.on ?? d.on, hours, step: int(raw.step, 10, 240, d.step), duration: int(raw.duration, 15, 600, d.duration), notice: int(raw.notice, 0, 10080, d.notice),
    daysAhead: int(raw.daysAhead, 1, 180, d.daysAhead), maxParty: int(raw.maxParty, 1, 200, d.maxParty), seats: raw.seats ? int(raw.seats, 1, 2000, 40) : null,
    confirmFrom: int(raw.confirmFrom, 0, 200, 0), remind: int(raw.remind, 0, 48, d.remind),
    before: String(raw.before ?? "").trim().slice(0, 400), after: String(raw.after ?? "").trim().slice(0, 400), notify: cleanEmail(raw.notify) ?? "",
  };
}
export async function reservaConfig(): Promise<ReservaConfig> {
  try { return cleanConfig(JSON.parse((await getSetting(KEY)) ?? "{}")); } catch { return RESERVA_DEFAULT; }
}
export async function saveReservaConfig(c: Partial<ReservaConfig>) {
  await db().query("INSERT INTO settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v=VALUES(v)", [KEY, JSON.stringify(cleanConfig(c))]);
}

/** Seats of all the tables (used when no limit was set). */
export async function totalSeats() {
  return Number((await q<{ n: number }>("SELECT COALESCE(SUM(max_capacity),0) AS n FROM dining_tables WHERE active=1"))[0]?.n ?? 0);
}

type Row = Omit<Reserva, "tables" | "tabId" | "cancelledBy" | "isNew"> & { table_ids: string; tab_id: string | null; cancelled_by: Reserva["cancelledBy"]; is_new: number };
const COLS = `id, token, code, DATE_FORMAT(day,'%Y-%m-%d') AS day, minute, duration, party, name, phone, email, note, occasion, status, table_ids, source, tab_id, cancelled_by, (seen_at IS NULL) AS is_new`;
const toReserva = ({ table_ids, tab_id, cancelled_by, is_new, ...r }: Row): Reserva => ({ ...r, tables: table_ids ? table_ids.split(",") : [], tabId: tab_id, cancelledBy: cancelled_by, isNew: !!is_new });

export async function reservasOf(day: string): Promise<Reserva[]> {
  return (await q<Row>(`SELECT ${COLS} FROM reservations WHERE day=? ORDER BY minute, created_at`, [day])).map(toReserva);
}
export async function reservaById(id: string): Promise<Reserva | null> {
  const r = (await q<Row>(`SELECT ${COLS} FROM reservations WHERE id=?`, [id]))[0];
  return r ? toReserva(r) : null;
}
export async function reservaByToken(token: string): Promise<Reserva | null> {
  if (!/^[\w-]{16,40}$/.test(token)) return null;
  const r = (await q<Row>(`SELECT ${COLS} FROM reservations WHERE token=?`, [token]))[0];
  return r ? toReserva(r) : null;
}
export async function findReservas(text: string): Promise<Reserva[]> {
  const t = text.trim().slice(0, 60), digits = t.replace(/\D/g, "");
  return (await q<Row>(`SELECT ${COLS} FROM reservations WHERE day >= ? AND (name LIKE ? OR code=? ${digits.length >= 4 ? "OR phone LIKE ?" : ""}) ORDER BY day, minute LIMIT 50`,
    [chileYmd(), `%${t.replace(/[%_\\]/g, "\\$&")}%`, t.toUpperCase(), ...(digits.length >= 4 ? [`%${digits}%`] : [])])).map(toReserva);
}
/** People with a reservation on each of the coming days. */
export async function countsByDay(from: string, to: string): Promise<Record<string, number>> {
  const rows = await q<{ d: string; n: number }>("SELECT DATE_FORMAT(day,'%Y-%m-%d') AS d, COUNT(*) AS n FROM reservations WHERE day BETWEEN ? AND ? AND status IN (?) GROUP BY day", [from, to, HOLDS]);
  return Object.fromEntries(rows.map((r) => [r.d, Number(r.n)]));
}
export async function blocksOf(from: string, to = from): Promise<ReservaBlock[]> {
  return q<ReservaBlock>("SELECT id, DATE_FORMAT(day,'%Y-%m-%d') AS day, from_minute AS `from`, to_minute AS `to`, reason FROM reservation_blocks WHERE day BETWEEN ? AND ? ORDER BY day, from_minute", [from, to]);
}
export async function addBlock(day: string, from: number | null, to: number | null, reason: string) {
  await db().query("INSERT INTO reservation_blocks (id, day, from_minute, to_minute, reason) VALUES (?,?,?,?,?)", [randomUUID(), day, from, to, reason.trim().slice(0, 120) || null]);
}
export const removeBlock = (id: string) => db().query("DELETE FROM reservation_blocks WHERE id=?", [id]);

/** Minutes from now until a time in the restaurant (negative = it passed). */
export function minutesUntil(day: string, minute: number) {
  const days = Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${chileYmd()}T00:00:00Z`)) / 86_400_000);
  return days * 1440 + minute - nowInRestaurant().minute;
}
const validDay = (d: unknown): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T12:00:00Z`));

/** Times a customer can choose on a day. */
export async function availability(day: string, party: number, except?: string): Promise<{ slots: Slot[]; closed: string | null }> {
  if (!validDay(day)) return { slots: [], closed: null };
  const c = await reservaConfig();
  const today = chileYmd();
  if (!c.on || day < today || day > addDays(today, c.daysAhead)) return { slots: [], closed: null };
  const [shop, taken, blocks, all] = await Promise.all([getShopHours(), reservasOf(day), blocksOf(day), c.seats ?? totalSeats()]);
  const holds = taken.filter((r) => HOLDS.includes(r.status) && r.id !== except);
  const whole = blocks.find((b) => b.from == null);
  if (whole) return { slots: [], closed: whole.reason ?? "" };
  const slots = openSlots(c, shop, day).filter((m) => minutesUntil(day, m) >= c.notice && !blocks.some((b) => m >= b.from! && m < b.to!))
    .map((m) => ({ minute: m, free: !all || peak(holds, m, m + c.duration) + party <= all }));
  return { slots, closed: null };
}

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export type ReservaInput = { day: string; minute: number; party: number; name: string; phone: string; email?: string; note?: string; occasion?: string };

function cleanInput(i: ReservaInput, needPhone: boolean) {
  const name = String(i.name ?? "").trim().slice(0, 120), phone = waNumber(String(i.phone ?? ""));
  if (!name) throw new ReservaError("Escribe el nombre.");
  if (!phone && (needPhone || String(i.phone ?? "").trim())) throw new ReservaError("Escribe un teléfono válido, por ejemplo +56 9 1234 5678.");
  if (!validDay(i.day)) throw new ReservaError("Elige el día.");
  const minute = Math.round(Number(i.minute)), party = Math.round(Number(i.party));
  if (!(minute >= 0 && minute < 1440)) throw new ReservaError("Elige la hora.");
  if (!(party >= 1 && party <= 200)) throw new ReservaError("Elige cuántas personas son.");
  const typed = String(i.email ?? "").trim(), email = cleanEmail(typed);
  if (typed && !email) throw new ReservaError("Revisa el correo.");
  return { name, phone: phone ? `+${phone}` : "", email, day: i.day, minute, party, note: String(i.note ?? "").trim().slice(0, 500) || null,
    occasion: OCCASIONS.includes(String(i.occasion)) ? String(i.occasion) : null };
}

let queue: Promise<unknown> = Promise.resolve();
/** One reservation at a time per restaurant, so two customers never get the last seats: in line inside this process
 *  (a waiting one must not use up the database connections), and a database lock between the website and the staff app. */
function alone<T>(run: () => Promise<T>): Promise<T> {
  const mine = queue.then(() => locked(run));
  queue = mine.catch(() => {});
  return mine;
}
async function locked<T>(run: () => Promise<T>): Promise<T> {
  const conn = await db().getConnection();
  const name = `reservas-${BRAND.key}`;
  try {
    const [rows] = await conn.query<RowDataPacket[]>("SELECT GET_LOCK(?, 8) AS ok", [name]);
    if (!rows[0]?.ok) throw new ReservaError("Hay muchas reservas en este momento. Intenta de nuevo.");
    try { return await run(); } finally { await conn.query("DO RELEASE_LOCK(?)", [name]); }
  } finally { conn.release(); }
}

async function insert(d: ReturnType<typeof cleanInput>, x: { duration: number; status: ReservaStatus; source: "web" | "local"; staff?: string }) {
  const id = randomUUID(), token = randomBytes(15).toString("base64url"), code = "R" + Array.from({ length: 4 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join("");
  await db().query(`INSERT INTO reservations (id, token, code, day, minute, duration, party, name, phone, email, note, occasion, status, source, staff_name, seen_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,${x.source === "web" ? "NULL" : "NOW()"})`,
    [id, token, code, d.day, d.minute, x.duration, d.party, d.name, d.phone, d.email, d.note, d.occasion, x.status, x.source, x.staff ?? null]);
  return (await reservaById(id))!;
}

/** From the website: follows all the rules. */
export async function bookOnline(input: ReservaInput): Promise<Reserva> {
  const c = await reservaConfig();
  if (!c.on) throw new ReservaError("Por ahora no tomamos reservas por la web.");
  const d = cleanInput(input, true);
  if (d.party > c.maxParty) throw new ReservaError(`Para más de ${c.maxParty} personas, llámanos.`);
  const customerId = await currentCustomerId().catch(() => null);
  const r = await alone(async () => {
    const mine = await q<{ day: string; minute: number }>("SELECT DATE_FORMAT(day,'%Y-%m-%d') AS day, minute FROM reservations WHERE phone=? AND day>=? AND status IN ('pending','confirmed')", [d.phone, chileYmd()]);
    if (mine.some((m) => m.day === d.day && m.minute === d.minute)) throw new ReservaError("Ya tienes una reserva a esa hora con este teléfono.");
    if (mine.length >= 4) throw new ReservaError("Ya tienes varias reservas con este teléfono. Llámanos si necesitas otra.");
    const slot = (await availability(d.day, d.party)).slots.find((s) => s.minute === d.minute);
    if (!slot?.free) throw new ReservaError("Esa hora ya no está disponible. Elige otra.");
    return insert(d, { duration: c.duration, status: c.confirmFrom && d.party >= c.confirmFrom ? "pending" : "confirmed", source: "web" });
  });
  void rememberCustomer(r, customerId);
  void mail(r, r.status === "pending" ? "received" : "confirmed");
  if (c.notify) void mail(r, "staff", c.notify);
  return r;
}

/** Taken by the staff (phone, WhatsApp or at the door): the staff may go over the limits. */
export async function bookLocal(input: ReservaInput, staff: string): Promise<Reserva> {
  const c = await reservaConfig(), d = cleanInput(input, false);
  if (d.day < chileYmd()) throw new ReservaError("Ese día ya pasó.");
  const r = await insert(d, { duration: c.duration, status: "confirmed", source: "local", staff });
  void rememberCustomer(r);
  void mail(r, "confirmed");
  return r;
}

export async function changeReserva(id: string, input: ReservaInput) {
  const old = await reservaById(id), d = cleanInput(input, false);
  if (!old || !["pending", "confirmed"].includes(old.status)) throw new ReservaError("Esta reserva ya no se puede cambiar.");
  const moved = old.day !== d.day || old.minute !== d.minute;
  // Another time: the tables chosen before may be taken then
  await db().query("UPDATE reservations SET day=?, minute=?, party=?, name=?, phone=?, email=?, note=?, occasion=?, table_ids=IF(?, '', table_ids), reminded_at=IF(?, NULL, reminded_at) WHERE id=?",
    [d.day, d.minute, d.party, d.name, d.phone, d.email, d.note, d.occasion, moved, moved, id]);
  if (moved || old.party !== d.party) void mail((await reservaById(id))!, "changed");
}

export async function setReservaStatus(id: string, status: "confirmed" | "noshow" | "cancelled") {
  const from: ReservaStatus[] = status === "confirmed" ? ["pending", "noshow", "cancelled"] : ["pending", "confirmed"];
  const [res] = await db().query("UPDATE reservations SET status=?, cancelled_by=?, seen_at=NOW() WHERE id=? AND status IN (?)", [status, status === "cancelled" ? "local" : null, id, from]);
  if (!(res as { affectedRows: number }).affectedRows) return;
  const r = await reservaById(id);
  if (r && status !== "noshow" && minutesUntil(r.day, r.minute) > 0) void mail(r, status);
}

export async function cancelByCustomer(token: string) {
  const r = await reservaByToken(token);
  if (!r || !["pending", "confirmed"].includes(r.status) || minutesUntil(r.day, r.minute) <= 0) throw new ReservaError("Esta reserva ya no se puede cancelar aquí. Llámanos.");
  await db().query("UPDATE reservations SET status='cancelled', cancelled_by='cliente', seen_at=NULL WHERE id=? AND status IN ('pending','confirmed')", [r.id]);
  void mail(r, "cancelled");
}

export async function setReservaTables(id: string, tables: string[]) {
  const r = await reservaById(id);
  if (!r || !["pending", "confirmed"].includes(r.status)) throw new ReservaError("Esta reserva ya no se puede cambiar.");
  const known = tables.length ? await q<{ id: string; name: string }>("SELECT id, name FROM dining_tables WHERE id IN (?)", [tables]) : [];
  const other = (await reservasOf(r.day)).find((o) => o.id !== id && ["pending", "confirmed"].includes(o.status) && o.minute < r.minute + r.duration && o.minute + o.duration > r.minute && o.tables.some((t) => tables.includes(t)));
  if (other) throw new ReservaError(`La mesa ${known.find((k) => other.tables.includes(k.id))?.name ?? ""} ya está para ${other.name} a las ${toHHMM(other.minute)}.`);
  await db().query("UPDATE reservations SET table_ids=? WHERE id=?", [known.map((k) => k.id).join(",").slice(0, 900), id]);
}

export const markReservasSeen = (ids: string[]) => ids.length ? db().query("UPDATE reservations SET seen_at=NOW() WHERE id IN (?) AND seen_at IS NULL", [ids]) : null;

/** For the menu badge: web reservations nobody has looked at and the ones waiting for an answer. */
export async function reservasWaiting(): Promise<number> {
  try { return Number((await q<{ n: number }>("SELECT COUNT(*) AS n FROM reservations WHERE day>=? AND (status='pending' OR (seen_at IS NULL AND source='web'))", [chileYmd()]))[0]?.n ?? 0); }
  catch { return 0; }
}
/** For the sound: changes when a customer reserves on the website. */
export async function webReservasToday(): Promise<number> {
  try { return Number((await q<{ n: number }>("SELECT COUNT(*) AS n FROM reservations WHERE source='web' AND created_at >= NOW() - INTERVAL 1 DAY"))[0]?.n ?? 0); }
  catch { return 0; }
}
/** Next reservation of each table in the coming two hours (Mesas). */
export async function nextByTable(): Promise<Record<string, { name: string; minute: number; party: number }>> {
  const out: Record<string, { name: string; minute: number; party: number }> = {};
  try {
    for (const r of await reservasOf(chileYmd())) {
      const left = minutesUntil(r.day, r.minute);
      if (r.status !== "confirmed" && r.status !== "pending") continue;
      if (left > 120 || left < -30) continue;
      for (const t of r.tables) out[t] ??= { name: r.name, minute: r.minute, party: r.party };
    }
  } catch (e) { console.error("nextByTable", (e as Error).message); }
  return out;
}

/** People who reserve are in Clientes too. */
async function rememberCustomer(r: Reserva, customerId: string | null = null) {
  try {
    if (!r.phone && !r.email) return;
    let id = customerId;
    if (!id && r.phone) id = (await q<{ id: string; phone: string }>("SELECT id, phone FROM customers WHERE phone LIKE ? ORDER BY created_at LIMIT 200", [`%${r.phone.slice(-4)}`])).find((c) => `+${waNumber(c.phone)}` === r.phone)?.id ?? null;
    if (!id && r.email) id = (await q<{ id: string }>("SELECT id FROM customers WHERE email=?", [r.email]))[0]?.id ?? null;
    if (id) await db().query("UPDATE customers SET phone=COALESCE(NULLIF(phone,''), NULLIF(?, '')), name=COALESCE(NULLIF(name,''), ?), updated_at=NOW() WHERE id=?", [r.phone, r.name, id]);
    else {
      id = randomUUID();
      // Not asked about promotions: no campaigns
      await db().query("INSERT INTO customers (id, name, email, phone, source, marketing_ok, updated_at) VALUES (?,?,?,?,'reserva',0,NOW())", [id, r.name, r.email, r.phone || null]);
    }
    await db().query("UPDATE reservations SET customer_id=? WHERE id=?", [id, r.id]);
  } catch (e) { console.error("reserva customer", (e as Error).message); }
}

// ───────── Emails (only when Brevo is set up in Marketing) ─────────
export const reservaLink = (token: string) => `https://${BRAND.domain}/pedir/reservar/${token}`;
type Mail = "received" | "confirmed" | "changed" | "cancelled" | "reminder" | "staff";
const SUBJECT: Record<Mail, string> = { received: "Recibimos tu reserva", confirmed: "Tu mesa está reservada", changed: "Tu reserva cambió", cancelled: "Tu reserva fue cancelada", reminder: "Te esperamos hoy", staff: "Nueva reserva" };

async function mail(r: Reserva, kind: Mail, to = r.email) {
  try {
    if (!to) return;
    const cfg = await getEmailConfig();
    if (!cfg.apiKey || !cfg.fromEmail) return;
    const [site, c] = await Promise.all([getSiteInfo(), reservaConfig()]);
    const staff = kind === "staff", address = site.address || BRAND.address;
    const body = [
      staff ? `${r.name} (${r.phone}) reservó por la web.` : `Hola ${r.name.split(" ")[0]}:`,
      kind === "received" && "Te confirmaremos pronto si tenemos mesa.",
      kind === "cancelled" && "Tu reserva quedó cancelada. Si fue un error, puedes hacer otra en nuestra web.",
      `${longDay(r.day)}, ${toHHMM(r.minute)}\n${people(r.party)}\nCódigo ${r.code}${r.occasion ? `\n${r.occasion}` : ""}${r.note ? `\nNota: ${r.note}` : ""}`,
      !staff && kind !== "cancelled" && address && `Te esperamos en ${address}.`,
      !staff && kind === "confirmed" && c.after,
    ].filter(Boolean).join("\n\n");
    const url = staff ? `${BRAND.staffOrigin}/reservas?dia=${r.day}` : reservaLink(r.token);
    const subject = `${SUBJECT[kind]}, ${longDay(r.day)} a las ${toHHMM(r.minute)}`;
    await sendEmail(cfg, { email: to, name: staff ? null : r.name }, subject, emailHtml({ subject, body, button_text: staff ? "Abrir Reservas" : "Ver mi reserva", button_url: url }, null, null), null, "reserva");
  } catch (e) { console.error("reserva email", (e as Error).message); }
}

let lastReminder = 0;
/** Reminder emails, at most once a minute, while the staff app is open. */
export async function sendReservaReminders() {
  if (Date.now() - lastReminder < 60_000) return;
  lastReminder = Date.now();
  const c = await reservaConfig();
  if (!c.remind) return;
  const today = chileYmd();
  const rows = await q<Row & { age: number }>(`SELECT ${COLS}, TIMESTAMPDIFF(MINUTE, created_at, NOW()) AS age FROM reservations WHERE day BETWEEN ? AND ? AND status='confirmed' AND email IS NOT NULL AND reminded_at IS NULL`, [today, addDays(today, 2)]);
  for (const row of rows) {
    const left = minutesUntil(row.day, row.minute);
    // Nobody needs a reminder of a table they just reserved
    if (left <= 0 || left > c.remind * 60 || Number(row.age) < 60) continue;
    const [res] = await db().query("UPDATE reservations SET reminded_at=NOW() WHERE id=? AND reminded_at IS NULL", [row.id]);
    if ((res as { affectedRows: number }).affectedRows) await mail(toReserva(row), "reminder");
  }
}
