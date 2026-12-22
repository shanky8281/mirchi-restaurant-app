"use server";

import { randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import { guardAction } from "@/lib/auth";
import { BRAND } from "@/lib/brand";
import { club, ClubError, type JoinInput, type MemberDetail, type Redeemed } from "@/lib/club";
import { CLUB, type ClubConfig, type ClubMember } from "@/lib/club-rules";
import { db, getTab, q } from "@/lib/pos";

type Res<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => {
  if (e instanceof ClubError) return { ok: false, error: e.message };
  console.error("club bill", (e as Error).message);
  return { ok: false, error: `${CLUB.name} no responde ahora. Puedes cobrar igual: agrega al socio antes de cerrar.` };
};
async function openTab(id: string) {
  const t = await getTab(id);
  if (!t || t.status !== "open") throw new ClubError("La cuenta ya está cerrada.");
  return t;
}
const attach = (tabId: string, m: ClubMember) => db().query("UPDATE tabs SET club_member_id=?, club_name=? WHERE id=?", [m.id, m.name, tabId]);

/** The member says their phone, or shows the code in their QR. */
export async function addMemberToTab(tabId: string, text: string): Promise<Res> {
  await guardAction("mesas", "delivery", "cobrar");
  try {
    await openTab(tabId);
    const m = await club<ClubMember | null>({ do: "find", text: String(text) });
    if (!m) return { ok: false, error: "No encontramos a ese socio. Revisa el teléfono o inscríbelo." };
    await attach(tabId, m);
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function joinFromTab(tabId: string, input: Omit<JoinInput, "pin">): Promise<Res<{ pin: string }>> {
  await guardAction("mesas", "delivery", "cobrar");
  try {
    await openTab(tabId);
    const { member, pin } = await club<{ member: ClubMember; pin: string }>({ do: "join", brand: BRAND.key, input: { ...input, pin: null } });
    await attach(tabId, member);
    refresh();
    return { ok: true, pin };
  } catch (e) { return fail(e); }
}

export async function removeMemberFromTab(tabId: string): Promise<Res> {
  await guardAction("mesas", "delivery", "cobrar");
  try {
    const t = await openTab(tabId);
    if (t.discounts.some((d) => d.club_state === "ok")) return { ok: false, error: "Quita primero el premio canjeado en esta cuenta." };
    await db().query("UPDATE tabs SET club_member_id=NULL, club_name=NULL WHERE id=?", [tabId]);
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function tabMember(tabId: string): Promise<Res<{ member: ClubMember; config: ClubConfig }>> {
  await guardAction("mesas", "delivery", "cobrar");
  try {
    const [t] = await q<{ club_member_id: string | null }>("SELECT club_member_id FROM tabs WHERE id=?", [tabId]);
    const d = t?.club_member_id ? await club<MemberDetail | null>({ do: "get", id: t.club_member_id }) : null;
    return d ? { ok: true, member: d.member, config: d.config } : { ok: false, error: "No encontramos a este socio." };
  } catch (e) { return fail(e); }
}

/** Pays a prize with points: a discount on this bill. */
export async function redeemOnTab(tabId: string, rewardId: string): Promise<Res> {
  await guardAction("cobrar");
  try {
    const t = await openTab(tabId);
    if (!t.club_member_id) return { ok: false, error: "Agrega primero al socio." };
    if (t.balance <= 0) return { ok: false, error: "Esta cuenta no tiene saldo para descontar." };
    // Saved first as "to give back": if the answer never arrives, the points return by themselves (pushClub)
    const id = randomUUID();
    await db().query("INSERT INTO tab_discounts (id, tab_id, name, amount, voided_at, club_state) VALUES (?,?,?,0,NOW(),'refund')", [id, tabId, CLUB.name]);
    const r = await club<Redeemed>({ do: "redeem", id: t.club_member_id, reward: rewardId, ref: id, brand: BRAND.key });
    await db().query("UPDATE tab_discounts SET name=?, amount=?, voided_at=NULL, club_state='ok' WHERE id=?", [`${CLUB.name}: ${r.name}`, Math.min(r.value, t.balance), id]);
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function removeRewardFromTab(tabId: string, discountId: string): Promise<Res> {
  await guardAction("cobrar");
  try {
    const t = await openTab(tabId);
    const d = t.discounts.find((x) => x.id === discountId && x.club_state === "ok");
    if (!d) return { ok: false, error: "Ese premio ya no está en la cuenta." };
    if (t.paid > 0) return { ok: false, error: "Anula primero los pagos de la cuenta." };
    await db().query("UPDATE tab_discounts SET voided_at=NOW(), club_state='refund' WHERE id=? AND club_state='ok'", [discountId]);
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}
