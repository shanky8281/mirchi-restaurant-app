import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { BRAND, SISTER } from "./brand";
import { q } from "./pos";
import { MASTER_ID } from "./session";
import { sisterBase, sisterReady } from "./sister";

/**
 * Going from one restaurant's app to the other without typing the PIN again.
 *
 * Each app has its own staff, so the other app has to know who is coming: this app sends a pass that lasts a minute,
 * signed with DEPLOY_SECRET (the same in both). The first time, the other app asks for that person's PIN there, and
 * then remembers that both are the same person (staff.sister_id), also for the way back. Names are never compared: two
 * people can share one. Only people with the same role in both apps are remembered: tablets are shared, and if the owner
 * typed their PIN on a waiter's screen, that waiter must not become the owner next time. A new PIN forgets it.
 * What each person may do is always decided by the app they are in.
 */
const PASS_MS = 60_000;
/** Time to type the PIN the first time. */
const LINK_MS = 10 * 60_000;

type Pass = { id: string; name: string; role: string; /** Who they are in the other app, if already known. */ you: string | null; to: string; at: number };
const sign = (body: string) => createHmac("sha256", `switch:${process.env.DEPLOY_SECRET}`).update(body).digest("base64url");

/** Only pages both apps have. A cuenta exists in one app only: the other opens in Mesas. */
export function samePage(path: string) {
  const first = `/${path.split(/[?#]/)[0].split("/")[1] ?? ""}`;
  if (first === "/cuenta") return "/mesas";
  return /^\/(mesas|pedidos|cocina|reservas|inventario|menu|horario|chatbot|cuentas|clientes|marketing|reportes|equipo|ajustes)$/.test(first) ? first : "/";
}

/** The address that opens the other app as this person. */
export async function passUrl(staff: { id: string; name: string; role: string }, path: string) {
  const url = new URL("/entrar", sisterBase());
  url.searchParams.set("next", samePage(path));
  if (sisterReady()) {
    const [me] = staff.id === MASTER_ID ? [] : await q<{ sister_id: string | null }>("SELECT sister_id FROM staff WHERE id=?", [staff.id]);
    const body = Buffer.from(JSON.stringify({ id: staff.id, name: staff.name, role: staff.role, you: me?.sister_id ?? null, to: SISTER.key, at: Date.now() } satisfies Pass)).toString("base64url");
    url.searchParams.set("pase", `${body}.${sign(body)}`);
  }
  return url;
}

function readPass(raw: string | null | undefined, maxAge: number): Pass | null {
  if (!raw || !sisterReady()) return null;
  const [body, signature] = raw.split(".");
  const good = Buffer.from(sign(body ?? "")), given = Buffer.from(signature ?? "");
  if (good.length !== given.length || !timingSafeEqual(good, given)) return null;
  const p = JSON.parse(Buffer.from(body, "base64url").toString()) as Pass;
  const age = Date.now() - p.at;
  return p.to === BRAND.key && age > -PASS_MS && age < maxAge ? p : null;
}

/** Who arrives with this pass: a person of this app, or "ask" when their PIN is needed. null: the pass is not valid. */
export async function whoArrives(raw: string | null): Promise<{ staffId: string } | "ask" | null> {
  const p = readPass(raw, PASS_MS);
  if (!p) return null;
  if (p.id === MASTER_ID) return "ask"; // the master key belongs to one app and is no person
  const [s] = await q<{ id: string }>("SELECT id FROM staff WHERE active=1 AND role=? AND (sister_id=? OR (id=? AND sister_id IS NULL)) ORDER BY sister_id IS NULL LIMIT 1", [p.role, p.id, p.you ?? ""]);
  if (!s) return "ask";
  await q("UPDATE staff SET sister_id=? WHERE id=? AND sister_id IS NULL", [p.id, s.id]);
  return { staffId: s.id };
}

/** After the PIN: from now on both are the same person. */
export async function linkPerson(raw: string | null | undefined, staffId: string) {
  const p = readPass(raw, LINK_MS);
  if (!p || p.id === MASTER_ID || staffId === MASTER_ID) return;
  const [s] = await q<{ role: string }>("SELECT role FROM staff WHERE id=?", [staffId]);
  if (s?.role !== p.role) return;
  await q("UPDATE staff SET sister_id=NULL WHERE sister_id=? AND id<>?", [p.id, staffId]);
  await q("UPDATE staff SET sister_id=? WHERE id=?", [p.id, staffId]);
}
