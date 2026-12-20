"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { countTry, endSession, startSession, staffForSecret, tooManyTries } from "@/lib/auth";

export async function login(_: string | null, formData: FormData): Promise<string | null> {
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? h.get("x-real-ip") ?? "local").split(",")[0].trim();
  if (tooManyTries(ip)) return "Demasiados intentos. Espera 5 minutos.";
  const secret = String(formData.get("pin") ?? "").trim();
  if (secret.length < 4) return "Ingresa tu PIN.";
  const id = await staffForSecret(secret);
  countTry(ip, !!id);
  if (!id) return "PIN incorrecto.";
  await startSession(id);
  const next = String(formData.get("next") ?? "/");
  redirect(next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/login") ? next : "/");
}

export async function logout() {
  await endSession();
  redirect("/login");
}
