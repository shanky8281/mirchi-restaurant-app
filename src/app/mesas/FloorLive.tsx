"use client";

import { useRef, useState, useSyncExternalStore, useTransition } from "react";
import { At, DecorArt, FloorDefs, inOrder, lift, NumberTag, RoomFloor, TableArt, viewBox } from "@/components/floor/Pieces";
import { useT } from "@/components/Lang";
import type { FloorStyle, Place, Room } from "@/lib/floor-rules";
import { openTableTab } from "../pos-actions";

export type LiveTable = { id: string; name: string; seats: number; busy: boolean; /** Already written: total, time, reservation. */ lines: string[]; ready: number; unsent: number };

const KEY = "mesas_vista", CHANGE = "mesas-vista";
const watch = (f: () => void) => { window.addEventListener(CHANGE, f); window.addEventListener("storage", f); return () => { window.removeEventListener(CHANGE, f); window.removeEventListener("storage", f); }; };
const stored = () => { try { return localStorage.getItem(KEY); } catch { return null; } };

/** Plano or Lista, as each device prefers. Until somebody chooses: the plan on tablets and computers, the list on phones. */
export function FloorView({ plan, list }: { plan: React.ReactNode; list: React.ReactNode }) {
  const tr = useT();
  const view = useSyncExternalStore(watch, stored, () => null);
  const choose = (v: string) => { try { localStorage.setItem(KEY, v); } catch { /* private window: only this time */ } window.dispatchEvent(new Event(CHANGE)); };
  const button = (v: "plano" | "lista", text: string) => {
    const on = view ? view === v : null;
    const auto = v === "plano" ? "sm:border-brand sm:bg-brand sm:text-black" : "max-sm:border-brand max-sm:bg-brand max-sm:text-black";
    return <button type="button" aria-pressed={on ?? undefined} onClick={() => choose(v)} className={`rounded-lg border px-4 py-2 text-sm font-semibold ${on ? "border-brand bg-brand text-black" : "border-stone-300 text-stone-700"} ${on === null ? auto : ""}`}>{text}</button>;
  };
  return (
    <div className="space-y-4">
      <div className="flex gap-1.5" role="group" aria-label={tr("Vista")}>{button("plano", tr("Plano"))}{button("lista", tr("Lista"))}</div>
      {view !== "lista" && <div className={view ? "" : "max-sm:hidden"}>{plan}</div>}
      {view !== "plano" && <div className={view ? "" : "sm:hidden"}>{list}</div>}
    </div>
  );
}

export function FloorLive({ name, room, style, tables }: { name: string; room: Room; style: FloorStyle; tables: LiveTable[] }) {
  const tr = useT();
  const [opening, start] = useTransition();
  const [tapped, setTapped] = useState<string | null>(null);
  const busy = useRef(false);
  const open = (id: string) => {
    if (busy.current) return; // a double tap must not open two cuentas
    busy.current = true; setTapped(id);
    start(async () => { try { await openTableTab(id); } finally { busy.current = false; } });
  };
  const vb = viewBox(style, room.w, room.h);
  const pieces = inOrder(style, [
    ...room.decor.map((d) => ({ id: d.id, p: d as Place, flat: true, decor: d, table: null })),
    ...tables.map((t) => ({ id: t.id, p: room.tables[t.id] as Place, flat: false, decor: null, table: t })),
  ]);
  return (
    <div className="overflow-x-auto rounded-xl border border-stone-300">
      <svg viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} className="block w-full min-w-[680px] select-none" role="group" aria-label={name}>
        <FloorDefs />
        <RoomFloor style={style} w={room.w} h={room.h} grid={false} />
        {pieces.map(({ id, p, decor, table: t }) => decor ? <At key={id} p={p} look={style}><DecorArt d={decor} style={style} /></At> : t && (
          <At key={id} p={p} look={style} role="button" tabIndex={0} onClick={() => open(id)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(id); } }}
            aria-label={[tr("Mesa {0}", t.name), t.busy ? tr("ocupada") : tr("Libre · {0} personas", t.seats), ...t.lines, t.ready ? tr("{0} listos", t.ready) : ""].filter(Boolean).join(", ")}
            className={`floor-table cursor-pointer outline-none ${opening && tapped === id ? "animate-pulse" : ""}`}>
            <TableArt t={room.tables[id]} seats={t.seats} style={style} mood={t.busy ? "busy" : "free"} id={id} />
            <Tag t={t} y={-lift(style)} ready={t.ready === 1 ? tr("1 listo") : tr("{0} listos", t.ready)} unsent={tr("{0} sin enviar", t.unsent)} />
          </At>
        ))}
      </svg>
    </div>
  );
}

/** The number and, under it, what is going on at the table. */
function Tag({ t, y, ready, unsent }: { t: LiveTable; y: number; ready: string; unsent: string }) {
  const rows = [...t.lines.map((text) => ({ text, bg: "#111", fg: "#fff" })), ...(t.ready ? [{ text: ready, bg: "#059669", fg: "#fff" }] : []), ...(t.unsent ? [{ text: unsent, bg: "#b91c1c", fg: "#fff" }] : [])];
  const top = y - rows.length * 10;
  return (
    <g>
      <g transform={`translate(0 ${top})`}><NumberTag name={t.name} mood={t.busy ? "busy" : "free"} size={24} /></g>
      {rows.map((r, i) => {
        const text = r.text.length > 20 ? `${r.text.slice(0, 19)}…` : r.text, w = text.length * 8 + 14;
        return <g key={i} transform={`translate(0 ${top + 31 + i * 21})`}><rect x={-w / 2} y="-10" width={w} height="20" rx="4" fill={r.bg} fillOpacity=".92" /><text textAnchor="middle" dominantBaseline="central" fontSize="14" fontWeight="700" fill={r.fg}>{text}</text></g>;
      })}
    </g>
  );
}
