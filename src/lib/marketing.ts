import "server-only";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { db, q, getSetting } from "./pos";
import { BRAND } from "./brand";
import { CLUB } from "./club-rules";

/**
 * Marketing: campaigns sent to the customers table (Justo import + web store sign-ups), like Justo's
 * "Campañas de email". Only customers with marketing_ok=1 are ever contacted; every email has an
 * unsubscribe link (/baja) that turns marketing_ok off.
 *
 * Channels:
 * - email: sent through Brevo's API (key saved in Marketing → Configuración). Sent in small batches
 *   from the browser so a long send never hits the hosting's request timeout.
 * - whatsapp: through Meta's WhatsApp Business (Cloud) API when it is set up (Shanky's choice, 2026-12-19).
 *   Marketing messages must use a template Meta approved, so the campaign's message is sent to Meta as a
 *   template first ("Enviar a aprobación") and the campaign can only be sent once it is APPROVED.
 *   Until the API is set up, "click to chat": one wa.me link per customer, opened on the restaurant's phone.
 */

export type Channel = "email" | "whatsapp";
export type SegmentKey = "all" | "inactive" | "new" | "frequent" | "never" | "top" | "club" | "club_casaji" | "club_mirchi" | "club_both";
export type Audience = { segment: SegmentKey; days?: number };

export const SEGMENTS: { key: SegmentKey; label: string; help: string; days?: number }[] = [
  { key: "all", label: "Todos los clientes", help: "Todos los que aceptan recibir promociones." },
  { key: "inactive", label: "Clientes que no vuelven", help: "Pidieron antes, pero no en los últimos N días.", days: 60 },
  { key: "new", label: "Una sola compra", help: "Pidieron una vez. Buen momento para invitarlos a volver." },
  { key: "frequent", label: "Clientes frecuentes", help: "3 pedidos o más." },
  { key: "top", label: "Los que más gastan", help: "El 20% de clientes con más gasto total." },
  { key: "never", label: "Registrados sin compra", help: "Tienen cuenta pero nunca pidieron." },
  { key: "club", label: CLUB.name, help: "Todos los socios, de los dos restaurantes." },
  { key: "club_casaji", label: `${CLUB.name}: solo Casa Aji`, help: "Socios que compran solo en Casa Aji." },
  { key: "club_mirchi", label: `${CLUB.name}: solo Mirchi`, help: "Socios que compran solo en Mirchi." },
  { key: "club_both", label: `${CLUB.name}: los dos`, help: "Socios que compran en Casa Aji y en Mirchi." },
];

export type Campaign = {
  id: string; name: string; channel: Channel; audience: Audience; subject: string; body: string;
  button_text: string; button_url: string; status: "draft" | "sending" | "sent";
  recipients: number; sent: number; failed: number; created_at: string; sent_at: string | null;
  /** Customers in the campaign who ordered after it was sent. */
  orders_after: number;
  /** WhatsApp API: Meta template name, its review status (PENDING, APPROVED, REJECTED…) and why it was rejected. */
  wa_template: string | null; wa_status: string | null; wa_reason: string | null;
};

export type Recipient = { id: string; customer_id: string; name: string | null; address: string; status: "pending" | "sent" | "failed" | "skipped"; error: string | null };


// ---- Audiences ----

/** Chilean mobile numbers in many shapes (+56 9 1234 5678, 912345678, 56912345678) → 56912345678. */
export function waNumber(phone: string | null): string | null {
  let d = (phone ?? "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 9 && d.startsWith("9")) d = `56${d}`;
  if (d.length === 8) d = `569${d}`; // old 8-digit mobiles
  return d.length >= 10 && d.length <= 15 ? d : null;
}

const validEmail = (e: string | null) => !!e && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && !/@getjusto\.com$/i.test(e);

function segmentSql(a: Audience): { where: string; params: unknown[] } {
  const days = Math.max(1, Math.min(3650, Math.round(Number(a.days) || 60)));
  switch (a.segment) {
    case "inactive": return { where: "c.last_order_at IS NOT NULL AND c.last_order_at < NOW() - INTERVAL ? DAY", params: [days] };
    case "new": return { where: "c.orders_count = 1", params: [] };
    case "frequent": return { where: "c.orders_count >= 3", params: [] };
    case "never": return { where: "c.orders_count = 0 AND c.last_order_at IS NULL", params: [] };
    case "top": return { where: "c.total_spent > 0", params: [] };
    case "club": return { where: "c.club_member_id IS NOT NULL", params: [] };
    case "club_casaji": case "club_mirchi": case "club_both": return { where: "c.club_division = ?", params: [a.segment.slice(5)] };
    default: return { where: "1=1", params: [] };
  }
}

type AudienceRow = { id: string; name: string | null; email: string | null; phone: string | null; total_spent: number };

/** Customers in the audience who can be reached on the channel (valid email, or a phone WhatsApp can use). */
export async function audienceMembers(a: Audience, channel: Channel) {
  const { where, params } = segmentSql(a);
  let rows = await q<AudienceRow>(
    `SELECT c.id, c.name, c.email, c.phone, c.total_spent FROM customers c WHERE c.marketing_ok = 1 AND ${where} ORDER BY c.total_spent DESC`, params);
  if (a.segment === "top") rows = rows.slice(0, Math.max(1, Math.ceil(rows.length * 0.2)));
  const seen = new Set<string>();
  const out: { id: string; name: string | null; address: string }[] = [];
  for (const r of rows) {
    const address = channel === "email" ? (validEmail(r.email) ? r.email!.toLowerCase() : null) : waNumber(r.phone);
    if (!address || seen.has(address)) continue; // same email/phone twice: send once
    seen.add(address);
    out.push({ id: r.id, name: r.name, address });
  }
  return out;
}

export async function audienceCounts() {
  const result: Record<string, { email: number; whatsapp: number }> = {};
  for (const s of SEGMENTS) {
    const a = { segment: s.key, days: s.days };
    result[s.key] = { email: (await audienceMembers(a, "email")).length, whatsapp: (await audienceMembers(a, "whatsapp")).length };
  }
  const [{ total, opted_out }] = await q<{ total: number; opted_out: number }>(
    "SELECT COUNT(*) AS total, COALESCE(SUM(marketing_ok = 0), 0) AS opted_out FROM customers");
  return { segments: result, total: Number(total), optedOut: Number(opted_out) };
}

// ---- Messages ----

const firstName = (name: string | null) => (name ?? "").trim().split(/\s+/)[0] ?? "";

/** {nombre} → customer's first name ("" if unknown, and the comma before it goes too: "Hola {nombre}," → "Hola,"). */
export function personalize(text: string, name: string | null) {
  const n = firstName(name);
  return n ? text.replace(/\{nombre\}/gi, n) : text.replace(/\s*\{nombre\}/gi, "");
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Plain text with blank lines between paragraphs → simple, mobile-friendly email with the logo on top. */
export function emailHtml(c: { subject: string; body: string; button_text: string; button_url: string }, name: string | null, /** null = a message about the customer's own reservation, not a campaign */ unsubscribeUrl: string | null) {
  const paras = personalize(c.body, name).trim().split(/\n{2,}/).map((p) =>
    `<p style="margin:0 0 16px;font-size:16px;line-height:1.5;color:#292524">${esc(p).replace(/\n/g, "<br>").replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#dc2626">$1</a>')}</p>`).join("");
  const button = c.button_text && c.button_url
    ? `<p style="margin:24px 0;text-align:center"><a href="${esc(c.button_url)}" style="display:inline-block;background:#dc2626;color:#fff;text-decoration:none;font-weight:bold;padding:14px 28px;border-radius:12px;font-size:16px">${esc(c.button_text)}</a></p>` : "";
  return `<!DOCTYPE html><html><body style="margin:0;background:#f5f5f4;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f4;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:16px;overflow:hidden">
<tr><td style="background:#000;padding:20px;text-align:center"><img src="${BRAND.staffOrigin}${BRAND.logoWide}" alt="${esc(BRAND.name)}" height="48" style="height:48px"></td></tr>
<tr><td style="padding:28px 24px 8px">${paras}${button}</td></tr>
<tr><td style="padding:16px 24px 24px;font-size:12px;color:#a8a29e;text-align:center">${esc(BRAND.company)} · ${esc(BRAND.domain)}${unsubscribeUrl ? `<br>
Recibes este correo porque eres cliente de ${esc(BRAND.name)}. <a href="${unsubscribeUrl}" style="color:#a8a29e">No quiero recibir más correos</a>` : ""}</td></tr>
</table></td></tr></table></body></html>`;
}

export function whatsappText(c: { body: string; button_url: string }, name: string | null) {
  const text = personalize(c.body, name).trim();
  return c.button_url && !text.includes(c.button_url) ? `${text}\n\n${c.button_url}` : text;
}

export const waLink = (number: string, text: string) => `https://wa.me/${number}?text=${encodeURIComponent(text)}`;

// ---- Unsubscribe ----

async function unsubscribeSecret() {
  const k = "marketing_unsubscribe_secret";
  const v = await getSetting(k);
  if (v) return v;
  await db().query("INSERT IGNORE INTO settings (k, v) VALUES (?, ?)", [k, randomBytes(32).toString("base64url")]);
  return (await getSetting(k))!;
}

const sig = (key: string, id: string) => createHmac("sha256", key).update(`baja:${id}`).digest("base64url").slice(0, 22);

export async function unsubscribeUrl(customerId: string) {
  return `${BRAND.staffOrigin}/baja?c=${customerId}&t=${sig(await unsubscribeSecret(), customerId)}`;
}

export async function validUnsubscribe(customerId: string, token: string) {
  return /^[0-9a-f-]{36}$/i.test(customerId) && token === sig(await unsubscribeSecret(), customerId);
}

/** /baja link from an email: true when the link is genuine and the customer is now opted out. */
export async function unsubscribe(customerId: string, token: string) {
  if (!(await validUnsubscribe(customerId, token))) return false;
  await db().query("UPDATE customers SET marketing_ok = 0, updated_at = NOW() WHERE id = ?", [customerId]);
  return true;
}

// ---- Email provider (Brevo) ----

export type EmailConfig = { apiKey: string; fromEmail: string; fromName: string };

export async function getEmailConfig(): Promise<EmailConfig> {
  const [apiKey, fromEmail, fromName] = await Promise.all(["brevo_api_key", "marketing_from_email", "marketing_from_name"].map(getSetting));
  return { apiKey: apiKey ?? "", fromEmail: fromEmail ?? "", fromName: fromName || BRAND.name };
}

/** Sends one email through Brevo (https://developers.brevo.com/reference/sendtransacemail). Returns Brevo's message id. */
export async function sendEmail(cfg: EmailConfig, to: { email: string; name: string | null }, subject: string, html: string, unsubscribe: string | null, tag: string) {
  const base = (process.env.BREVO_API_BASE || "https://api.brevo.com").replace(/\/+$/, ""); // BREVO_API_BASE: only for local tests
  const res = await fetch(`${base}/v3/smtp/email`, {
    method: "POST",
    headers: { "api-key": cfg.apiKey, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: { email: cfg.fromEmail, name: cfg.fromName },
      to: [{ email: to.email, ...(to.name ? { name: to.name } : {}) }],
      subject, htmlContent: html, tags: [tag],
      ...(unsubscribe ? { headers: { "List-Unsubscribe": `<${unsubscribe}>` } } : {}),
    }),
    signal: AbortSignal.timeout(20_000),
  });
  const data = await res.json().catch(() => ({})) as { messageId?: string; message?: string; code?: string };
  if (!res.ok) throw Object.assign(new Error(data.message || data.code || `Brevo respondió ${res.status}`), { status: res.status });
  return data.messageId ?? "";
}

// ---- Campaigns ----

type CampaignRow = Omit<Campaign, "audience" | "created_at" | "sent_at" | "recipients" | "sent" | "failed" | "orders_after"> &
  { audience: string; created_at: Date; sent_at: Date | null; recipients: number; sent: number; failed: number; orders_after: number };

const parseAudience = (s: string): Audience => { try { return JSON.parse(s); } catch { return { segment: "all" }; } };

function toCampaign(r: CampaignRow): Campaign {
  return {
    ...r, subject: r.subject ?? "", button_text: r.button_text ?? "", button_url: r.button_url ?? "",
    audience: parseAudience(r.audience), recipients: Number(r.recipients), sent: Number(r.sent), failed: Number(r.failed),
    orders_after: Number(r.orders_after), created_at: new Date(r.created_at).toISOString(), sent_at: r.sent_at ? new Date(r.sent_at).toISOString() : null,
  };
}

const CAMPAIGN_SQL = `SELECT m.id, m.name, m.channel, m.audience, m.subject, m.body, m.button_text, m.button_url, m.status, m.created_at, m.sent_at,
    m.wa_template, m.wa_status, m.wa_reason,
    (SELECT COUNT(*) FROM marketing_recipients r WHERE r.campaign_id = m.id) AS recipients,
    (SELECT COUNT(*) FROM marketing_recipients r WHERE r.campaign_id = m.id AND r.status = 'sent') AS sent,
    (SELECT COUNT(*) FROM marketing_recipients r WHERE r.campaign_id = m.id AND r.status = 'failed') AS failed,
    (SELECT COUNT(*) FROM marketing_recipients r JOIN customers c ON c.id = r.customer_id
       WHERE r.campaign_id = m.id AND r.status = 'sent' AND c.last_order_at > r.sent_at) AS orders_after
  FROM marketing_campaigns m`;

export async function listCampaigns() {
  return (await q<CampaignRow>(`${CAMPAIGN_SQL} ORDER BY m.created_at DESC LIMIT 200`)).map(toCampaign);
}

export async function getCampaign(id: string) {
  const r = (await q<CampaignRow>(`${CAMPAIGN_SQL} WHERE m.id = ?`, [id]))[0];
  return r ? toCampaign(r) : null;
}

export type CampaignInput = { name: string; channel: Channel; audience: Audience; subject: string; body: string; button_text: string; button_url: string };

export function cleanInput(i: CampaignInput): CampaignInput | string {
  const channel: Channel = i.channel === "whatsapp" ? "whatsapp" : "email";
  const segment = SEGMENTS.some((s) => s.key === i.audience?.segment) ? i.audience.segment : "all";
  const out: CampaignInput = {
    name: (i.name ?? "").trim().slice(0, 255), channel,
    audience: segment === "inactive" ? { segment, days: Math.max(1, Math.round(Number(i.audience.days) || 60)) } : { segment },
    subject: (i.subject ?? "").trim().slice(0, 255), body: (i.body ?? "").trim().slice(0, 20000),
    button_text: (i.button_text ?? "").trim().slice(0, 100), button_url: (i.button_url ?? "").trim().slice(0, 500),
  };
  if (!out.name) return "Ponle un nombre a la campaña.";
  if (!out.body) return "Escribe el mensaje.";
  if (channel === "email" && !out.subject) return "Escribe el asunto del correo.";
  if (out.button_url && !/^https:\/\/\S+$/i.test(out.button_url)) return "El enlace debe empezar con https://";
  if (channel === "whatsapp" && out.body.length > 1000) return "El mensaje de WhatsApp puede tener hasta 1.000 caracteres.";
  return out;
}

export async function saveCampaign(id: string | null, i: CampaignInput) {
  const cols = [i.name, i.channel, JSON.stringify(i.audience), i.subject || null, i.body, i.button_text || null, i.button_url || null];
  if (id) {
    // A WhatsApp template already sent to Meta no longer matches when the message or button changes: it must be reviewed again
    await q(`UPDATE marketing_campaigns SET wa_template=NULL, wa_status=NULL, wa_reason=NULL
             WHERE id=? AND (channel<>? OR body<>? OR COALESCE(button_text,'')<>? OR COALESCE(button_url,'')<>?)`,
      [id, i.channel, i.body, i.button_text, i.button_url]);
    await q("UPDATE marketing_campaigns SET name=?, channel=?, audience=?, subject=?, body=?, button_text=?, button_url=? WHERE id=? AND status='draft'", [...cols, id]);
    return id;
  }
  const newId = randomUUID();
  await q("INSERT INTO marketing_campaigns (id, name, channel, audience, subject, body, button_text, button_url) VALUES (?,?,?,?,?,?,?,?)", [newId, ...cols]);
  return newId;
}

export async function deleteCampaign(id: string) {
  await q("DELETE FROM marketing_recipients WHERE campaign_id = ?", [id]);
  await q("DELETE FROM marketing_campaigns WHERE id = ?", [id]);
}

/** Freezes the recipient list (who is in the audience right now) and moves the campaign to "sending". */
export async function startCampaign(id: string) {
  const c = await getCampaign(id);
  if (!c) throw new Error("La campaña no existe.");
  if (c.status !== "draft") return c;
  if (c.channel === "whatsapp" && c.wa_template && c.wa_status !== "APPROVED") throw new Error("Meta todavía no aprueba el mensaje de WhatsApp.");
  const members = await audienceMembers(c.audience, c.channel);
  if (!members.length) throw new Error("No hay clientes en esa audiencia para este canal.");
  const conn = await db().getConnection();
  try {
    await conn.beginTransaction();
    for (let i = 0; i < members.length; i += 200) {
      const chunk = members.slice(i, i + 200);
      await conn.query("INSERT IGNORE INTO marketing_recipients (id, campaign_id, customer_id, address) VALUES ?",
        [chunk.map((m) => [randomUUID(), id, m.id, m.address])]);
    }
    await conn.query("UPDATE marketing_campaigns SET status='sending', started_at=NOW() WHERE id=? AND status='draft'", [id]);
    await conn.commit();
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
  return (await getCampaign(id))!;
}

export async function listRecipients(id: string) {
  return q<Recipient>(
    `SELECT r.id, r.customer_id, c.name, r.address, r.status, r.error FROM marketing_recipients r
     LEFT JOIN customers c ON c.id = r.customer_id WHERE r.campaign_id = ? ORDER BY c.name IS NULL, c.name`, [id]);
}

async function finishIfDone(id: string) {
  const [{ left }] = await q<{ left: number }>("SELECT COUNT(*) AS `left` FROM marketing_recipients WHERE campaign_id=? AND status='pending'", [id]);
  if (Number(left) === 0) await q("UPDATE marketing_campaigns SET status='sent', sent_at=COALESCE(sent_at, NOW()) WHERE id=?", [id]);
  return Number(left);
}

/** Sends the next batch of a running email campaign. Returns how many are still waiting. */
export async function sendEmailBatch(id: string, size = 15) {
  const c = await getCampaign(id);
  if (!c || c.channel !== "email" || c.status !== "sending") return { left: 0 };
  const cfg = await getEmailConfig();
  if (!cfg.apiKey || !cfg.fromEmail) throw new Error("Falta configurar el envío de correos (Marketing → Configuración).");
  const batch = await q<{ id: string; customer_id: string; address: string; name: string | null }>(
    `SELECT r.id, r.customer_id, r.address, c.name FROM marketing_recipients r LEFT JOIN customers c ON c.id = r.customer_id
     WHERE r.campaign_id=? AND r.status='pending' LIMIT ${Math.max(1, Math.min(50, size))}`, [id]);
  for (const r of batch) {
    // Opted out after the campaign started: skip
    const ok = (await q<{ m: number }>("SELECT marketing_ok AS m FROM customers WHERE id=?", [r.customer_id]))[0]?.m;
    if (!Number(ok)) { await q("UPDATE marketing_recipients SET status='skipped' WHERE id=?", [r.id]); continue; }
    try {
      const unsub = await unsubscribeUrl(r.customer_id);
      const html = emailHtml(c, r.name, unsub);
      const providerId = await sendEmail(cfg, { email: r.address, name: r.name }, personalize(c.subject, r.name), html, unsub, `campana-${id.slice(0, 8)}`);
      await q("UPDATE marketing_recipients SET status='sent', provider_id=?, sent_at=NOW(), error=NULL WHERE id=?", [providerId.slice(0, 255), r.id]);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const status = (e as { status?: number }).status;
      // A wrong key, blocked IP, unverified sender or no credits stops the whole send instead of failing every customer
      if (status === 401 || status === 402 || status === 403 || (status === 400 && /sender/i.test(msg)) || !status) throw new Error(`Brevo: ${msg}`);
      await q("UPDATE marketing_recipients SET status='failed', error=? WHERE id=?", [msg.slice(0, 500), r.id]);
    }
  }
  return { left: await finishIfDone(id) };
}

/** WhatsApp click-to-chat: staff opened the chat for this customer (or chose to skip them). */
export async function markRecipient(recipientId: string, status: "sent" | "skipped" | "pending") {
  const r = (await q<{ campaign_id: string }>("SELECT campaign_id FROM marketing_recipients WHERE id=?", [recipientId]))[0];
  if (!r) return;
  await q("UPDATE marketing_recipients SET status=?, sent_at=IF(?='sent', NOW(), NULL) WHERE id=?", [status, status, recipientId]);
  if (status === "pending") await q("UPDATE marketing_campaigns SET status='sending', sent_at=NULL WHERE id=?", [r.campaign_id]);
  else await finishIfDone(r.campaign_id);
}

/** Ends a campaign early: whoever is still waiting is skipped. */
export async function stopCampaign(id: string) {
  await q("UPDATE marketing_recipients SET status='skipped' WHERE campaign_id=? AND status='pending'", [id]);
  await finishIfDone(id);
}

/** Test email to the restaurant's own address before sending to everyone. */
export async function sendTestEmail(c: CampaignInput, to: string) {
  const cfg = await getEmailConfig();
  if (!cfg.apiKey || !cfg.fromEmail) throw new Error("Falta configurar el envío de correos (Marketing → Configuración).");
  const html = emailHtml(c, "Cliente", `${BRAND.staffOrigin}/baja`);
  await sendEmail(cfg, { email: to, name: null }, `[Prueba] ${personalize(c.subject, "Cliente")}`, html, `${BRAND.staffOrigin}/baja`, "prueba");
}

// ---- WhatsApp Business (Cloud) API ----

export type WhatsappConfig = { token: string; phoneId: string; wabaId: string };

export async function getWhatsappConfig(): Promise<WhatsappConfig> {
  const [token, phoneId, wabaId] = await Promise.all(["wa_token", "wa_phone_id", "wa_waba_id"].map(getSetting));
  return { token: token ?? "", phoneId: phoneId ?? "", wabaId: wabaId ?? "" };
}
export const whatsappReady = (c: WhatsappConfig) => !!(c.token && c.phoneId && c.wabaId);

const GRAPH = () => (process.env.WHATSAPP_API_BASE || "https://graph.facebook.com/v23.0").replace(/\/+$/, ""); // env only for local tests

/** Calls Meta's Graph API (also used by the chatbot, src/lib/chat-whatsapp.ts). */
export async function graph<T>(cfg: WhatsappConfig, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${GRAPH()}/${path}`, {
    method: body ? "POST" : "GET",
    headers: { authorization: `Bearer ${cfg.token}`, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  const data = await res.json().catch(() => ({})) as T & { error?: { message?: string; error_user_msg?: string; code?: number } };
  if (!res.ok || data.error) {
    const e = data.error;
    throw Object.assign(new Error(e?.error_user_msg || e?.message || `Meta respondió ${res.status}`), { code: e?.code });
  }
  return data;
}

/** The campaign message as a Meta template body: {nombre} → {{nombre}} (named parameter). */
export function templateBody(body: string) {
  return body.trim().replace(/\{nombre\}/gi, "{{nombre}}");
}

const NAME_FALLBACK = "cliente";

/** Sends the campaign's message to Meta for review as a MARKETING template. */
export async function submitWhatsappTemplate(id: string) {
  const c = await getCampaign(id);
  if (!c || c.channel !== "whatsapp") throw new Error("La campaña no existe.");
  const cfg = await getWhatsappConfig();
  if (!whatsappReady(cfg)) throw new Error("Falta configurar WhatsApp Business (Marketing → Configuración).");
  const text = templateBody(c.body);
  if (/^\{\{nombre\}\}|\{\{nombre\}\}[\s.!?,]*$/.test(text)) throw new Error("Meta no acepta {nombre} al comienzo ni al final del mensaje. Agrega texto antes y después.");
  const hasName = text.includes("{{nombre}}");
  const name = `${BRAND.key}_${c.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 30) || "campana"}_${Date.now().toString(36)}`;
  const components: unknown[] = [{
    type: "body", text,
    ...(hasName ? { example: { body_text_named_params: [{ param_name: "nombre", example: "Camila" }] } } : {}),
  }];
  if (c.button_url) components.push({ type: "buttons", buttons: [{ type: "url", text: (c.button_text || "Pedir ahora").slice(0, 25), url: c.button_url }] });
  const r = await graph<{ id: string; status: string }>(cfg, `${cfg.wabaId}/message_templates`, {
    name, language: "es", category: "marketing", ...(hasName ? { parameter_format: "named" } : {}), components,
  });
  await q("UPDATE marketing_campaigns SET wa_template=?, wa_status=?, wa_reason=NULL WHERE id=?", [name, r.status || "PENDING", id]);
}

/** Asks Meta how the review of the campaign's template is going. */
export async function refreshWhatsappTemplate(id: string) {
  const c = await getCampaign(id);
  if (!c?.wa_template) return null;
  const cfg = await getWhatsappConfig();
  const r = await graph<{ data: { name: string; status: string; rejected_reason?: string }[] }>(cfg,
    `${cfg.wabaId}/message_templates?name=${encodeURIComponent(c.wa_template)}&fields=name,status,rejected_reason`);
  const t = r.data.find((x) => x.name === c.wa_template);
  const status = t?.status ?? "NO_ENCONTRADA";
  const reason = t?.rejected_reason && t.rejected_reason !== "NONE" ? t.rejected_reason : null;
  await q("UPDATE marketing_campaigns SET wa_status=?, wa_reason=? WHERE id=?", [status, reason, id]);
  return status;
}

/** Sends the next batch of a running WhatsApp API campaign. Returns how many are still waiting. */
export async function sendWhatsappBatch(id: string, size = 20) {
  const c = await getCampaign(id);
  if (!c || c.channel !== "whatsapp" || c.status !== "sending" || !c.wa_template) return { left: 0 };
  const cfg = await getWhatsappConfig();
  if (!whatsappReady(cfg)) throw new Error("Falta configurar WhatsApp Business (Marketing → Configuración).");
  const hasName = templateBody(c.body).includes("{{nombre}}");
  const batch = await q<{ id: string; customer_id: string; address: string; name: string | null; ok: number }>(
    `SELECT r.id, r.customer_id, r.address, c.name, c.marketing_ok AS ok FROM marketing_recipients r LEFT JOIN customers c ON c.id = r.customer_id
     WHERE r.campaign_id=? AND r.status='pending' LIMIT ${Math.max(1, Math.min(50, size))}`, [id]);
  for (const r of batch) {
    if (!Number(r.ok)) { await q("UPDATE marketing_recipients SET status='skipped' WHERE id=?", [r.id]); continue; }
    try {
      const res = await graph<{ messages?: { id: string }[] }>(cfg, `${cfg.phoneId}/messages`, {
        messaging_product: "whatsapp", recipient_type: "individual", to: r.address, type: "template",
        template: {
          name: c.wa_template, language: { code: "es" },
          ...(hasName ? { components: [{ type: "body", parameters: [{ type: "text", parameter_name: "nombre", text: firstName(r.name) || NAME_FALLBACK }] }] } : {}),
        },
      });
      await q("UPDATE marketing_recipients SET status='sent', provider_id=?, sent_at=NOW(), error=NULL WHERE id=?", [res.messages?.[0]?.id ?? "", r.id]);
    } catch (e) {
      const err = e as Error & { code?: number };
      // Token, permissions, template or payment problems stop the whole send (190 = bad token, 10/200 = permission, 132xxx = template, 131042 = payment)
      if (err.code && ([190, 10, 200, 131042].includes(err.code) || (err.code >= 132000 && err.code < 133000))) throw new Error(`WhatsApp: ${err.message}`);
      await q("UPDATE marketing_recipients SET status='failed', error=? WHERE id=?", [err.message.slice(0, 500), r.id]);
    }
  }
  return { left: await finishIfDone(id) };
}
