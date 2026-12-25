"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { isOnline, useLive } from "./live";

/** Keeps a page up to date: the server tells it when something changed. Once a minute it also refreshes by itself, for
 * times written by the server and as a safety net. Never while the site doesn't answer: the browser's error page would stay. */
export function AutoRefresh() {
  const router = useRouter();
  useLive(() => router.refresh());
  useEffect(() => {
    const t = setInterval(() => { if (!document.hidden && isOnline()) router.refresh(); }, 60_000);
    return () => clearInterval(t);
  }, [router]);
  return null;
}
