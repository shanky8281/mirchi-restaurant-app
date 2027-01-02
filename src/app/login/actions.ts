"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { countTry, endSession, longestPin, startSession, staffForSecret, tooManyPartial, tooManyTries, validPin } from "@/lib/auth";

import { linkPerson } from "@/lib/switch-app";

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

/**
 * PIN pad: checked after every digit from the 4th, so a correct PIN signs in as soon as its last digit is typed.
 * A wrong PIN that may still be half-typed answers "wait" and is not a wrong try; it only counts once it is as long
 * as the longest PIN in use (or the person presses Entrar).
 */
export async function pinLogin(pin: string, next: string, final = false, pass: string | null = null): Promise<{ wait: true } | { error: string }> {
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? h.get("x-real-ip") ?? "local").split(",")[0].trim();
  if (tooManyTries(ip)) return { error: "Demasiados intentos. Espera 5 minutos." };
  if (!validPin(pin)) return pin.length < 4 && !final ? { wait: true } : { error: "PIN incorrecto." };
  const complete = final || pin.length >= (await longestPin());
  if (!complete && tooManyPartial(ip)) return { error: "Demasiados intentos. Espera 5 minutos." };
  const id = await staffForSecret(pin);
  if (!id && !complete) return { wait: true };
  countTry(ip, !!id);
  if (!id) return { error: "PIN incorrecto." };
  if (pass) await linkPerson(pass, id);
  await startSession(id);
  redirect(next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/login") ? next : "/");
}

export async function logout() {
  await endSession();
  redirect("/login");
}
