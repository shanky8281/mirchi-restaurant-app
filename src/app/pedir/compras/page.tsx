import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";
import { StorePageShell } from "../StoreHeader";
import { OrdersList } from "../OrdersList";

export const metadata: Metadata = { title: `Mis compras · ${BRAND.name}`, robots: { index: false } };

export default function Page() {
  return <StorePageShell page="compras" title="Mis compras"><OrdersList view="past" /></StorePageShell>;
}
