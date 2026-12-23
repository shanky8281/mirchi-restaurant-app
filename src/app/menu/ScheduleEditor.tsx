"use client";
import { useT } from "@/components/Lang";
import { useState, useTransition } from "react";
import { saveCategorySchedule } from "../pos-actions";
import { DAY_NAMES, describe, fromHHMM, toHHMM, type CategorySchedule } from "@/lib/schedule";

type S = Pick<CategorySchedule, "mode" | "days" | "from_minute" | "to_minute"> | null;

function ChannelEditor({ categoryId, channel, label, initial }: { categoryId: string; channel: "mesa" | "delivery"; label: string; initial: S }) {
  const tr = useT();
  const [mode, setMode] = useState(initial?.mode ?? "always");
  const [days, setDays] = useState<number[]>((initial?.days ?? "1,2,3,4,5,6,7").split(",").map(Number));
  const [from, setFrom] = useState(toHHMM(initial?.from_minute ?? 720));
  const [to, setTo] = useState(toHHMM(initial?.to_minute ?? 960));
  const [pending, start] = useTransition();
  const [saved, setSaved] = useState(false);

  const save = (m = mode, d = days, f = from, t = to) => {
    setSaved(false);
    start(async () => {
      const toMin = fromHHMM(t) === 0 ? 1440 : fromHHMM(t);
      await saveCategorySchedule(categoryId, channel, m, d, fromHHMM(f), toMin);
      setSaved(true);
    });
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <span className="w-16 text-xs font-semibold uppercase text-stone-500">{tr(label)}</span>
        <div className="flex overflow-hidden rounded-lg border border-stone-300 text-xs">
          {([["always", tr("Siempre")], ["schedule", tr("Horario")], ["never", tr("Nunca")]] as const).map(([v, t]) => (
            <button key={v} disabled={pending} onClick={() => { setMode(v); if (v !== "schedule") save(v); }}
              className={`px-3 py-1.5 ${mode === v ? (v === "never" ? "bg-stone-800 text-black" : "bg-brand text-black") : "bg-card text-stone-700"}`}>{t}</button>
          ))}
        </div>
        {saved && !pending && <span className="text-xs text-emerald-600">{tr("✓ Guardado")}</span>}
      </div>
      {mode === "schedule" && (
        <div className="ml-[4.5rem] flex flex-wrap items-center gap-2 text-xs">
          {DAY_NAMES.map((n, i) => {
            const d = i + 1, on = days.includes(d);
            return <button key={d} onClick={() => setDays(on ? days.filter((x) => x !== d) : [...days, d])}
              className={`h-8 w-10 rounded-lg border ${on ? "border-brand bg-brand/10 font-semibold text-brand" : "border-stone-300 text-stone-500"}`}>{tr(n)}</button>;
          })}
          <input type="time" value={from} onChange={(e) => setFrom(e.target.value)} className="rounded-lg border border-stone-300 px-2 py-1.5" />
          <span className="text-stone-500">{tr("a")}</span>
          <input type="time" value={to} onChange={(e) => setTo(e.target.value)} className="rounded-lg border border-stone-300 px-2 py-1.5" />
          <button disabled={pending || days.length === 0} onClick={() => save()} className="rounded-lg bg-stone-900 px-3 py-1.5 font-semibold text-black disabled:opacity-40">{tr("Guardar")}</button>
        </div>
      )}
    </div>
  );
}

export function ScheduleEditor({ categoryId, name, count, mesa, delivery }: { categoryId: string; name: string; count: number; mesa: S; delivery: S }) {
  const tr = useT();
  const [open, setOpen] = useState(false);
  const summary = (s: S) => tr(describe(s ? ({ category_id: categoryId, channel: "mesa", ...s } as CategorySchedule) : undefined));
  return (
    <div className="py-3">
      <button onClick={() => setOpen(!open)} className="flex w-full items-center justify-between gap-3 text-left">
        <span className="font-medium text-stone-900">{name} <span className="text-xs font-normal text-stone-400">({count})</span></span>
        <span className="flex flex-wrap justify-end gap-1.5 text-xs">
          <span className={`rounded-full px-2 py-0.5 ${mesa && mesa.mode !== "always" ? "bg-brand/15 text-brand" : "bg-stone-100 text-stone-500"}`}>{tr("Mesa: {0}", summary(mesa))}</span>
          <span className={`rounded-full px-2 py-0.5 ${delivery && delivery.mode !== "always" ? "bg-brand/15 text-brand" : "bg-stone-100 text-stone-500"}`}>{tr("Delivery: {0}", summary(delivery))}</span>
          <span className="text-stone-400">{open ? "▲" : "▼"}</span>
        </span>
      </button>
      {open && (
        <div className="mt-3 space-y-3 rounded-xl bg-stone-50 p-3">
          <ChannelEditor categoryId={categoryId} channel="mesa" label={tr("Mesa")} initial={mesa} />
          <ChannelEditor categoryId={categoryId} channel="delivery" label={tr("Delivery")} initial={delivery} />
        </div>
      )}
    </div>
  );
}
