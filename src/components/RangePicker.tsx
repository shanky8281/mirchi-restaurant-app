import Link from "next/link";
import { PRESETS, type Range } from "@/lib/range";

/** Preset buttons + custom dates (plain GET form, works without JavaScript). */
export function RangePicker({ path, range, extra = {} }: { path: string; range: Range; extra?: Record<string, string> }) {
  const qs = (o: Record<string, string>) => new URLSearchParams({ ...extra, ...o }).toString();
  return (
    <div className="flex flex-wrap items-end gap-2">
      {PRESETS.map(([k, label]) => (
        <Link key={k} href={`${path}?${qs({ p: k })}`}
          className={`rounded-full border px-3.5 py-2 text-sm font-semibold ${range.preset === k ? "border-red-600 bg-red-600 text-white" : "border-stone-200 bg-white text-stone-700"}`}>{label}</Link>
      ))}
      <form action={path} className="flex flex-wrap items-end gap-2">
        {Object.entries(extra).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
        <label className="text-xs font-semibold text-stone-500">Desde<input type="date" name="desde" defaultValue={range.desde} className="mt-0.5 block rounded-xl border border-stone-300 bg-white px-2 py-1.5 text-sm text-stone-800" /></label>
        <label className="text-xs font-semibold text-stone-500">Hasta<input type="date" name="hasta" defaultValue={range.hasta} className="mt-0.5 block rounded-xl border border-stone-300 bg-white px-2 py-1.5 text-sm text-stone-800" /></label>
        <button className="rounded-xl bg-stone-900 px-4 py-2 text-sm font-semibold text-white">Ver</button>
      </form>
    </div>
  );
}
