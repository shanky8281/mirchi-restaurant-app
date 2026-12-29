"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { At, DecorArt, FloorDefs, inOrder, lift, NumberTag, RoomFloor, TableArt, toRoom, viewBox } from "@/components/floor/Pieces";
import { useT } from "@/components/Lang";
import type { EditorSector } from "@/lib/floor";
import { clamp, DECOR, freeSpot, reach, ROOM, SEATS, SHAPES, sizeFor, STYLES, type Decor, type DecorKind, type FloorStyle, type Place, type Room, type Shape } from "@/lib/floor-rules";
import { saveFloorPlan } from "./actions";

type Sector = EditorSector & { room: Room };
const STEP = 10;
const snap = (n: number) => Math.round(n / STEP) * STEP;
const newId = () => crypto.randomUUID();
const FIELD = "w-full rounded-lg border border-stone-300 bg-page px-3 py-2.5 text-stone-900";
const BTN = "rounded-lg border border-stone-300 px-3 py-2.5 text-sm font-semibold text-stone-900 hover:border-brand disabled:opacity-40";

export function FloorEditor({ start, startStyle, at }: { start: Sector[]; startStyle: FloorStyle; at: number }) {
  const tr = useT();
  const [sectors, setSectors] = useState(start);
  const [style, setStyle] = useState(startStyle);
  const [current, setCurrent] = useState(start[0].id);
  const [picked, setPicked] = useState<string | null>(null);
  const [undo, setUndo] = useState<Sector[][]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, save] = useTransition();
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: string; dx: number; dy: number; before: Sector[]; moved: boolean } | null>(null);
  const dirty = sectors !== start || style !== startStyle;
  useEffect(() => {
    if (!dirty || saving) return;
    const stop = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", stop);
    return () => window.removeEventListener("beforeunload", stop);
  }, [dirty, saving]);

  const sector = sectors.find((s) => s.id === current) ?? sectors[0], room = sector.room;
  const table = sector.tables.find((t) => t.id === picked), decor = room.decor.find((d) => d.id === picked);
  const place: Place | undefined = table ? room.tables[table.id] : decor;
  const all = sectors.flatMap((s) => s.tables);
  const names = all.map((t) => t.name.trim().toLocaleLowerCase("es"));
  const repeated = (name: string) => names.filter((n) => n === name.trim().toLocaleLowerCase("es")).length > 1;

  /** Every change goes through here, so it can be undone. */
  const change = (next: Sector[], keep = true) => { if (keep) setUndo((u) => [...u.slice(-49), sectors]); setSectors(next); setError(null); };
  const edit = (f: (s: Sector) => Sector, keep = true) => change(sectors.map((s) => (s.id === sector.id ? f(s) : s)), keep);
  const inside = (p: Place, isTable: boolean, r: Room) => {
    const half = reach(p, isTable);
    return { ...p, x: clamp(p.x, Math.min(half.x, r.w / 2), Math.max(r.w - half.x, r.w / 2)), y: clamp(p.y, Math.min(half.y, r.h / 2), Math.max(r.h - half.y, r.h / 2)) };
  };
  const put = (s: Sector, id: string, p: Partial<Place & { shape: Shape }>): Sector => s.room.tables[id]
    ? { ...s, room: { ...s.room, tables: { ...s.room.tables, [id]: { ...s.room.tables[id], ...inside({ ...s.room.tables[id], ...p }, true, s.room) } } } }
    : { ...s, room: { ...s.room, decor: s.room.decor.map((d) => (d.id === id ? { ...d, ...inside({ ...d, ...p }, false, s.room) } : d)) } };

  const nextNumber = () => { const used = new Set(all.map((t) => t.name.trim())); let n = 1; while (used.has(String(n))) n++; return String(n); };
  function addTable(shape: Shape, like?: { seats: number; p: Place }) {
    const id = newId(), seats = like?.seats ?? (shape === "round" ? 2 : shape === "square" ? 4 : 6);
    const size = like ? { w: like.p.w, h: like.p.h } : sizeFor(shape, seats), spot = freeSpot(room, size);
    edit((s) => ({ ...s, tables: [...s.tables, { id, name: nextNumber(), seats, busy: false }], room: { ...s.room, h: spot.h, tables: { ...s.room.tables, [id]: { ...size, x: spot.x, y: spot.y, rot: like?.p.rot ?? 0, shape } } } }));
    setPicked(id);
  }
  function addDecor(kind: DecorKind) {
    const k = DECOR.find((d) => d.key === kind)!, id = newId(), spot = freeSpot(room, k);
    edit((s) => ({ ...s, room: { ...s.room, h: spot.h, decor: [...s.room.decor, { id, kind, x: spot.x, y: spot.y, w: k.w, h: k.h, rot: 0, ...(kind === "text" ? { label: tr("Terraza") } : kind === "bar" ? { label: tr("Barra") } : {}) }] } }));
    setPicked(id);
  }
  function remove() {
    if (!picked || table?.busy) return;
    edit((s) => ({ ...s, tables: s.tables.filter((t) => t.id !== picked), room: { ...s.room, tables: Object.fromEntries(Object.entries(s.room.tables).filter(([id]) => id !== picked)), decor: s.room.decor.filter((d) => d.id !== picked) } }));
    setPicked(null);
  }
  const editTable = (p: { name?: string; seats?: number }) => edit((s) => {
    const next = { ...s, tables: s.tables.map((t) => (t.id === picked ? { ...t, ...p } : t)) };
    // More or fewer seats: a table of that size
    return p.seats && picked ? put(next, picked, sizeFor(s.room.tables[picked].shape, p.seats)) : next;
  });
  const setShape = (shape: Shape) => table && edit((s) => put(s, table.id, { shape, ...sizeFor(shape, table.seats) }));
  const label = (text: string) => edit((s) => ({ ...s, room: { ...s.room, decor: s.room.decor.map((d): Decor => (d.id === picked ? { ...d, label: text } : d)) } }));
  /** 1, 2, 3… as one reads: from left to right and from top to bottom, going on from the sectors before. */
  function renumber() {
    let n = 0;
    change(sectors.map((s) => {
      const order = [...s.tables].sort((a, b) => { const p = s.room.tables[a.id], q = s.room.tables[b.id]; return Math.round(p.y / 90) - Math.round(q.y / 90) || p.x - q.x; });
      const names = new Map(order.map((t) => [t.id, String(++n)]));
      return { ...s, tables: s.tables.map((t) => ({ ...t, name: names.get(t.id)! })) };
    }));
  }
  function moveToSector(to: string) {
    if (!table || to === sector.id) return;
    const target = sectors.find((s) => s.id === to)!, p = room.tables[table.id], spot = freeSpot(target.room, p);
    change(sectors.map((s) => s.id === sector.id
      ? { ...s, tables: s.tables.filter((t) => t.id !== table.id), room: { ...s.room, tables: Object.fromEntries(Object.entries(s.room.tables).filter(([id]) => id !== table.id)) } }
      : s.id === to ? { ...s, tables: [...s.tables, table], room: { ...s.room, h: spot.h, tables: { ...s.room.tables, [table.id]: { ...p, x: spot.x, y: spot.y } } } } : s));
    setCurrent(to);
  }
  function addSector() {
    const id = newId();
    change([...sectors, { id, name: tr("Sector {0}", sectors.length + 1), tables: [], room: { w: ROOM.w, h: ROOM.minH, tables: {}, decor: [] } }]);
    setCurrent(id); setPicked(null);
  }
  function resizeRoom(w: number, h: number) {
    edit((s) => {
      const r = { ...s.room, w: clamp(w, ROOM.minW, ROOM.maxW), h: clamp(h, ROOM.minH, ROOM.maxH) };
      return { ...s, room: { ...r, tables: Object.fromEntries(Object.entries(r.tables).map(([id, t]) => [id, { ...t, ...inside(t, true, r) }])), decor: r.decor.map((d) => ({ ...d, ...inside(d, false, r) })) } };
    });
  }

  const point = (e: React.PointerEvent) => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse());
    return toRoom(style, p);
  };
  const grab = (id: string, p: Place) => ({
    onPointerDown: (e: React.PointerEvent<SVGGElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      const at = point(e);
      setPicked(id);
      drag.current = { id, dx: p.x - at.x, dy: p.y - at.y, before: sectors, moved: false };
    },
    onPointerMove: (e: React.PointerEvent<SVGGElement>) => {
      const d = drag.current;
      if (!d || d.id !== id) return;
      const at = point(e), x = snap(at.x + d.dx), y = snap(at.y + d.dy);
      if (x === p.x && y === p.y) return;
      d.moved = true;
      edit((s) => put(s, id, { x, y }), false);
    },
    onPointerUp: () => { const d = drag.current; drag.current = null; if (d?.moved) setUndo((u) => [...u.slice(-49), d.before]); },
    onPointerCancel: () => { const d = drag.current; drag.current = null; if (d?.moved) setSectors(d.before); },
    onKeyDown: (e: React.KeyboardEvent) => {
      const by = { ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP] }[e.key];
      if (by) { e.preventDefault(); edit((s) => put(s, id, { x: p.x + by[0], y: p.y + by[1] })); }
      else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); remove(); }
    },
    onFocus: () => setPicked(id), tabIndex: 0, role: "button", className: "cursor-grab outline-none active:cursor-grabbing", style: { touchAction: "none" },
  });

  const vb = viewBox(style, room.w, room.h);
  const pieces = inOrder(style, [
    ...room.decor.map((d) => ({ id: d.id, p: d as Place, flat: true, decor: d, table: null })),
    ...sector.tables.map((t) => ({ id: t.id, p: room.tables[t.id] as Place, flat: false, decor: null, table: t })),
  ]);
  const problem = all.some((t) => !t.name.trim()) ? tr("Hay una mesa sin número.") : all.find((t) => repeated(t.name)) ? tr("Hay dos mesas con el número {0}.", all.find((t) => repeated(t.name))!.name) : null;

  const store = () => save(async () => {
    const r = await saveFloorPlan({ at, style, known: start.flatMap((s) => s.tables.map((t) => t.id)), sectors: sectors.map((s) => ({ id: s.id, name: s.name, room: s.room, tables: s.tables.map(({ id, name, seats }) => ({ id, name, seats })) })) }).catch((e) => {
      if (String(e?.digest).startsWith("NEXT_REDIRECT")) throw e;
      return { error: "No se pudo guardar el plano. Intenta otra vez." };
    });
    if (r?.error) setError(r.error);
  });

  const stepper = (text: string, value: number, set: (n: number) => void, min: number, max: number, step = 1) => (
    <div>
      <span className="mb-1 block text-xs font-semibold text-stone-600">{text}</span>
      <div className="flex items-center overflow-hidden rounded-lg border border-stone-300">
        <button type="button" aria-label={tr("{0}: menos", text)} disabled={value <= min} onClick={() => set(Math.max(min, value - step))} className="h-11 flex-1 text-xl font-bold hover:bg-stone-100 disabled:opacity-30">−</button>
        <b className="figures min-w-12 text-center text-lg">{value}</b>
        <button type="button" aria-label={tr("{0}: más", text)} disabled={value >= max} onClick={() => set(Math.min(max, value + step))} className="h-11 flex-1 text-xl font-bold hover:bg-stone-100 disabled:opacity-30">+</button>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">{tr("Plano de mesas")}</h1>
          <p className="text-sm text-stone-600">{tr("Arrastra las mesas a su lugar. Toca una para cambiar su número, sillas y forma.")}</p>
        </div>
        <div className="flex gap-2">
          <button type="button" className={BTN} disabled={!undo.length || saving} onClick={() => { setSectors(undo[undo.length - 1]); setUndo(undo.slice(0, -1)); setPicked(null); }}>↶ {tr("Deshacer")}</button>
          <Link href="/mesas" prefetch={false} className={BTN} onClick={(e) => { if (dirty && !window.confirm(tr("Hay cambios sin guardar. ¿Salir sin guardarlos?"))) e.preventDefault(); }}>{tr("Cancelar")}</Link>
          <button type="button" onClick={store} disabled={saving || !!problem} className="rounded-lg bg-brand px-5 py-2.5 text-sm font-bold text-black disabled:opacity-50">{saving ? tr("Guardando…") : tr("Guardar plano")}</button>
        </div>
      </div>
      {(error || problem) && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{error ? tr(error) : problem}</p>}

      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={tr("Sectores")}>
          {sectors.map((s) => <button key={s.id} type="button" aria-pressed={s.id === sector.id} onClick={() => { setCurrent(s.id); setPicked(null); }}
            className={`rounded-lg border px-3 py-2 text-sm font-semibold ${s.id === sector.id ? "border-brand bg-brand text-black" : "border-stone-300 text-stone-700"}`}>{s.name} <span className="opacity-60">{s.tables.length}</span></button>)}
          <button type="button" onClick={addSector} className="rounded-lg border border-dashed border-stone-400 px-3 py-2 text-sm font-semibold text-stone-700">+ {tr("Sector")}</button>
        </div>
        <div className="flex items-center gap-1.5 sm:ml-auto" role="group" aria-label={tr("Estilo")}>
          <span className="text-xs font-semibold text-stone-600">{tr("Estilo")}</span>
          {STYLES.map((s) => <button key={s.key} type="button" aria-pressed={style === s.key} onClick={() => setStyle(s.key)} className={`rounded-lg border px-3 py-2 text-sm font-semibold ${style === s.key ? "border-brand bg-brand text-black" : "border-stone-300 text-stone-700"}`}>{tr(s.label)}</button>)}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 text-sm">
        <span className="mr-1 font-semibold text-stone-900">{tr("Agregar mesa")}</span>
        {SHAPES.map((s) => <button key={s.key} type="button" onClick={() => addTable(s.key)} className={BTN}>+ {tr(s.label)}</button>)}
        <span className="ml-3 mr-1 font-semibold text-stone-900">{tr("Agregar otra cosa")}</span>
        {DECOR.map((d) => <button key={d.key} type="button" onClick={() => addDecor(d.key)} className={BTN}>+ {tr(d.label)}</button>)}
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_280px]">
        <div className="overflow-x-auto rounded-xl border border-stone-300">
          <svg ref={svg} viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} className="block w-full min-w-[640px] select-none" role="group" aria-label={sector.name}>
            <FloorDefs />
            <g onPointerDown={() => setPicked(null)}><RoomFloor style={style} w={room.w} h={room.h} grid /></g>
            {pieces.map(({ id, p, decor: d, table: t }) => {
              const half = reach(p, !!t), on = id === picked;
              return (
                <At key={id} p={p} look={style} {...grab(id, p)} aria-label={t ? tr("Mesa {0}, {1} personas", t.name, t.seats) : tr(DECOR.find((k) => k.key === d!.kind)!.label)}>
                  {on && <g transform={style === "3d" ? "scale(1 .66)" : undefined}><rect x={-half.x - 6} y={-half.y - 6} width={2 * half.x + 12} height={2 * half.y + 12} rx="8" fill="#ffc400" fillOpacity=".14" stroke="#ffc400" strokeWidth="3" strokeDasharray="9 6" /></g>}
                  {/* A finger needs more than a thin wall to grab */}
                  <circle r={24} fill="transparent" />
                  {t ? <><TableArt t={room.tables[id]} seats={t.seats} style={style} mood="free" id={id} /><g transform={`translate(0 ${-lift(style)})`}><NumberTag name={t.name || "?"} mood="free" /></g></> : <DecorArt d={d!} style={style} />}
                </At>
              );
            })}
          </svg>
        </div>

        <aside className="space-y-4 rounded-xl border border-stone-200 bg-card p-4">
          {table && place ? (
            <>
              <label className="block"><span className="mb-1 block text-xs font-semibold text-stone-600">{tr("Número o nombre")}</span>
                <input value={table.name} maxLength={20} onChange={(e) => editTable({ name: e.target.value })} aria-invalid={repeated(table.name) || !table.name.trim()} className={`${FIELD} text-lg font-bold ${repeated(table.name) || !table.name.trim() ? "border-red-500" : ""}`} /></label>
              {stepper(tr("Sillas"), table.seats, (seats) => editTable({ seats }), SEATS.min, SEATS.max)}
              <div className="grid grid-cols-3 gap-1.5" role="group" aria-label={tr("Forma")}>
                {SHAPES.map((s) => <button key={s.key} type="button" aria-pressed={room.tables[table.id].shape === s.key} onClick={() => setShape(s.key)} className={`rounded-lg border px-1 py-2 text-xs font-semibold ${room.tables[table.id].shape === s.key ? "border-brand bg-brand text-black" : "border-stone-300"}`}>{tr(s.label)}</button>)}
              </div>
            </>
          ) : decor && place ? (
            <>
              <h2 className="font-bold">{tr(DECOR.find((k) => k.key === decor.kind)!.label)}</h2>
              {(decor.kind === "text" || decor.kind === "bar") && <input value={decor.label ?? ""} maxLength={40} aria-label={tr("Texto")} onChange={(e) => label(e.target.value)} className={FIELD} />}
            </>
          ) : (
            <>
              <p className="text-sm text-stone-700"><b className="figures text-3xl text-stone-900">{all.length}</b> {tr("mesas en total, {0} sillas", all.reduce((n, t) => n + t.seats, 0))}</p>
              <label className="block"><span className="mb-1 block text-xs font-semibold text-stone-600">{tr("Nombre del sector")}</span>
                <input value={sector.name} maxLength={60} onChange={(e) => edit((s) => ({ ...s, name: e.target.value }))} className={FIELD} /></label>
              <div className="grid grid-cols-2 gap-2">
                {stepper(tr("Ancho"), room.w, (w) => resizeRoom(w, room.h), ROOM.minW, ROOM.maxW, 100)}
                {stepper(tr("Largo"), room.h, (h) => resizeRoom(room.w, h), ROOM.minH, ROOM.maxH, 100)}
              </div>
              <button type="button" onClick={renumber} disabled={!all.length} className={`${BTN} w-full`}>{tr("Numerar todas: 1, 2, 3…")}</button>
              {sectors.length > 1 && <button type="button" disabled={sector.tables.length > 0} title={sector.tables.length ? tr("Primero mueve o quita sus mesas.") : undefined} onClick={() => { const rest = sectors.filter((s) => s.id !== sector.id); change(rest); setCurrent(rest[0].id); }} className={`${BTN} w-full`}>{tr("Quitar sector")}</button>}
            </>
          )}
          {place && picked && (
            <>
              <div className="grid grid-cols-2 gap-2">
                {stepper(table && room.tables[table.id].shape !== "rect" || decor?.kind === "plant" ? tr("Tamaño") : tr("Ancho"), place.w, (w) => edit((s) => put(s, picked, (table && room.tables[table.id].shape !== "rect") || decor?.kind === "plant" ? { w, h: w } : { w })), 30, 1200, 10)}
                {!(table && room.tables[table.id].shape !== "rect") && decor?.kind !== "plant" && stepper(tr("Largo"), place.h, (h) => edit((s) => put(s, picked, { h })), 14, 600, 10)}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button type="button" className={BTN} onClick={() => edit((s) => put(s, picked, { rot: (place.rot + 345) % 360 }))}>↺ {tr("Girar")}</button>
                <button type="button" className={BTN} onClick={() => edit((s) => put(s, picked, { rot: (place.rot + 15) % 360 }))}>↻ {tr("Girar")}</button>
              </div>
              {table && sectors.length > 1 && <label className="block"><span className="mb-1 block text-xs font-semibold text-stone-600">{tr("Sector")}</span>
                <select value={sector.id} onChange={(e) => moveToSector(e.target.value)} className={FIELD}>{sectors.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
              {table && <button type="button" className={`${BTN} w-full`} onClick={() => addTable(room.tables[table.id].shape, { seats: table.seats, p: place })}>{tr("Duplicar")}</button>}
              <button type="button" disabled={table?.busy} onClick={remove} className="w-full rounded-lg border border-red-500 px-3 py-2.5 text-sm font-semibold text-red-700 disabled:opacity-40">{table ? tr("Quitar mesa") : tr("Quitar")}</button>
              {table?.busy && <p className="text-xs text-stone-600">{tr("Tiene una cuenta abierta: ciérrala antes de quitarla.")}</p>}
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
