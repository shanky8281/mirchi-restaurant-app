import { getT } from "@/lib/lang";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import type { Metadata } from "next";
import { getDb } from "@/lib/db";
import { BRAND } from "@/lib/brand";
import { getSetting } from "@/lib/pos";
import { getCampaign, listRecipients, getEmailConfig, getWhatsappConfig, whatsappReady, whatsappText, waLink, SEGMENTS, type Campaign, type Channel } from "@/lib/marketing";
import { NotConnected } from "@/components/NotConnected";
import { CampaignEditor } from "./CampaignEditor";
import { CampaignSend } from "./CampaignSend";
import { guardPage } from "@/lib/auth";

export const metadata: Metadata = { title: `Campaña · ${BRAND.name}` };

export default async function CampaignPage(props: PageProps<"/marketing/[id]">) {
  const tr = await getT();
  return <Suspense fallback={<p className="text-stone-500">{tr("Cargando…")}</p>}><CampaignScreen {...props} /></Suspense>;
}

async function CampaignScreen({ params, searchParams }: PageProps<"/marketing/[id]">) {
  await connection();
  await guardPage("marketing");
  if (!getDb()) return <NotConnected />;
  const { id } = await params;
  const sp = await searchParams;
  const [email, testEmail, wa] = await Promise.all([getEmailConfig(), getSetting("marketing_test_email"), getWhatsappConfig()]);
  const emailReady = !!email.apiKey && !!email.fromEmail;
  const waReady = whatsappReady(wa);
  const orderUrl = `https://${BRAND.domain}/pedir`;

  if (id === "nueva") {
    const channel: Channel = sp.canal === "whatsapp" ? "whatsapp" : "email";
    const blank: Campaign = {
      id: "", name: "", channel, audience: { segment: "all" }, subject: "", status: "draft",
      body: channel === "email"
        ? `Hola {nombre},\n\nEsta semana tenemos una sorpresa para ti en ${BRAND.name}.\n\n¡Te esperamos!`
        : `Hola {nombre} 👋 Esta semana tenemos una sorpresa para ti en ${BRAND.name}.`,
      button_text: channel === "email" ? "Pedir ahora" : "", button_url: orderUrl,
      recipients: 0, sent: 0, failed: 0, orders_after: 0, created_at: new Date().toISOString(), sent_at: null, wa_template: null, wa_status: null, wa_reason: null,
    };
    return <CampaignEditor campaign={blank} segments={SEGMENTS} emailReady={emailReady} waReady={waReady} testEmail={testEmail ?? ""} brandName={BRAND.name} />;
  }

  const campaign = await getCampaign(id);
  if (!campaign) notFound();
  if (campaign.status === "draft") {
    return <CampaignEditor campaign={campaign} segments={SEGMENTS} emailReady={emailReady} waReady={waReady} testEmail={testEmail ?? ""} brandName={BRAND.name} />;
  }
  const recipients = (await listRecipients(id)).map((r) => ({
    ...r,
    link: campaign.channel === "whatsapp" && !campaign.wa_template ? waLink(r.address, whatsappText(campaign, r.name)) : null,
  }));
  return <CampaignSend campaign={campaign} recipients={recipients} />;
}
