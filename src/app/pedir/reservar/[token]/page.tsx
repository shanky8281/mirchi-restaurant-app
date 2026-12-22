import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { BRAND } from "@/lib/brand";
import { getDb } from "@/lib/db";
import { longDay, people } from "@/lib/reserva-rules";
import { minutesUntil, reservaByToken, reservaConfig } from "@/lib/reservas";
import { toHHMM } from "@/lib/schedule";
import { getSiteInfo } from "@/lib/site";
import { StorePageShell } from "../../StoreHeader";
import { CancelReserva } from "./CancelReserva";

export const metadata: Metadata = { title: `Tu reserva · ${BRAND.name}`, robots: { index: false } };

export default function Page(props: PageProps<"/pedir/reservar/[token]">) {
  return <StorePageShell page="reservar"><Suspense fallback={<p className="py-10 text-center text-stone-500">Cargando…</p>}><Detail {...props} /></Suspense></StorePageShell>;
}

const TITLE = { pending: "Recibimos tu reserva", confirmed: "Tu mesa está reservada", seated: "¡Que lo disfrutes!", noshow: "No alcanzaste a llegar", cancelled: "Reserva cancelada" };

async function Detail({ params }: PageProps<"/pedir/reservar/[token]">) {
  await connection();
  const r = getDb() ? await reservaByToken((await params).token) : null;
  if (!r) notFound();
  const [site, c] = await Promise.all([getSiteInfo(), reservaConfig()]);
  const address = site.address || BRAND.address, phone = site.phone || site.whatsapp || BRAND.phone;
  const live = (r.status === "pending" || r.status === "confirmed") && minutesUntil(r.day, r.minute) > 0;
  return (
    <div className="space-y-7">
      <h1 className={`display text-[2.9rem] leading-[1.08] sm:text-6xl ${r.status === "confirmed" ? "text-brand" : "text-white"}`}>{TITLE[r.status]}</h1>
      {r.status === "pending" && <p className="text-lg text-stone-700">El restaurante la confirmará pronto. Guarda esta página para ver la respuesta.</p>}
      <dl className="grid gap-px bg-stone-200 sm:grid-cols-2">
        {[["Día", longDay(r.day)], ["Hora", toHHMM(r.minute)], ["Mesa para", people(r.party)], ["A nombre de", r.name], ["Código", r.code], ...(r.occasion ? [["Celebración", r.occasion]] : []), ...(r.note ? [["Nota", r.note]] : [])].map(([k, v]) => (
          <div key={k} className="bg-card p-4"><dt className="text-sm text-stone-600">{k}</dt><dd className="mt-0.5 text-lg font-semibold text-white">{v}</dd></div>
        ))}
      </dl>
      {live && r.status === "confirmed" && c.after && <p className="whitespace-pre-line text-stone-700">{c.after}</p>}
      {live && address && <p className="text-stone-700">{address}. <Link href="/pedir/local" className="font-semibold text-brand underline">Cómo llegar</Link></p>}
      {live ? <CancelReserva token={r.token} phone={phone} /> : <Link href="/pedir/reservar" className="btn btn-main">Hacer otra reserva</Link>}
    </div>
  );
}
