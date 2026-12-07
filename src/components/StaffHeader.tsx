"use client";
import { usePathname } from "next/navigation";

/** Hides the staff header on public pages (the customer menu at /carta). */
export function StaffHeader({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  if (path.startsWith("/carta") || path.startsWith("/privacidad") || path.startsWith("/pedir")) return null;
  return <>{children}</>;
}
