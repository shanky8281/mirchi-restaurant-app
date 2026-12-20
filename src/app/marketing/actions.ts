"use server";

import { refresh } from "next/cache";
import * as m from "@/lib/marketing";
import { setSetting } from "@/lib/rappi";
import { guardAction } from "@/lib/auth";

type Result = { ok: true; id?: string } | { ok: false; error: string };
const fail = (e: unknown): Result => ({ ok: false, error: e instanceof Error ? e.message : String(e) });

export async function saveCampaignAction(id: string | null, input: m.CampaignInput): Promise<Result> {
  await guardAction("marketing");
  const clean = m.cleanInput(input);
  if (typeof clean === "string") return { ok: false, error: clean };
  try {
    const newId = await m.saveCampaign(id, clean);
    refresh();
    return { ok: true, id: newId };
  } catch (e) { return fail(e); }
}

export async function audienceSizeAction(audience: m.Audience, channel: m.Channel) {
  await guardAction("marketing");
  return (await m.audienceMembers(audience, channel)).length;
}

export async function deleteCampaignAction(id: string): Promise<Result> {
  await guardAction("marketing");
  try { await m.deleteCampaign(id); refresh(); return { ok: true }; } catch (e) { return fail(e); }
}

export async function startCampaignAction(id: string): Promise<Result> {
  await guardAction("marketing");
  try { await m.startCampaign(id); refresh(); return { ok: true }; } catch (e) { return fail(e); }
}

/** Called again and again by the campaign page while an email campaign is sending. */
export async function sendBatchAction(id: string): Promise<{ ok: true; left: number } | { ok: false; error: string }> {
  await guardAction("marketing");
  try {
    const c = await m.getCampaign(id);
    return { ok: true, ...(await (c?.channel === "whatsapp" ? m.sendWhatsappBatch(id) : m.sendEmailBatch(id))) };
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
}

export async function markRecipientAction(recipientId: string, status: "sent" | "skipped" | "pending"): Promise<Result> {
  await guardAction("marketing");
  try { await m.markRecipient(recipientId, status); return { ok: true }; } catch (e) { return fail(e); }
}

export async function stopCampaignAction(id: string): Promise<Result> {
  await guardAction("marketing");
  try { await m.stopCampaign(id); refresh(); return { ok: true }; } catch (e) { return fail(e); }
}

export async function sendTestAction(input: m.CampaignInput, to: string): Promise<Result> {
  await guardAction("marketing");
  const clean = m.cleanInput(input);
  if (typeof clean === "string") return { ok: false, error: clean };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to.trim())) return { ok: false, error: "Escribe un correo válido para la prueba." };
  try {
    await setSetting("marketing_test_email", to.trim());
    await m.sendTestEmail(clean, to.trim());
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function saveEmailConfigAction(cfg: { apiKey: string; fromEmail: string; fromName: string }): Promise<Result> {
  await guardAction("marketing");
  const fromEmail = cfg.fromEmail.trim().toLowerCase();
  if (fromEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fromEmail)) return { ok: false, error: "El correo remitente no es válido." };
  try {
    // An empty key field keeps the saved key (it is never sent back to the browser)
    if (cfg.apiKey.trim()) await setSetting("brevo_api_key", cfg.apiKey.trim());
    await setSetting("marketing_from_email", fromEmail || null);
    await setSetting("marketing_from_name", cfg.fromName.trim() || null);
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function submitTemplateAction(id: string): Promise<Result> {
  await guardAction("marketing");
  try { await m.submitWhatsappTemplate(id); refresh(); return { ok: true }; } catch (e) { return fail(e); }
}

export async function refreshTemplateAction(id: string): Promise<Result> {
  await guardAction("marketing");
  try { await m.refreshWhatsappTemplate(id); refresh(); return { ok: true }; } catch (e) { return fail(e); }
}

export async function saveWhatsappConfigAction(cfg: { token: string; phoneId: string; wabaId: string }): Promise<Result> {
  await guardAction("marketing");
  const phoneId = cfg.phoneId.trim(), wabaId = cfg.wabaId.trim();
  if ((phoneId && !/^\d+$/.test(phoneId)) || (wabaId && !/^\d+$/.test(wabaId))) return { ok: false, error: "Los identificadores de Meta son solo números." };
  try {
    if (cfg.token.trim()) await setSetting("wa_token", cfg.token.trim());
    await setSetting("wa_phone_id", phoneId || null);
    await setSetting("wa_waba_id", wabaId || null);
    refresh();
    return { ok: true };
  } catch (e) { return fail(e); }
}
