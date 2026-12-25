"use client";
import { usePathname } from "next/navigation";
import { AutoPrinter } from "@/components/print";
import { SoundWatcher } from "@/components/sound";

/** Hides the staff header on public pages (the customer menu at /carta). */
export function StaffHeader({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  if (path.startsWith("/carta") || path.startsWith("/privacidad") || path.startsWith("/pedir") || path.startsWith("/boleta")) return null;
  if (path.startsWith("/imprimir")) return null;
  if (path.startsWith("/login") || path.startsWith("/setup") || path.startsWith("/inicio")) return <>{children}</>;
  // The kitchen TV shows only the orders; new orders still ring there
  if (path === "/cocina/tv") return <SoundWatcher />;
  return <>{children}<AutoPrinter /><SoundWatcher /></>;
}
