"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, makeToken } from "@/lib/session";

export async function login(_: string | null, formData: FormData): Promise<string | null> {
  const password = process.env.APP_PASSWORD;
  if (!password) redirect("/");
  if (String(formData.get("password") ?? "") !== password) return "Contraseña incorrecta.";
  (await cookies()).set(SESSION_COOKIE, await makeToken(password), {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 30 * 24 * 3600, path: "/",
  });
  const next = String(formData.get("next") ?? "/");
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/");
}
