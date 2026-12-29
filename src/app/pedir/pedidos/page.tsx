import { getT } from "@/lib/lang";
import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";
import { StorePageShell } from "../StoreHeader";
import { OrdersList } from "../OrdersList";

export const metadata: Metadata = { title: `Tus pedidos · ${BRAND.name}`, robots: { index: false } };

export default async function Page() {
  const tr = await getT();
  return <StorePageShell page="pedidos" title={tr("Tus pedidos")}><OrdersList view="active" /></StorePageShell>;
}
