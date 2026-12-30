"use server";

import { refresh } from "next/cache";
import { setSetting } from "@/lib/uber";
import { guardAction } from "@/lib/auth";
import type { GuestInfo } from "@/lib/guest-rules";
import type { Result } from "../actions";

export async function saveGuestInfo(g: GuestInfo): Promise<Result> {
  await guardAction("ajustes");
  try {
    const t = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max) || null;
    const review = t(g.reviewUrl, 500);
    if (review && !/^https:\/\/[^\s"'<>]+$/.test(review)) return { ok: false, error: "El enlace de reseñas debe empezar con https://" };
    await setSetting("guest_wifi_name", t(g.wifiName, 64));
    await setSetting("guest_wifi_password", t(g.wifiPassword, 64));
    await setSetting("guest_review_url", review);
    refresh();
    return { ok: true, message: "Página del QR guardada" };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
