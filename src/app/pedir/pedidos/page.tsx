import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";
import { StorePageShell } from "../StoreHeader";
import { OrdersList } from "../OrdersList";

export const metadata: Metadata = { title: `Tus pedidos · ${BRAND.name}`, robots: { index: false } };

export default function Page() {
  return <StorePageShell page="pedidos" title="Tus pedidos"><OrdersList view="active" /></StorePageShell>;
}
