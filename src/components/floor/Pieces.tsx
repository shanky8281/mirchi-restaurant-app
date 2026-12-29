import { chairs, CHAIR, type Decor, type FloorStyle, type Place, type Shape, type TablePlace } from "@/lib/floor-rules";

/*
 * How the plan is drawn, in its three styles. Colours are fixed (not the theme's): it is a picture of the room.
 *   real: seen from above, wood and shadows. simple: flat shapes. 3d: from the side, with height.
 */

/** 3d: how much the depth of the room is squashed, and room on top for what stands up. */
const TILT = 0.66, HEAD = 70;
export const viewBox = (style: FloorStyle, w: number, h: number) => (style === "3d" ? { x: 0, y: -HEAD, w, h: h * TILT + HEAD + 10 } : { x: 0, y: 0, w, h });
/** From a point of the picture to a point of the room, and back. */
export const toRoom = (style: FloorStyle, p: { x: number; y: number }) => (style === "3d" ? { x: p.x, y: p.y / TILT } : p);
export const onScreen = (style: FloorStyle, p: { x: number; y: number }) => (style === "3d" ? { x: p.x, y: p.y * TILT } : p);

export type Mood = "free" | "busy";

export function FloorDefs() {
  return (
    <defs>
      <linearGradient id="fp-seat" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#5a3a2a" /><stop offset="1" stopColor="#38221a" /></linearGradient>
      <radialGradient id="fp-leaf"><stop offset="0" stopColor="#6fae5a" /><stop offset="1" stopColor="#285c2c" /></radialGradient>
      <linearGradient id="fp-shine" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".28" /><stop offset=".5" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".22" /></linearGradient>
      <pattern id="fp-grid" width="50" height="50" patternUnits="userSpaceOnUse"><path d="M50 0H0V50" fill="none" stroke="currentColor" strokeWidth="1" opacity=".18" /></pattern>
    </defs>
  );
}

export function RoomFloor({ style, w, h, grid }: { style: FloorStyle; w: number; h: number; grid: boolean }) {
  if (style === "simple") return (
    <g className="text-stone-900"><rect width={w} height={h} rx="10" className="fill-stone-50" />{grid && <rect width={w} height={h} fill="url(#fp-grid)" />}
      <rect x="1" y="1" width={w - 2} height={h - 2} rx="9" fill="none" className="stroke-stone-300" strokeWidth="2" /></g>
  );
  const floor = (
    <>
      <image href="/floor/floor.jpg" width={w} height={h} preserveAspectRatio="xMidYMid slice" />
      <rect width={w} height={h} fill="#1a100a" opacity=".42" />
      {grid && <g color="#fff"><rect width={w} height={h} fill="url(#fp-grid)" /></g>}
    </>
  );
  if (style === "real") return <g>{floor}<rect x="4" y="4" width={w - 8} height={h - 8} fill="none" stroke="#120b07" strokeWidth="8" opacity=".75" /></g>;
  return (
    <g>
      <rect y={-HEAD} width={w} height={HEAD} fill="#3b2f28" /><rect y={-HEAD} width={w} height="5" fill="#5b4a40" /><rect y="-7" width={w} height="7" fill="#241b16" />
      <g transform={`scale(1 ${TILT})`}>{floor}</g><rect y={h * TILT} width={w} height="10" fill="#1c130e" />
    </g>
  );
}

function Outline({ shape, w, h, ...rest }: { shape: Shape; w: number; h: number } & React.SVGProps<SVGEllipseElement> & React.SVGProps<SVGRectElement>) {
  return shape === "round" ? <ellipse rx={w / 2} ry={h / 2} {...rest} /> : <rect x={-w / 2} y={-h / 2} width={w} height={h} rx="7" {...rest} />;
}

/** The same shape again and again, each a little higher: looks solid. */
function Stack({ from, to, step = 3, top, rot, side, children }: { from: number; to: number; step?: number; top: string; rot: number; side: string; children: (fill: string) => React.ReactNode }) {
  const zs: number[] = [];
  for (let z = from; z < to; z += step) zs.push(z);
  return <>{[...zs, to].map((z, i) => <g key={z} transform={`translate(0 ${-z}) scale(1 ${TILT}) rotate(${rot})`}>{children(i === zs.length ? top : side)}</g>)}</>;
}

function Chair3d({ x, y, rot }: { x: number; y: number; rot: number }) {
  return (
    <g transform={`translate(${x} ${y * TILT})`}>
      <g transform={`scale(1 ${TILT})`}><circle r="17" fill="#000" opacity=".28" /></g>
      <Stack from={3} to={17} rot={rot} side="#38221a" top="#7a5040">{(f) => <rect x="-15" y="-13" width="30" height="28" rx="6" fill={f} />}</Stack>
      <Stack from={18} to={36} rot={rot} side="#4a2e22" top="#93654f">{(f) => <rect x="-15" y="-16" width="30" height="6" rx="3" fill={f} />}</Stack>
    </g>
  );
}

/** A table with its chairs, without its number. */
export function TableArt({ t, seats, style, mood, id }: { t: TablePlace; seats: number; style: FloorStyle; mood: Mood; id: string }) {
  const { w, h, shape, rot } = t, list = chairs(shape, w, h, seats), busy = mood === "busy";
  if (style === "3d") {
    const a = (rot * Math.PI) / 180;
    const around = list.map((c) => ({ x: c.x * Math.cos(a) - c.y * Math.sin(a), y: c.x * Math.sin(a) + c.y * Math.cos(a), rot: c.rot + rot })).sort((p, q) => p.y - q.y);
    return (
      <g>
        {around.filter((c) => c.y <= 0.01).map((c, i) => <Chair3d key={i} {...c} />)}
        <g transform={`scale(1 ${TILT}) rotate(${rot})`}><Outline shape={shape} w={w + 8} h={h + 8} fill="#000" opacity=".35" /></g>
        <Stack from={2} to={24} rot={rot} side="#1f1612" top="#1f1612">{(f) => <Outline shape={shape} w={w * 0.3} h={h * 0.3} fill={f} />}</Stack>
        <Stack from={25} to={33} step={2} rot={rot} side={busy ? "#a87f00" : "#6b4423"} top={busy ? "#ffc400" : "#c08a55"}>{(f) => <Outline shape={shape} w={w} h={h} fill={f} />}</Stack>
        {!busy && <g transform={`translate(0 -33) scale(1 ${TILT}) rotate(${rot})`}><Wood id={id} shape={shape} w={w} h={h} /></g>}
        {around.filter((c) => c.y > 0.01).map((c, i) => <Chair3d key={i} {...c} />)}
      </g>
    );
  }
  if (style === "simple") return (
    <g transform={`rotate(${rot})`}>
      {list.map((c, i) => <rect key={i} x={-CHAIR / 2 + 3} y={-9} width={CHAIR - 6} height="18" rx="6" transform={`translate(${c.x} ${c.y}) rotate(${c.rot})`} className={busy ? "fill-brand" : "fill-stone-300"} opacity={busy ? 0.55 : 1} />)}
      <Outline shape={shape} w={w} h={h} className={busy ? "fill-brand stroke-brand" : "fill-card stroke-stone-400"} strokeWidth="2.5" />
    </g>
  );
  return (
    <g transform={`rotate(${rot})`}>
      {list.map((c, i) => (
        <g key={i} transform={`translate(${c.x} ${c.y}) rotate(${c.rot})`}>
          <rect x="-16" y="-14" width="34" height="34" rx="8" fill="#000" opacity=".3" />
          <rect x="-16" y="-14" width="32" height="30" rx="7" fill="url(#fp-seat)" stroke="#1d110c" />
          <path d="M-15 -9Q0 -19 15 -9" fill="none" stroke="#8b5d44" strokeWidth="6" strokeLinecap="round" />
        </g>
      ))}
      <g transform="translate(5 7)"><Outline shape={shape} w={w} h={h} fill="#000" opacity=".38" /></g>
      <Wood id={id} shape={shape} w={w} h={h} />
      <Outline shape={shape} w={w} h={h} fill="url(#fp-shine)" stroke={busy ? "#ffc400" : "#4a2a14"} strokeWidth={busy ? 6 : 3} />
    </g>
  );
}

function Wood({ id, shape, w, h }: { id: string; shape: Shape; w: number; h: number }) {
  const clip = `fp-${id}`;
  return (
    <><clipPath id={clip}><Outline shape={shape} w={w} h={h} /></clipPath>
      <image href="/floor/wood.jpg" x={-w / 2} y={-h / 2} width={w} height={h} preserveAspectRatio="xMidYMid slice" clipPath={`url(#${clip})`} /></>
  );
}

/** How high the number floats over the floor. */
export const lift = (style: FloorStyle) => (style === "3d" ? 33 : 0);

const LEAVES = [0, 45, 90, 135, 180, 225, 270, 315];
export function DecorArt({ d, style }: { d: Decor; style: FloorStyle }) {
  const { w, h, rot, kind } = d;
  const box = (fill: string, extra: object = {}) => <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={kind === "bar" ? 6 : 2} fill={fill} {...extra} />;
  const label = d.label && kind !== "text" && kind !== "wall" && <text y={style === "3d" ? -22 : 1} textAnchor="middle" dominantBaseline="middle" fontSize="16" fontWeight="700" fill={style === "simple" ? "currentColor" : "#fff"} className="text-stone-900" transform={rot % 180 && style !== "3d" ? `rotate(${rot % 180 > 90 ? rot + 180 : rot})` : undefined}>{d.label}</text>;
  if (kind === "text") return <text textAnchor="middle" dominantBaseline="middle" fontSize={Math.max(14, h * 0.75)} fontWeight="700" transform={style === "3d" ? undefined : `rotate(${rot})`} fill={style === "simple" ? "currentColor" : "#f4e9da"} className="text-stone-600">{d.label || "Texto"}</text>;
  if (style === "3d") {
    if (kind === "door") return <g transform={`scale(1 ${TILT}) rotate(${rot})`}>{box("#d9b27c")}</g>;
    if (kind === "plant") return (
      <g><g transform={`scale(1 ${TILT})`}><circle r={w / 2.4} fill="#000" opacity=".3" /></g>
        <Stack from={1} to={20} rot={0} side="#7d4128" top="#3a2417">{(f) => <circle r={w / 3.4} fill={f} />}</Stack>
        <g transform={`translate(0 ${-20 - w * 0.4})`}>{LEAVES.map((a) => <ellipse key={a} rx={w * 0.13} ry={w * 0.34} cy={-w * 0.2} transform={`rotate(${a}) `} fill="url(#fp-leaf)" />)}</g></g>
    );
    return <>{kind === "wall"
      ? <Stack from={0} to={46} step={4} rot={rot} side="#8f8378" top="#d8cec2">{(f) => box(f)}</Stack>
      : <Stack from={0} to={40} step={4} rot={rot} side="#46281a" top="#b07a48">{(f) => box(f)}</Stack>}{label && <g transform="translate(0 -20)">{label}</g>}</>;
  }
  if (kind === "plant") return style === "simple"
    ? <g><circle r={w / 2} className="fill-emerald-300" /><circle r={w / 5} className="fill-emerald-700" /></g>
    : <g><circle cx="4" cy="6" r={w / 2.1} fill="#000" opacity=".3" /><circle r={w / 3.2} fill="#7d4128" />{LEAVES.map((a) => <ellipse key={a} rx={w * 0.12} ry={w * 0.28} cy={-w * 0.24} transform={`rotate(${a})`} fill="url(#fp-leaf)" stroke="#1f4a23" strokeWidth=".8" />)}</g>;
  const simple = { wall: "fill-stone-500", bar: "fill-stone-200 stroke-stone-400", door: "fill-brand" }[kind];
  return (
    <g>
      <g transform={`rotate(${rot})`}>
        {style === "simple" ? box("", { fill: undefined, className: simple })
          : kind === "wall" ? <>{<g transform="translate(4 6)">{box("#000", { opacity: 0.35 })}</g>}{box("#cfc4b6", { stroke: "#6d6257" })}</>
          : kind === "door" ? <>{box("#d9b27c", { stroke: "#5a3a1c" })}<path d={`M${-w / 2} 0A${w} ${w} 0 0 1 ${w / 2} ${-w}V0`} fill="#fff" opacity=".1" stroke="#fff" strokeDasharray="5 5" /></>
          : <><g transform="translate(5 8)">{box("#000", { opacity: 0.35 })}</g>{box("#54301b", { stroke: "#24130a", strokeWidth: 3 })}<rect x={-w / 2 + 7} y={-h / 2 + 7} width={Math.max(4, w - 14)} height={Math.max(4, h - 14)} rx="4" fill="#7a4a2a" /></>}
      </g>
      {label}
    </g>
  );
}

/** Moves a piece to its place in the picture. */
export const At = ({ p, look, children, ...rest }: { p: Pick<Place, "x" | "y">; look: FloorStyle; children: React.ReactNode } & React.SVGProps<SVGGElement>) => {
  const s = onScreen(look, p);
  return <g transform={`translate(${s.x} ${s.y})`} {...rest}>{children}</g>;
};
/** What is nearer goes in front. Walls, doors and bars seen from above go under the tables. */
export const inOrder = <T extends { p: Place; flat?: boolean }>(style: FloorStyle, list: T[]) =>
  [...list].sort((a, b) => (style === "3d" ? a.p.y - b.p.y : Number(!!b.flat) - Number(!!a.flat)));

export function NumberTag({ name, mood, size = 22 }: { name: string; mood: Mood; size?: number }) {
  const w = Math.max(size * 1.9, name.length * size * 0.62 + size);
  return (
    <g>
      <rect x={-w / 2} y={-size * 0.8} width={w} height={size * 1.6} rx={size * 0.8} fill={mood === "busy" ? "#ffc400" : "#111"} stroke={mood === "busy" ? "#111" : "#fff"} strokeWidth="1.5" />
      <text textAnchor="middle" dominantBaseline="central" fontSize={size} fontWeight="700" fill={mood === "busy" ? "#000" : "#fff"}>{name}</text>
    </g>
  );
}
