import { getT } from "@/lib/lang";
import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";
import { StorePageShell } from "../StoreHeader";
import { OrdersList } from "../OrdersList";

export const metadata: Metadata = { title: `Mis compras · ${BRAND.name}`, robots: { index: false } };

export default async function Page() {
  const tr = await getT();
  return <StorePageShell page="compras" title={tr("Mis compras")}><OrdersList view="past" /></StorePageShell>;
}
