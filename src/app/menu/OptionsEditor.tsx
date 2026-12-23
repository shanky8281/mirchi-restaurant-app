"use client";
import { useT } from "@/components/Lang";
import type { Tr } from "@/lib/i18n";
import { useMemo, useRef, useState, useTransition } from "react";
import { saveGroup, deleteGroup, saveOption, deleteOption, setProductGroups, type Result } from "./actions";
import { digits, fmt, norm, useToast, Switch, type Price } from "./MenuEditor";

export type EditorOption = { id: string; name: string; nameEn: string; prices: Record<string, Price> };
export type EditorGroup = { id: string; name: string; nameEn: string; min: number; max: number | null; used: number; options: EditorOption[] };
type List = { id: string; label: string };
type Dish = { id: string; name: string; groupIds: string[] };
type Toast = (t: string, e?: boolean) => void;

/** "Obligatorio · elige 1", "Opcional · hasta 3"… */
export function ruleText(tr: Tr, min: number, max: number | null) {
  if (min > 0) {
    if (max === min) return tr("Obligatorio · elige {0}", min);
    return max ? tr("Obligatorio · elige de {0} a {1}", min, max) : tr("Obligatorio · al menos {0}", min);
  }
  return max ? tr("Opcional · hasta {0}", max) : tr("Opcional · sin límite");
}

const field = "w-full rounded-xl border border-stone-300 bg-card px-3.5 py-2.5 text-base text-stone-900 placeholder:text-stone-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30";

export function OptionsEditor({ groups, lists, products }: { groups: EditorGroup[]; lists: List[]; products: Dish[] }) {
  const tr = useT();
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const toast = useToast();
  const q = norm(search.trim());
  const visible = q ? groups.filter((g) => norm(g.name).includes(q) || g.options.some((o) => norm(o.name).includes(q))) : groups;

  if (lists.length === 0) {
    return <p className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-800">{tr("Primero elige en")}{" "}<b>{tr("Listas de precios")}</b>{" "}{tr("qué lista usan las mesas y cuál la web/delivery.")}</p>;
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-stone-200 bg-card p-4 shadow-sm">
        <p className="text-sm text-stone-600">
          {tr("Las")}{" "}<b>{tr("opciones")}</b>{" "}{tr("son lo que el garzón elige al agregar un plato: picor, acompañamiento, relleno, extras… Cada grupo se puede usar en varios platos.")}
        </p>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={tr("Buscar grupo u opción…")} className={`${field} sm:flex-1`} />
          <button onClick={() => { setCreating(true); setOpen(null); }} className="whitespace-nowrap rounded-xl bg-brand px-4 py-2.5 font-semibold text-black shadow-sm hover:bg-brand-dark">{tr("+ Nuevo grupo")}</button>
        </div>
      </div>

      {creating && (
        <div className="rounded-2xl border-2 border-red-300 bg-card p-4 shadow-sm">
          <h3 className="mb-3 font-bold text-stone-900">{tr("Nuevo grupo de opciones")}</h3>
          <GroupSettings initial={{ name: "", min: 1, max: 1 }} isNew toast={toast.show}
            onDone={(id) => { setCreating(false); if (id) { setOpen(id); setSearch(""); } }} />
        </div>
      )}

      <ul className="space-y-2">
        {visible.map((g) => (
          <GroupCard key={g.id} g={g} lists={lists} products={products} open={open === g.id}
            onToggle={() => setOpen(open === g.id ? null : g.id)} toast={toast.show} />
        ))}
      </ul>
      {visible.length === 0 && (
        <p className="rounded-2xl border border-dashed border-stone-300 bg-card p-8 text-center text-stone-600">
          {q ? tr("Ningún grupo coincide con la búsqueda.") : tr("Todavía no hay grupos de opciones.")}
        </p>
      )}
      <p className="px-1 text-xs text-stone-400">{tr("Los cambios se guardan al instante.")}</p>
      {toast.node}
    </div>
  );
}

function GroupCard({ g, lists, products, open, onToggle, toast }: {
  g: EditorGroup; lists: List[]; products: Dish[]; open: boolean; onToggle: () => void; toast: Toast;
}) {
  const tr = useT();
  const empty = g.options.length === 0;
  return (
    <li className={`rounded-2xl border bg-card shadow-sm ${open ? "border-red-300" : "border-stone-200"}`}>
      <button onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-3 p-4 text-left">
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold text-stone-900">{g.name}</span>
          <span className="mt-0.5 block text-sm text-stone-500">
            {ruleText(tr, g.min, g.max)} · {g.options.length} {g.options.length === 1 ? tr("opción") : tr("opciones")} · {g.used ? tr("en {0} {1}", g.used, g.used === 1 ? tr("plato") : tr("platos")) : tr("sin platos")}
          </span>
          {empty && <span className="mt-1 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">{tr("Sin opciones: no aparece al pedir")}</span>}
        </span>
        <span className={`text-xl text-stone-400 transition ${open ? "rotate-180" : ""}`}>⌄</span>
      </button>
      {open && (
        <div className="space-y-5 border-t border-stone-100 p-4">
          <GroupSettings key={`${g.name}:${g.nameEn}:${g.min}:${g.max}`} id={g.id} initial={{ name: g.name, nameEn: g.nameEn, min: g.min, max: g.max }} toast={toast} />
          <OptionsList g={g} lists={lists} toast={toast} />
          <GroupDishes g={g} products={products} toast={toast} />
          <DeleteGroup g={g} toast={toast} />
        </div>
      )}
    </li>
  );
}

/* ---------- name and rule ---------- */
const PRESETS = [
  { label: "Elegir 1 (obligatorio)", min: 1, max: 1 },
  { label: "Opcional, máximo 1", min: 0, max: 1 },
  { label: "Opcional, varios", min: 0, max: null },
];

function GroupSettings({ id, initial, isNew, toast, onDone }: {
  id?: string; initial: { name: string; nameEn?: string; min: number; max: number | null }; isNew?: boolean; toast: Toast; onDone?: (id?: string) => void;
}) {
  const tr = useT();
  const [name, setName] = useState(initial.name);
  const [nameEn, setNameEn] = useState(initial.nameEn ?? "");
  const [min, setMin] = useState(initial.min);
  const [max, setMax] = useState<number | null>(initial.max);
  const [pending, start] = useTransition();
  const dirty = isNew || name !== initial.name || nameEn !== (initial.nameEn ?? "") || min !== initial.min || max !== initial.max;

  const save = () => start(async () => {
    const r = await saveGroup({ id, name, nameEn, min, max });
    if (r.ok) { toast(isNew ? tr("Grupo creado. Ahora agrégale opciones.") : tr("Grupo guardado")); onDone?.(r.id); }
    else toast(r.error, true);
  });

  return (
    <div className="space-y-3">
      <div>
        <label className="mb-1.5 block text-sm font-semibold text-stone-700" htmlFor={`gname-${id ?? "new"}`}>{tr("Nombre del grupo")}</label>
        <input id={`gname-${id ?? "new"}`} autoFocus={isNew} value={name} onChange={(e) => setName(e.target.value)} placeholder={tr("Ej: Nivel de picor")} className={field} />
        <input lang="en" value={nameEn} onChange={(e) => setNameEn(e.target.value)} aria-label={tr("Nombre en inglés")} placeholder={tr("Nombre en inglés (para la web)")} className={`${field} mt-2`} />
      </div>
      <div>
        <span className="mb-1.5 block text-sm font-semibold text-stone-700">{tr("¿Cuántas puede elegir?")}</span>
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <button key={p.label} type="button" onClick={() => { setMin(p.min); setMax(p.max); }}
              className={`rounded-full border px-3 py-1.5 text-sm ${min === p.min && max === p.max ? "border-brand bg-brand font-semibold text-black" : "border-stone-300 bg-card text-stone-700"}`}>
              {tr(p.label)}
            </button>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:max-w-sm">
          <Stepper label={tr("Mínimo")} value={min} onChange={(v) => { setMin(v); if (max != null && v > max) setMax(v); }} />
          <Stepper label={tr("Máximo")} value={max ?? 0} zeroLabel={tr("Sin límite")} onChange={(v) => { setMax(v || null); if (v && v < min) setMin(v); }} />
        </div>
        <p className="mt-2 text-sm font-medium text-stone-600">{ruleText(tr, min, max)}</p>
      </div>
      {dirty && (
        <div className="flex gap-2">
          {isNew && <button type="button" onClick={() => onDone?.()} className="rounded-xl border border-stone-300 px-4 py-2.5 font-semibold text-stone-700">{tr("Cancelar")}</button>}
          <button type="button" disabled={pending || !name.trim()} onClick={save} className="rounded-xl bg-brand px-5 py-2.5 font-semibold text-black disabled:opacity-50">
            {pending ? tr("Guardando…") : isNew ? tr("Crear grupo") : tr("Guardar grupo")}
          </button>
        </div>
      )}
    </div>
  );
}

function Stepper({ label, value, onChange, zeroLabel }: { label: string; value: number; onChange: (v: number) => void; zeroLabel?: string }) {
  const tr = useT();
  return (
    <div className="rounded-xl border border-stone-200 p-2">
      <span className="block text-xs font-semibold text-stone-500">{tr(label)}</span>
      <div className="mt-1 flex items-center justify-between gap-1">
        <button type="button" aria-label={tr("Bajar {0}", tr(label))} onClick={() => onChange(Math.max(0, value - 1))} className="grid h-9 w-9 place-items-center rounded-lg border border-stone-300 text-lg">−</button>
        <span className="min-w-0 text-center font-bold tabular-nums text-stone-900">{value === 0 && zeroLabel ? <span className="text-xs font-semibold">{zeroLabel}</span> : value}</span>
        <button type="button" aria-label={tr("Subir {0}", tr(label))} onClick={() => onChange(value + 1)} className="grid h-9 w-9 place-items-center rounded-lg border border-stone-300 text-lg">+</button>
      </div>
    </div>
  );
}

/* ---------- options ---------- */
function OptionsList({ g, lists, toast }: { g: EditorGroup; lists: List[]; toast: Toast }) {
  const tr = useT();
  return (
    <div>
      <h4 className="mb-2 text-sm font-semibold text-stone-700">{tr("Opciones")}</h4>
      <div className="hidden grid-cols-[minmax(0,1fr)_repeat(var(--n),150px)_40px] gap-2 px-1 pb-1 text-xs font-semibold uppercase tracking-wider text-stone-500 md:grid" style={{ ["--n" as string]: lists.length }}>
        <span>{tr("Nombre")}</span>{lists.map((l) => <span key={l.id}>{tr("Precio extra {0}", tr(l.label))}</span>)}<span />
      </div>
      <ul className="space-y-2">
        {g.options.map((o) => <OptionRow key={`${o.id}:${o.name}:${o.nameEn}:${JSON.stringify(o.prices)}`} groupId={g.id} o={o} lists={lists} toast={toast} />)}
      </ul>
      <NewOption key={g.options.length} groupId={g.id} lists={lists} toast={toast} />
      <p className="mt-2 text-xs text-stone-500">{tr("Precio extra: lo que se suma al plato. Déjalo en 0 si no cobra extra. Apaga el interruptor para ocultar la opción en esa lista.")}</p>
    </div>
  );
}

type Draft = { name: string; nameEn: string; prices: Record<string, { text: string; available: boolean }> };
const toDraft = (o: EditorOption | null, lists: List[]): Draft => ({
  name: o?.name ?? "", nameEn: o?.nameEn ?? "",
  prices: Object.fromEntries(lists.map((l) => [l.id, { text: fmt(o?.prices[l.id]?.price ?? 0), available: o?.prices[l.id]?.available ?? true }])),
});
const fromDraft = (d: Draft) => Object.fromEntries(Object.entries(d.prices).map(([k, v]) => [k, { price: digits(v.text), available: v.available }]));

function OptionFields({ d, setD, lists, onCommit, nameRef }: {
  d: Draft; setD: (f: (d: Draft) => Draft) => void; lists: List[]; onCommit?: (d: Draft) => void; nameRef?: React.Ref<HTMLInputElement>;
}) {
  const tr = useT();
  return (
    <>
      <div className="space-y-1">
      <input ref={nameRef} value={d.name} aria-label={tr("Nombre de la opción")} placeholder={tr("Ej: Picante")}
        onChange={(e) => setD((s) => ({ ...s, name: e.target.value }))}
        onBlur={() => onCommit?.(d)} onKeyDown={(e) => { if (e.key === "Enter" && onCommit) (e.target as HTMLInputElement).blur(); }}
        className={`${field} font-medium`} />
      <input lang="en" value={d.nameEn} aria-label={tr("Nombre en inglés")} placeholder={tr("En inglés")}
        onChange={(e) => setD((s) => ({ ...s, nameEn: e.target.value }))}
        onBlur={() => onCommit?.(d)} onKeyDown={(e) => { if (e.key === "Enter" && onCommit) (e.target as HTMLInputElement).blur(); }}
        className="w-full rounded-lg border border-stone-200 bg-card px-3 py-1.5 text-sm text-stone-600 focus:border-brand focus:outline-none" />
      </div>
      <div className="grid grid-cols-2 gap-2 md:contents">
        {lists.map((l) => (
          <div key={l.id} className="flex items-center gap-1.5">
            <label className="relative min-w-0 flex-1">
              <span className="pointer-events-none absolute left-2 top-0.5 text-[10px] font-semibold uppercase text-stone-400 md:hidden">{tr(l.label)}</span>
              <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-stone-400 max-md:mt-1.5">+$</span>
              <input inputMode="numeric" value={d.prices[l.id].text} placeholder="0" aria-label={tr("Precio extra {0}", tr(l.label))} onFocus={(e) => e.target.select()}
                onChange={(e) => { const text = fmt(digits(e.target.value)); setD((s) => ({ ...s, prices: { ...s.prices, [l.id]: { ...s.prices[l.id], text } } })); }}
                onBlur={() => onCommit?.(d)} onKeyDown={(e) => { if (e.key === "Enter" && onCommit) (e.target as HTMLInputElement).blur(); }}
                className={`w-full rounded-lg border border-stone-300 bg-card py-2.5 pl-8 pr-2 text-right font-semibold tabular-nums focus:border-brand focus:outline-none max-md:pt-4 ${d.prices[l.id].available ? "text-stone-900" : "text-stone-400"}`} />
            </label>
            <Switch checked={d.prices[l.id].available} label={tr("Disponible en {0}", tr(l.label))}
              onChange={(v) => { const next = { ...d, prices: { ...d.prices, [l.id]: { ...d.prices[l.id], available: v } } }; setD(() => next); onCommit?.(next); }} />
          </div>
        ))}
      </div>
    </>
  );
}

function OptionRow({ groupId, o, lists, toast }: { groupId: string; o: EditorOption; lists: List[]; toast: Toast }) {
  const tr = useT();
  const [d, setD] = useState(() => toDraft(o, lists));
  const last = useRef(JSON.stringify(toDraft(o, lists)));
  const [confirm, setConfirm] = useState(false);
  const [pending, start] = useTransition();

  const commit = (next: Draft) => {
    const key = JSON.stringify(next);
    if (key === last.current) return;
    if (!next.name.trim()) { toast(tr("La opción necesita un nombre."), true); return; }
    start(async () => {
      const r = await saveOption({ id: o.id, groupId, name: next.name, nameEn: next.nameEn, prices: fromDraft(next) });
      if (r.ok) { last.current = key; toast(tr("“{0}” guardada", next.name.trim())); } else toast(r.error, true);
    });
  };
  const remove = () => start(async () => {
    const r = await deleteOption(o.id);
    if (r.ok) toast(tr("“{0}” eliminada", o.name)); else toast(r.error, true);
  });

  return (
    <li className={`rounded-xl border border-stone-200 p-2 md:grid md:grid-cols-[minmax(0,1fr)_repeat(var(--n),150px)_40px] md:items-center md:gap-2 md:border-0 md:p-0 max-md:space-y-2 ${pending ? "opacity-60" : ""}`} style={{ ["--n" as string]: lists.length }}>
      <OptionFields d={d} setD={setD} lists={lists} onCommit={commit} />
      {confirm ? (
        <div className="flex gap-1 md:col-span-full md:justify-end">
          <button onClick={remove} className="rounded-lg bg-red-500 px-3 py-1.5 text-sm font-semibold text-white">{tr("Eliminar “{0}”", o.name)}</button>
          <button onClick={() => setConfirm(false)} className="rounded-lg border border-stone-300 px-3 py-1.5 text-sm">{tr("Cancelar")}</button>
        </div>
      ) : (
        <button onClick={() => setConfirm(true)} aria-label={tr("Eliminar {0}", o.name)} title={tr("Eliminar opción")}
          className="grid h-10 w-full place-items-center rounded-lg border border-stone-200 text-sm text-stone-500 hover:border-brand hover:text-red-600 md:w-10">
          <span className="md:hidden">{tr("Eliminar opción")}</span><span className="max-md:hidden">🗑</span>
        </button>
      )}
    </li>
  );
}

function NewOption({ groupId, lists, toast }: { groupId: string; lists: List[]; toast: Toast }) {
  const tr = useT();
  const [d, setD] = useState(() => toDraft(null, lists));
  const [pending, start] = useTransition();
  const nameRef = useRef<HTMLInputElement>(null);
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!d.name.trim()) { nameRef.current?.focus(); return; }
    start(async () => {
      const r = await saveOption({ groupId, name: d.name, nameEn: d.nameEn, prices: fromDraft(d) });
      if (r.ok) toast(tr("Opción “{0}” agregada", d.name.trim())); else toast(r.error, true);
    });
  };
  return (
    <form onSubmit={add} className="mt-3 rounded-xl border border-dashed border-stone-300 bg-stone-50 p-2 md:grid md:grid-cols-[minmax(0,1fr)_repeat(var(--n),150px)_auto] md:items-center md:gap-2 max-md:space-y-2" style={{ ["--n" as string]: lists.length }}>
      <OptionFields d={d} setD={setD} lists={lists} nameRef={nameRef} />
      <button type="submit" disabled={pending} className="w-full whitespace-nowrap rounded-lg bg-stone-900 px-3 py-2.5 text-sm font-semibold text-black disabled:opacity-50 md:w-auto">
        {pending ? "…" : tr("+ Agregar opción")}
      </button>
    </form>
  );
}

/* ---------- dishes that use the group ---------- */
function GroupDishes({ g, products, toast }: { g: EditorGroup; products: Dish[]; toast: Toast }) {
  const tr = useT();
  const [search, setSearch] = useState("");
  const [pending, start] = useTransition();
  const using = useMemo(() => products.filter((p) => p.groupIds.includes(g.id)), [products, g.id]);
  const q = norm(search.trim());
  const matches = q ? products.filter((p) => !p.groupIds.includes(g.id) && norm(p.name).includes(q)).slice(0, 8) : [];

  const change = (p: Dish, add: boolean) => start(async () => {
    const ids = add ? [...p.groupIds, g.id] : p.groupIds.filter((x) => x !== g.id);
    const r: Result = await setProductGroups(p.id, ids);
    if (r.ok) { toast(add ? tr("Agregado a {0}", p.name) : tr("Quitado de {0}", p.name)); if (add) setSearch(""); } else toast(r.error, true);
  });

  return (
    <div>
      <h4 className="mb-2 text-sm font-semibold text-stone-700">{tr("Platos que piden este grupo")}</h4>
      <div className={`flex flex-wrap gap-2 ${pending ? "opacity-60" : ""}`}>
        {using.map((p) => (
          <span key={p.id} className="inline-flex items-center gap-1 rounded-full bg-stone-100 py-1 pl-3 pr-1 text-sm text-stone-800">
            {p.name}
            <button onClick={() => change(p, false)} aria-label={tr("Quitar de {0}", p.name)} className="grid h-6 w-6 place-items-center rounded-full text-stone-500 hover:bg-stone-200 hover:text-red-600">✕</button>
          </span>
        ))}
        {using.length === 0 && <span className="text-sm text-stone-500">{tr("Ningún plato todavía.")}</span>}
      </div>
      <div className="relative mt-2 sm:max-w-md">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={tr("+ Agregar a un plato (escribe el nombre)…")} className={field} />
        {matches.length > 0 && (
          <ul className="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-xl border border-stone-200 bg-card shadow-lg">
            {matches.map((p) => (
              <li key={p.id}><button disabled={pending} onClick={() => change(p, true)} className="block w-full px-3.5 py-2.5 text-left text-sm hover:bg-stone-50">{p.name}</button></li>
            ))}
          </ul>
        )}
        {q && matches.length === 0 && <p className="mt-1 text-xs text-stone-500">{tr("Ningún plato coincide.")}</p>}
      </div>
    </div>
  );
}

function DeleteGroup({ g, toast }: { g: EditorGroup; toast: Toast }) {
  const tr = useT();
  const [confirm, setConfirm] = useState(false);
  const [pending, start] = useTransition();
  const remove = () => start(async () => {
    const r = await deleteGroup(g.id);
    if (r.ok) toast(tr("Grupo “{0}” eliminado", g.name)); else toast(r.error, true);
  });
  return (
    <div className="rounded-xl border border-red-200 bg-red-50 p-3">
      {!confirm ? (
        <button onClick={() => setConfirm(true)} className="text-sm font-semibold text-red-700">{tr("Eliminar este grupo…")}</button>
      ) : (
        <div className="space-y-2">
          <p className="text-sm text-red-800">{tr("¿Eliminar")}{" "}<b>{g.name}</b>{tr("{0}? Las cuentas antiguas no cambian.", g.used ? (" " + tr("y quitarlo de {0} {1}", g.used, g.used === 1 ? tr("plato") : tr("platos"))) : "")}</p>
          <div className="flex gap-2">
            <button disabled={pending} onClick={remove} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-black">{tr("Sí, eliminar")}</button>
            <button onClick={() => setConfirm(false)} className="rounded-lg border border-stone-300 bg-card px-4 py-2 text-sm">{tr("Cancelar")}</button>
          </div>
        </div>
      )}
    </div>
  );
}
