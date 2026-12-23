"use client";
import { useT } from "@/components/Lang";
import { useState, type ReactNode } from "react";

const TABS = [
  { key: "productos", label: "Platos y precios", short: "Platos" },
  { key: "opciones", label: "Opciones de platos", short: "Opciones" },
  { key: "horarios", label: "Horarios", short: "Horarios" },
  { key: "listas", label: "Listas de precios", short: "Listas" },
  { key: "excel", label: "Excel (cambios masivos)", short: "Excel" },
] as const;
type Key = (typeof TABS)[number]["key"];

export function MenuTabs(props: Record<Key, ReactNode>) {
  const tr = useT();
  const [tab, setTab] = useState<Key>("productos");
  return (
    <div className="space-y-5">
      <div role="tablist" className="no-scrollbar -mx-1 flex gap-1 overflow-x-auto rounded-xl bg-stone-200/70 p-1">
        {TABS.map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
            className={`flex-1 whitespace-nowrap rounded-lg px-4 py-2 text-sm font-semibold transition ${tab === t.key ? "bg-brand text-black" : "text-stone-600 hover:text-stone-900"}`}>
            <span className="sm:hidden">{tr(t.short)}</span><span className="max-sm:hidden">{tr(t.label)}</span>
          </button>
        ))}
      </div>
      {/* Keep all panels mounted so typed-in edits survive switching tabs. */}
      {TABS.map((t) => <div key={t.key} hidden={tab !== t.key}>{props[t.key]}</div>)}
    </div>
  );
}
