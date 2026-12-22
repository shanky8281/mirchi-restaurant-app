import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";
import { CLUB } from "@/lib/club-rules";
import { StorePageShell } from "../StoreHeader";
import { ClubScreen } from "./ClubScreen";

export const metadata: Metadata = { title: `${CLUB.name} · ${BRAND.name}`, description: `${CLUB.name}: un solo club para Casa Aji y Mirchi. Junta ${CLUB.points} en cada compra.` };

export default function Page() {
  return <StorePageShell page="club"><ClubScreen /></StorePageShell>;
}
