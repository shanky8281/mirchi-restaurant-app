import { getT } from "@/lib/lang";
import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { getDb } from "@/lib/db";
import { BRAND } from "@/lib/brand";
import { getSetting } from "@/lib/pos";
import { listCampaigns, audienceCounts, getEmailConfig, getWhatsappConfig, SEGMENTS } from "@/lib/marketing";
import { NotConnected } from "@/components/NotConnected";
import { MarketingHome } from "./MarketingHome";
import { copyMembersToCustomers } from "@/lib/club";
import { guardPage } from "@/lib/auth";

export const metadata: Metadata = { title: `Marketing · ${BRAND.name}` };

/** Email and WhatsApp campaigns to the customers in Clientes. */
export default async function MarketingPage() {
  const tr = await getT();
  return <Suspense fallback={<p className="text-stone-500">{tr("Cargando…")}</p>}><Marketing /></Suspense>;
}

async function Marketing() {
  await connection();
  await guardPage("marketing");
  if (!getDb()) return <NotConnected />;
  await copyMembersToCustomers(); // the club's members can get campaigns too
  const [campaigns, counts, email, testEmail, wa] = await Promise.all([listCampaigns(), audienceCounts(), getEmailConfig(), getSetting("marketing_test_email"), getWhatsappConfig()]);
  return (
    <MarketingHome campaigns={campaigns} counts={counts} segments={SEGMENTS}
      email={{ hasKey: !!email.apiKey, fromEmail: email.fromEmail, fromName: email.fromName, testEmail: testEmail ?? "" }}
      whatsapp={{ hasToken: !!wa.token, phoneId: wa.phoneId, wabaId: wa.wabaId }} />
  );
}
