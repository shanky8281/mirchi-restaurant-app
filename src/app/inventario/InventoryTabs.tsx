"use client";

import Link from "next/link";
import { useT } from "@/components/Lang";
import type { StockRow } from "@/lib/inventory-rules";
import type { Res } from "./actions";

export const field = "rounded-xl border border-stone-300 bg-card px-3 py-2.5 text-sm";
export const mainBtn = "rounded-xl bg-brand px-4 py-2.5 text-sm font-bold text-black disabled:opacity-60";
export const lineBtn = "rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700 disabled:opacity-60";
export const chip = (on: boolean) => `rounded-full border px-4 py-2 text-sm font-semibold ${on ? "border-brand bg-brand text-black" : "border-stone-200 bg-card text-stone-700"}`;

/** Search without accents or capitals. */
export const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export const useIngredientName = () => { const { lang } = useT(); return (r: Pick<StockRow, "name" | "nameEn">) => (lang === "en" && r.nameEn) || r.name; };
export const matches = (r: Pick<StockRow, "name" | "nameEn">, text: string) => plain(`${r.name} ${r.nameEn ?? ""}`).includes(plain(text.trim()));

export function byCategory(rows: StockRow[]) {
  const out = new Map<string, StockRow[]>();
  for (const r of rows) out.set(r.category, [...(out.get(r.category) ?? []), r]);
  return [...out];
}

export const when = (locale: string, iso: string) => new Date(iso).toLocaleString(locale, { timeZone: "America/Santiago", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function Note({ r }: { r: Res | null }) {
  const tr = useT();
  return r && <p role="status" className={`rounded-lg px-3 py-2 text-sm ${r.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"}`}>{tr(r.ok ? r.message : r.error)}</p>;
}

export function InventoryTabs({ tab, canCount, canEdit }: { tab: string; canCount: boolean; canEdit: boolean }) {
  const tr = useT();
  const tabs = [["stock", "Stock", true], ["contar", "Contar", canCount], ["recetas", "Recetas", canEdit]] as const;
  return (
    <nav aria-label={tr("Inventario")} className="flex gap-1 border-b border-stone-200">
      {tabs.filter((t) => t[2]).map(([key, label]) => (
        <Link key={key} href={key === "stock" ? "/inventario" : `/inventario?ver=${key}`} aria-current={tab === key ? "page" : undefined}
          className={`border-b-2 px-4 py-2.5 text-sm font-semibold ${tab === key ? "border-brand text-brand" : "border-transparent text-stone-600 hover:text-stone-900"}`}>{tr(label)}</Link>
      ))}
    </nav>
  );
}
