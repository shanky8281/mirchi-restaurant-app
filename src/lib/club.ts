import "server-only";
import { createHmac, randomInt, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { BRAND, SISTER } from "./brand";
import { cleanEmail } from "./email";
import { isDeliveryFee } from "./bill";
import { sisterNet } from "./cuenta-status";
import { customerSecret } from "./customers";
import { waNumber } from "./marketing";
import { db, getSetting, getTab, lineTotal, q } from "./pos";
import { callSister, sisterReady } from "./sister";
import { CLUB_HOME, DEFAULT_CLUB, LEVELS, doublesNow, levelOf, type ClubConfig, type ClubMember, type ClubMove, type ClubRow, type Division, type Reward } from "./club-rules";

/**
 * One club for both restaurants. The members and their points live in one database, the one of CLUB_HOME (Casa Aji).
 * Every operation is a ClubOp: that app runs it directly, and the other one sends it through the signed calls
 * between the two apps (src/lib/sister.ts).
 *
 * Points are never written by the cash register: a closed bill is reported afterwards (pushClub), again and again until
 * it is confirmed, so a connection problem never loses points nor delays a payment. Each move has a unique `ref`,
 * so reporting the same bill twice counts once.
 */

const HOME = BRAND.key === CLUB_HOME;
const CONFIG_KEY = "club_config";

/** A problem the person can read and fix (wrong PIN, not enough points...). */
export class ClubError extends Error {}

type Earn = { ref: string; brand: string; amount: number; at: number; memberId?: string | null; phone?: string | null };
export type JoinInput = { name: string; phone: string; email?: string | null; birth?: string | null; marketing: boolean; pin?: string | null };
export type ClubOp =
  | { do: "config" }
  | { do: "saveConfig"; config: ClubConfig }
  | { do: "join"; brand: string; input: JoinInput }
  | { do: "login"; phone: string; pin: string }
  | { do: "get"; id: string }
  | { do: "find"; text: string }
  | { do: "earn"; items: Earn[] }
  | { do: "redeem"; id: string; reward: string; ref: string; brand: string }
  | { do: "refund"; refs: string[] }
  | { do: "adjust"; id: string; points: number; note: string; brand: string }
  | { do: "newPin"; id: string }
  | { do: "list"; search: string; division: Division | null; all?: boolean };

/** Runs an operation where the club lives. */
export async function club<T>(op: ClubOp, timeout = 6000): Promise<T> {
  if (HOME) return (await runClub(op)) as T;
  if (!sisterReady()) throw new Error("El club todavía no está conectado con la otra app.");
  const r = await callSister<{ result?: T; error?: string }>({ op: "club", club: op }, timeout);
  if (r.error) throw new ClubError(r.error);
  return r.result as T;
}

/** Asked by the other app. */
export async function clubForSister(op: ClubOp): Promise<{ result?: unknown; error?: string }> {
  if (!HOME) return { error: "El club se guarda en la otra app." };
  try { return { result: await runClub(op) }; }
  catch (e) { if (e instanceof ClubError) return { error: e.message }; throw e; }
}

async function runClub(op: ClubOp): Promise<unknown> {
  switch (op.do) {
    case "config": return readConfig();
    case "saveConfig": return writeConfig(op.config);
    case "join": return join(op.brand, op.input);
    case "login": return login(op.phone, op.pin);
    case "get": return memberDetail(op.id);
    case "find": return find(op.text);
    case "earn": return earn(op.items);
    case "redeem": return redeem(op.id, op.reward, op.ref, op.brand);
    case "refund": return refund(op.refs);
    case "adjust": return adjust(op);
    case "newPin": return newPin(op.id);
    case "list": return list(op.search, op.division, !!op.all);
  }
}

// ───────── Rules ─────────
const int = (v: unknown, min: number, max: number, or: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : or; };

async function readConfig(): Promise<ClubConfig> {
  try { return cleanConfig({ ...DEFAULT_CLUB, ...JSON.parse((await getSetting(CONFIG_KEY)) ?? "{}") }); } catch { return DEFAULT_CLUB; }
}

function cleanConfig(c: ClubConfig): ClubConfig {
  const medio = int(c.medio, 1, 1_000_000, DEFAULT_CLUB.medio);
  return {
    on: !!c.on, rate: int(c.rate, 1, 1000, DEFAULT_CLUB.rate), medio, picante: int(c.picante, medio + 1, 2_000_000, Math.max(medio + 1, DEFAULT_CLUB.picante)),
    birthday: LEVELS.some((l) => l.key === c.birthday) ? c.birthday : null,
    gift: { on: !!c.gift?.on, name: String(c.gift?.name ?? "").trim().slice(0, 80) || DEFAULT_CLUB.gift.name, value: int(c.gift?.value, 0, 1_000_000, 0) },
    rewards: (Array.isArray(c.rewards) ? c.rewards : []).slice(0, 30).map((r) => ({
      id: String(r.id || randomUUID()).slice(0, 36), name: String(r.name ?? "").trim().slice(0, 80), points: int(r.points, 1, 1_000_000, 1), value: int(r.value, 1, 1_000_000, 1),
    })).filter((r) => r.name).sort((a, b) => a.points - b.points),
  };
}

async function writeConfig(c: ClubConfig) {
  const clean = cleanConfig(c);
  await db().query("INSERT INTO settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v=VALUES(v)", [CONFIG_KEY, JSON.stringify(clean)]);
  return clean;
}

// ───────── Members ─────────
type Row = { id: string; code: string; name: string; phone: string; email: string | null; birth: string | null; marketing: number; gift: number; joined_brand: string; created_at: Date; points: number; earned: number };
const SELECT = `SELECT m.id, m.code, m.name, m.phone, m.email, m.birth, m.marketing, m.gift, m.joined_brand, m.created_at,
  (SELECT COALESCE(SUM(v.points),0) FROM club_moves v WHERE v.member_id=m.id) AS points,
  (SELECT COALESCE(SUM(v.points),0) FROM club_moves v WHERE v.member_id=m.id AND v.kind IN ('earn','adjust')) AS earned
  FROM club_members m`;

const toMember = (r: Row, c: ClubConfig): ClubMember => ({
  id: r.id, code: r.code, name: r.name, phone: r.phone, email: r.email, birth: r.birth, points: Number(r.points), earned: Number(r.earned),
  level: levelOf(Number(r.earned), c), gift: c.gift.on && !!r.gift, since: new Date(r.created_at).toISOString(),
});

async function one(where: string, value: string): Promise<ClubMember | null> {
  const [r] = await q<Row>(`${SELECT} WHERE ${where}=?`, [value]);
  return r ? toMember(r, await readConfig()) : null;
}

const CODE = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const code = () => Array.from({ length: 8 }, () => CODE[randomInt(CODE.length)]).join("");
const randomPin = () => String(randomInt(10_000)).padStart(4, "0");
const hashPin = (pin: string, salt: string) => `${salt}.${scryptSync(pin, salt, 32).toString("base64url")}`;
const samePin = (pin: string, stored: string) => { const a = Buffer.from(hashPin(pin, stored.split(".")[0])), b = Buffer.from(stored); return a.length === b.length && timingSafeEqual(a, b); };

/** MM-DD, or null. */
function cleanBirth(v: string | null | undefined) {
  const m = /^(\d{2})-(\d{2})$/.exec(String(v ?? ""));
  if (!m) return null;
  const month = Number(m[1]), day = Number(m[2]);
  return month >= 1 && month <= 12 && day >= 1 && day <= new Date(2024, month, 0).getDate() ? m[0] : null;
}

/** New member. Without a PIN (signed up by the staff) one is made up and returned, once, for the customer. */
async function join(brand: string, input: JoinInput): Promise<{ member: ClubMember; pin: string | null }> {
  const name = String(input.name ?? "").trim().replace(/\s+/g, " ").slice(0, 120), phone = waNumber(input.phone);
  if (name.length < 2) throw new ClubError("Escribe tu nombre.");
  if (!phone) throw new ClubError("Escribe un teléfono válido, por ejemplo +56 9 1234 5678.");
  if (input.pin && !/^\d{4}$/.test(input.pin)) throw new ClubError("El PIN son 4 números.");
  const birth = cleanBirth(input.birth);
  if (input.birth && !birth) throw new ClubError("Revisa la fecha de tu cumpleaños.");
  const email = input.email ? cleanEmail(input.email) : null;
  if (input.email && !email) throw new ClubError("Revisa el correo.");
  const pin = input.pin || randomPin(), id = randomUUID();
  try {
    await db().query("INSERT INTO club_members (id, code, name, phone, email, birth, marketing, gift, joined_brand, pin_hash) VALUES (?,?,?,?,?,?,?,1,?,?)",
      [id, code(), name, phone, email, birth, input.marketing ? 1 : 0, brand, hashPin(pin, randomUUID())]);
  } catch (e) {
    if ((e as { code?: string }).code === "ER_DUP_ENTRY") throw new ClubError("Ese teléfono ya está en el club. Entra con tu PIN.");
    throw e;
  }
  return { member: (await one("m.id", id))!, pin: input.pin ? null : pin };
}

/** Five wrong PINs block the phone for 15 minutes. */
async function login(phoneText: string, pin: string): Promise<ClubMember> {
  const phone = waNumber(phoneText);
  const wrong = () => new ClubError("El teléfono o el PIN no coinciden.");
  if (!phone || !/^\d{4}$/.test(pin)) throw wrong();
  const [m] = await q<{ id: string; pin_hash: string; locked: number }>("SELECT id, pin_hash, locked_until > NOW() AS locked FROM club_members WHERE phone=?", [phone]);
  if (!m) throw wrong();
  if (Number(m.locked)) throw new ClubError("Demasiados intentos. Espera 15 minutos o pide un PIN nuevo en el local.");
  // Counted before checking, so many tries at the same time do not get around the limit
  await db().query("UPDATE club_members SET locked_until=IF(tries>=5, NOW() + INTERVAL 15 MINUTE, NULL), tries=IF(tries>=5, 0, tries+1) WHERE id=?", [m.id]);
  if (!samePin(pin, m.pin_hash)) throw wrong();
  await db().query("UPDATE club_members SET tries=0, locked_until=NULL WHERE id=?", [m.id]);
  return (await one("m.id", m.id))!;
}

async function newPin(id: string) {
  const pin = randomPin();
  await db().query("UPDATE club_members SET pin_hash=?, tries=0, locked_until=NULL WHERE id=?", [hashPin(pin, randomUUID()), id]);
  return { pin };
}

/** By phone or by the code in the member's QR. */
async function find(text: string): Promise<ClubMember | null> {
  const t = text.trim().toUpperCase();
  if (/^[A-Z2-9]{8}$/.test(t) && /[A-Z]/.test(t)) return one("m.code", t);
  const phone = waNumber(t);
  return phone ? one("m.phone", phone) : null;
}

export type MemberDetail = { member: ClubMember; moves: ClubMove[]; config: ClubConfig };
async function memberDetail(id: string): Promise<MemberDetail | null> {
  const member = await one("m.id", id);
  if (!member) return null;
  const moves = await q<Omit<ClubMove, "at"> & { created_at: Date }>("SELECT id, kind, brand, points, amount, note, created_at FROM club_moves WHERE member_id=? ORDER BY created_at DESC LIMIT 40", [id]);
  return { member, config: await readConfig(), moves: moves.map(({ created_at, ...m }) => ({ ...m, at: new Date(created_at).toISOString() })) };
}

// ───────── Points ─────────
const santiagoMonth = (at: number) => Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Santiago", month: "numeric" }).format(at));

/** Points for closed bills. Answers the points of each one (0 when the phone is not a member's). */
async function earn(items: Earn[]): Promise<Record<string, number>> {
  const config = await readConfig(), out: Record<string, number> = {};
  for (const i of items) {
    const phone = i.memberId ? null : waNumber(i.phone ?? null);
    const m = i.memberId ? await one("m.id", i.memberId) : phone ? await one("m.phone", phone) : null;
    // A phone counts from the day it joined; a member the staff added to the bill always does
    if (!m || (!i.memberId && new Date(m.since).getTime() > i.at)) { out[i.ref] = 0; continue; }
    const double = doublesNow(m.level, m.birth, santiagoMonth(i.at), config);
    const points = Math.floor((Math.max(0, i.amount) * config.rate) / 1000) * (double ? 2 : 1);
    if (points > 0) await db().query("INSERT IGNORE INTO club_moves (id, member_id, brand, kind, points, amount, ref, note, created_at) VALUES (?,?,?,'earn',?,?,?,?,FROM_UNIXTIME(?))",
      [randomUUID(), m.id, i.brand, points, Math.round(i.amount), i.ref, double ? "Doble por tu cumpleaños" : null, Math.floor(i.at / 1000)]);
    out[i.ref] = points;
  }
  return out;
}

export type Redeemed = { name: string; value: number };
async function redeem(memberId: string, rewardId: string, ref: string, brand: string): Promise<Redeemed> {
  const config = await readConfig();
  const gift = rewardId === "gift";
  const r: Reward | undefined = gift ? (config.gift.on ? { id: "gift", points: 0, ...config.gift } : undefined) : config.rewards.find((x) => x.id === rewardId);
  if (!r) throw new ClubError("Ese premio ya no está disponible.");
  const conn = await db().getConnection();
  try {
    await conn.beginTransaction();
    const [[m]] = await conn.query("SELECT gift FROM club_members WHERE id=? FOR UPDATE", [memberId]) as unknown as [[{ gift: number } | undefined]];
    if (!m) throw new ClubError("No encontramos a este socio.");
    const [[s]] = await conn.query("SELECT COALESCE(SUM(points),0) AS points FROM club_moves WHERE member_id=?", [memberId]) as unknown as [[{ points: number }]];
    if (gift && !m.gift) throw new ClubError("El regalo de bienvenida ya se usó.");
    if (Number(s.points) < r.points) throw new ClubError("No le alcanzan las picas para este premio.");
    if (gift) await conn.query("UPDATE club_members SET gift=0 WHERE id=?", [memberId]);
    await conn.query("INSERT INTO club_moves (id, member_id, brand, kind, points, amount, ref, note) VALUES (?,?,?,'redeem',?,?,?,?)", [randomUUID(), memberId, brand, -r.points, r.value, ref, r.name]);
    await conn.commit();
  } catch (e) { await conn.rollback(); throw e; }
  finally { conn.release(); }
  return { name: r.name, value: r.value };
}

/** Prizes taken off a bill (or bills voided): the points come back, once. */
async function refund(refs: string[]) {
  for (const ref of refs) {
    const [m] = await q<{ member_id: string; brand: string; points: number; note: string }>("SELECT member_id, brand, points, note FROM club_moves WHERE ref=? AND kind='redeem'", [ref]);
    if (!m) continue;
    const [r] = await db().query("INSERT IGNORE INTO club_moves (id, member_id, brand, kind, points, ref, note) VALUES (?,?,?,'refund',?,?,?)",
      [randomUUID(), m.member_id, m.brand, -m.points, `refund:${ref}`, m.note]) as unknown as [{ affectedRows: number }];
    if (r.affectedRows && !m.points) await db().query("UPDATE club_members SET gift=1 WHERE id=?", [m.member_id]);
  }
  return true;
}

async function adjust({ id, points, note, brand }: { id: string; points: number; note: string; brand: string }) {
  const p = Math.round(points), m = await one("m.id", id);
  if (!m) throw new ClubError("No encontramos a este socio.");
  if (!p || Math.abs(p) > 100_000) throw new ClubError("Escribe cuántas picas sumar o restar.");
  if (m.points + p < 0) throw new ClubError("No se pueden restar más picas de las que tiene.");
  await db().query("INSERT INTO club_moves (id, member_id, brand, kind, points, ref, note) VALUES (?,?,?,'adjust',?,?,?)", [randomUUID(), id, brand, p, `adjust:${randomUUID()}`, note.trim().slice(0, 200) || null]);
  return one("m.id", id);
}

export type ClubList = { rows: ClubRow[]; counts: Record<Division | "all", number>; config: ClubConfig };
async function list(search: string, division: Division | null, all: boolean): Promise<ClubList> {
  const [config, members, sums] = await Promise.all([
    readConfig(),
    q<Row>(`${SELECT} ORDER BY m.created_at DESC`),
    q<{ member_id: string; brand: string; spent: number; last: Date }>("SELECT member_id, brand, SUM(amount) AS spent, MAX(created_at) AS last FROM club_moves WHERE kind='earn' GROUP BY member_id, brand"),
  ]);
  const by = new Map<string, typeof sums>();
  for (const s of sums) by.set(s.member_id, [...(by.get(s.member_id) ?? []), s]);
  const rows = members.map((m): ClubRow => {
    const s = by.get(m.id) ?? [];
    return {
      ...toMember(m, config), marketing: !!m.marketing, spent: Object.fromEntries(s.map((x) => [x.brand, Number(x.spent)])),
      division: s.length > 1 ? "both" : ((s[0]?.brand ?? m.joined_brand) as Division),
      lastAt: s.length ? new Date(Math.max(...s.map((x) => new Date(x.last).getTime()))).toISOString() : null,
    };
  });
  const counts = { all: rows.length, casaji: 0, mirchi: 0, both: 0 };
  for (const r of rows) counts[r.division]++;
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = rows.filter((r) => (!division || r.division === division)
    && words.every((w) => `${r.name} ${r.phone} ${r.email ?? ""} ${r.code}`.toLowerCase().includes(w)));
  return { rows: all ? shown : shown.slice(0, 500), counts, config };
}

// ───────── Bills of this restaurant ─────────
/** What a bill gives points for: the food after discounts, without delivery or tips, split by the restaurant that cooked it. */
async function spentOn(tabId: string): Promise<{ brand: string; amount: number }[]> {
  const t = await getTab(tabId);
  if (!t) return [];
  const food = t.items.filter((i) => !isDeliveryFee(i.name));
  const total = food.reduce((s, i) => s + lineTotal(i), 0), theirs = food.filter((i) => i.brand).reduce((s, i) => s + lineTotal(i), 0);
  const sister = sisterNet(total, theirs, t.discountTotal);
  return [{ brand: BRAND.key, amount: Math.max(0, total - t.discountTotal - sister) }, { brand: SISTER.key, amount: sister }].filter((x) => x.amount > 0);
}

/** Reports closed bills and gives back the points of prizes that were taken off. Repeated until the club confirms. */
export async function pushClub() {
  const tabs = await q<{ id: string; closed_at: Date; club_member_id: string | null; customer_phone: string | null }>(`
    SELECT id, closed_at, club_member_id, customer_phone FROM tabs
    WHERE status='closed' AND club_points IS NULL AND closed_at >= NOW() - INTERVAL 14 DAY AND (club_member_id IS NOT NULL OR customer_phone IS NOT NULL) ORDER BY closed_at LIMIT 25`);
  if (tabs.length) {
    const items: Earn[] = [];
    for (const t of tabs) for (const s of await spentOn(t.id))
      items.push({ ref: `${t.id}:${s.brand}`, ...s, at: new Date(t.closed_at).getTime(), memberId: t.club_member_id, phone: t.customer_phone });
    const points = items.length ? await club<Record<string, number>>({ do: "earn", items }) : {};
    for (const t of tabs)
      await db().query("UPDATE tabs SET club_points=? WHERE id=?", [(points[`${t.id}:${BRAND.key}`] ?? 0) + (points[`${t.id}:${SISTER.key}`] ?? 0), t.id]);
  }
  // 'refund' = taken off the bill, or a prize whose answer never arrived (after a minute it is not coming)
  const back = await q<{ id: string }>(`SELECT d.id FROM tab_discounts d JOIN tabs t ON t.id=d.tab_id
    WHERE (d.club_state='refund' AND d.created_at < NOW() - INTERVAL 1 MINUTE) OR (d.club_state='ok' AND t.status='voided') LIMIT 50`);
  if (back.length) {
    const refs = back.map((b) => b.id);
    await club({ do: "refund", refs });
    await db().query("UPDATE tab_discounts SET club_state='back', voided_at=COALESCE(voided_at, NOW()) WHERE id IN (?)", [refs]);
  }
}

// ───────── This restaurant's customer list (Clientes, Marketing) ─────────
let lastCopy = 0;
/** Copies the members into this app's customers, so campaigns can reach them. At most once a minute. Never throws. */
export async function copyMembersToCustomers() {
  if (Date.now() - lastCopy < 60_000) return;
  lastCopy = Date.now();
  try {
    const { rows } = await club<ClubList>({ do: "list", search: "", division: null, all: true }, 8000);
    const known = new Map((await q<{ club_member_id: string; club_division: string | null }>("SELECT club_member_id, club_division FROM customers WHERE club_member_id IS NOT NULL")).map((c) => [c.club_member_id, c.club_division]));
    const fresh = rows.filter((r) => known.get(r.id) !== r.division);
    if (!fresh.length) return;
    const phones = new Map<string, string>(), emails = new Map<string, string>();
    for (const c of await q<{ id: string; phone: string | null; email: string | null }>("SELECT id, phone, email FROM customers WHERE club_member_id IS NULL")) {
      const p = waNumber(c.phone);
      if (p) phones.set(p, c.id);
      if (c.email) emails.set(c.email, c.id);
    }
    for (const r of fresh) {
      if (known.has(r.id)) { await db().query("UPDATE customers SET club_division=? WHERE club_member_id=?", [r.division, r.id]); continue; }
      const id = phones.get(r.phone) ?? (r.email ? emails.get(r.email) : undefined);
      // A customer who is already here keeps their own answer about promotions
      if (id) await db().query("UPDATE customers SET club_member_id=?, club_division=?, updated_at=NOW() WHERE id=? AND club_member_id IS NULL", [r.id, r.division, id]);
      else await db().query("INSERT IGNORE INTO customers (id, name, email, phone, source, marketing_ok, club_member_id, club_division, updated_at) VALUES (?,?,?,?,'club',?,?,?,NOW())",
        [randomUUID(), r.name, r.email, `+${r.phone}`, r.marketing ? 1 : 0, r.id, r.division]);
    }
  } catch (e) { console.error("copyMembersToCustomers", (e as Error).message); }
}

// ───────── Signed-in member on this browser ─────────
const COOKIE = `${BRAND.key}_club`;
const DAYS = 365;
const sign = async (data: string) => createHmac("sha256", await customerSecret()).update(`club:${data}`).digest("base64url");

export async function setMemberCookie(id: string) {
  const data = `${id}.${Date.now() + DAYS * 86400_000}`;
  (await cookies()).set(COOKIE, `${data}.${await sign(data)}`, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: DAYS * 86400 });
}
export async function clearMemberCookie() { (await cookies()).delete(COOKIE); }

export async function currentMemberId(): Promise<string | null> {
  const [id, exp, sig] = ((await cookies()).get(COOKIE)?.value ?? "").split(".");
  if (!id || !exp || !sig || Number(exp) < Date.now()) return null;
  const want = Buffer.from(await sign(`${id}.${exp}`)), got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got) ? id : null;
}

