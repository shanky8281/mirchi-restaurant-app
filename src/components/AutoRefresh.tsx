"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Re-fetches the page data every few seconds so screens shared by several devices stay up to date. */
export function AutoRefresh({ seconds = 5 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), seconds * 1000);
    return () => clearInterval(t);
  }, [router, seconds]);
  return null;
}
