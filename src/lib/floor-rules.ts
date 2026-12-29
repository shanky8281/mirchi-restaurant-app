// The drawn layout of the restaurant (Mesas → Diseñar plano): shared by the editor, the live plan and the server.
// Everything is measured in centimetres of the room, more or less: a chair is 34 wide.

export type Shape = "round" | "square" | "rect";
export const SHAPES: { key: Shape; label: string }[] = [
  { key: "round", label: "Redonda" }, { key: "square", label: "Cuadrada" }, { key: "rect", label: "Rectangular" },
];
export type DecorKind = "wall" | "bar" | "plant" | "door" | "text";
export const DECOR: { key: DecorKind; label: string; w: number; h: number }[] = [
  { key: "wall", label: "Pared", w: 200, h: 14 }, { key: "bar", label: "Barra", w: 220, h: 60 },
  { key: "plant", label: "Planta", w: 50, h: 50 }, { key: "door", label: "Puerta", w: 90, h: 14 }, { key: "text", label: "Texto", w: 120, h: 30 },
];
export type FloorStyle = "real" | "simple" | "3d";
export const STYLES: { key: FloorStyle; label: string }[] = [
  { key: "real", label: "Realista" }, { key: "simple", label: "Simple" }, { key: "3d", label: "3D" },
];

/** x and y are the middle of the piece; rot in degrees. */
export type Place = { x: number; y: number; w: number; h: number; rot: number };
export type TablePlace = Place & { shape: Shape };
export type Decor = Place & { id: string; kind: DecorKind; label?: string };
export type Room = { w: number; h: number; tables: Record<string, TablePlace>; decor: Decor[] };
/** `at` changes with each save, so two people editing at once do not erase each other's work. */
export type FloorDesign = { style: FloorStyle; at: number; rooms: Record<string, Room> };

export const ROOM = { w: 1000, minW: 500, minH: 400, maxW: 2000, maxH: 1600 };
export const CHAIR = 34;
export const SEATS = { min: 1, max: 24 };
export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** A good size of table for so many seats. */
export function sizeFor(shape: Shape, seats: number): { w: number; h: number } {
  if (shape === "round") { const d = clamp(Math.round(seats * 13 + 42), 74, 260); return { w: d, h: d }; }
  if (shape === "square") { const d = clamp(78 + Math.max(0, seats - 4) * 12, 78, 300); return { w: d, h: d }; }
  return { w: clamp(Math.ceil((seats > 5 ? seats - 2 : seats) / 2) * 46 + 24, 110, 560), h: 80 };
}
export const shapeFor = (seats: number): Shape => (seats <= 2 ? "round" : seats <= 4 ? "square" : "rect");

/** Where the chairs go around a table without turning it. rot: which way each one looks. */
export function chairs(shape: Shape, w: number, h: number, seats: number): { x: number; y: number; rot: number }[] {
  const gap = CHAIR / 2 - 6; // a little under the table
  if (shape === "round") return Array.from({ length: seats }, (_, i) => {
    const a = (i / seats) * 2 * Math.PI - Math.PI / 2, r = w / 2 + gap;
    return { x: Math.cos(a) * r, y: Math.sin(a) * r, rot: (a * 180) / Math.PI + 90 };
  });
  // One by one to the side with most free space per chair: long sides first, always balanced
  const sides = [{ len: w, n: 0 }, { len: w, n: 0 }, { len: h, n: 0 }, { len: h, n: 0 }];
  for (let i = 0; i < seats; i++) sides.reduce((best, s) => (s.len / (s.n + 1) > best.len / (best.n + 1) + 0.01 ? s : best)).n++;
  const spot = (side: number, i: number, n: number) => (side < 2 ? w : h) * ((i + 0.5) / n - 0.5);
  return sides.flatMap(({ n }, side) => Array.from({ length: n }, (_, i) => {
    const p = spot(side, i, n);
    return side === 0 ? { x: p, y: -h / 2 - gap, rot: 0 } : side === 1 ? { x: p, y: h / 2 + gap, rot: 180 }
      : side === 2 ? { x: w / 2 + gap, y: p, rot: 90 } : { x: -w / 2 - gap, y: p, rot: 270 };
  }));
}

/** Half of the space a piece takes on each axis once turned, chairs included. */
export function reach(p: Place, isTable: boolean) {
  const a = (p.rot * Math.PI) / 180, m = isTable ? CHAIR - 6 : 0, w = p.w + 2 * m, h = p.h + 2 * m;
  return { x: (Math.abs(Math.cos(a)) * w + Math.abs(Math.sin(a)) * h) / 2, y: (Math.abs(Math.sin(a)) * w + Math.abs(Math.cos(a)) * h) / 2 };
}

/** A free place for a new piece; the room grows downwards when it is full. */
export function freeSpot(room: Room, size: { w: number; h: number }): { x: number; y: number; h: number } {
  const taken = [...Object.values(room.tables).map((t) => ({ t, r: reach(t, true) })), ...room.decor.map((t) => ({ t, r: reach(t, false) }))];
  const mine = reach({ x: 0, y: 0, rot: 0, ...size }, true), gap = 14;
  for (let height = room.h; ; height = Math.min(ROOM.maxH, height + 100)) {
    for (let y = mine.y + 20; y + mine.y <= height - 10; y += 20)
      for (let x = mine.x + 20; x + mine.x <= room.w - 10; x += 20)
        if (taken.every(({ t, r }) => Math.abs(t.x - x) >= r.x + mine.x + gap || Math.abs(t.y - y) >= r.y + mine.y + gap)) return { x, y, h: height };
    if (height >= ROOM.maxH) return { x: room.w / 2, y: room.h / 2, h: room.h };
  }
}

/** The room with a place for every table: the ones nobody has placed yet go to free places, in order. */
export function fillRoom(room: Room | undefined, tables: { id: string; seats: number }[]): Room {
  const out: Room = { w: room?.w ?? ROOM.w, h: room?.h ?? ROOM.minH, tables: {}, decor: room?.decor ?? [] };
  for (const t of tables) if (room?.tables[t.id]) out.tables[t.id] = room.tables[t.id];
  for (const t of tables) {
    if (out.tables[t.id]) continue;
    const shape = shapeFor(t.seats), size = sizeFor(shape, t.seats), spot = freeSpot(out, size);
    out.h = spot.h;
    out.tables[t.id] = { x: spot.x, y: spot.y, ...size, rot: 0, shape };
  }
  return out;
}

const num = (v: unknown, min: number, max: number) => { const n = Number(v); if (!Number.isFinite(n)) throw new Error("El plano tiene una medida que no es válida."); return Math.round(clamp(n, min, max)); };
/** Never trust what a browser sends. */
export function cleanRoom(r: Room): Room {
  const w = num(r.w, ROOM.minW, ROOM.maxW), h = num(r.h, ROOM.minH, ROOM.maxH);
  const place = (p: Place) => ({ x: num(p.x, 0, w), y: num(p.y, 0, h), w: num(p.w, 10, ROOM.maxW), h: num(p.h, 8, ROOM.maxH), rot: ((num(p.rot, -3600, 3600) % 360) + 360) % 360 });
  return {
    w, h,
    tables: Object.fromEntries(Object.entries(r.tables).map(([id, t]) => [id, { ...place(t), shape: SHAPES.some((s) => s.key === t.shape) ? t.shape : "square" }])),
    decor: r.decor.slice(0, 80).filter((d) => DECOR.some((k) => k.key === d.kind)).map((d) => ({ id: String(d.id).slice(0, 36), kind: d.kind, ...place(d), ...(d.label ? { label: String(d.label).trim().slice(0, 40) } : {}) })),
  };
}
