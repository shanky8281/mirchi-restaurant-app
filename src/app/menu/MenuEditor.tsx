"use client";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { ruleText } from "./OptionsEditor";
import { DIETS } from "@/lib/diet";
import { DietIcon } from "@/components/DietIcons";
import { PhotoField } from "../delivery/web/SiteEditor";
import { saveProduct, setProductPrice, deleteProduct, saveCategory, deleteCategory, moveCategory, setCategoryOnWeb, type Result } from "./actions";

export type Price = { price: number; available: boolean } | null;
export type EditorProduct = {
  id: string; name: string; description: string; kitchenNote: string; imageUrl: string; categoryId: string;
  prices: Record<string, Price>; // by menu id (Mesa / Delivery lists only)
  groupIds: string[]; // choice groups the dish asks for, in order
  diet: string[]; // vegano / vegetariano / sin_gluten (icons on the web menu)
};
export type GroupSummary = { id: string; name: string; min: number; max: number | null; count: number };
export type EditorCategory = { id: string; name: string; count: number; /** shown on the website and delivery */ web?: boolean };
type List = { id: string; label: string };

const NO_CAT = "__none__";
export const digits = (s: string) => Number(s.replace(/\D/g, "") || 0);
export const fmt = (n: number) => (n ? n.toLocaleString("es-CL") : "");
export const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/* ---------- toast ---------- */
type Toast = { text: string; error?: boolean; id: number };
export function useToast() {
  const [toast, setToast] = useState<Toast | null>(null);
  const show = (text: string, error = false) => {
    const id = Date.now();
    setToast({ text, error, id });
    setTimeout(() => setToast((t) => (t?.id === id ? null : t)), error ? 5000 : 2200);
  };
  const node = toast && (
    <div role="status" className={`fixed inset-x-4 bottom-24 z-50 mx-auto w-fit max-w-md rounded-xl px-4 py-3 text-sm font-medium text-white shadow-lg sm:bottom-6 ${toast.error ? "bg-red-600" : "bg-stone-900"}`}>
      {toast.text}
    </div>
  );
  return { show, node };
}

/* ---------- main ---------- */
export function MenuEditor({ products, categories, lists, groups }: { products: EditorProduct[]; categories: EditorCategory[]; lists: List[]; groups: GroupSummary[] }) {
  const hasOrphans = products.some((p) => !p.categoryId || !categories.find((c) => c.id === p.categoryId));
  const cats = useMemo(
    () => (hasOrphans ? [...categories, { id: NO_CAT, name: "Sin categoría", count: products.filter((p) => !categories.find((c) => c.id === p.categoryId)).length }] : categories),
    [categories, products, hasOrphans],
  );
  const [selected, setActive] = useState<string>(cats.find((c) => c.count > 0)?.id ?? cats[0]?.id ?? NO_CAT);
  // If the selected category disappears (deleted), fall back to the first one.
  const active = cats.find((c) => c.id === selected) ? selected : cats[0]?.id ?? NO_CAT;
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<EditorProduct | "new" | null>(null);
  const [catDialog, setCatDialog] = useState<{ id: string | null; name: string } | null>(null);
  const [pending, start] = useTransition();
  const toast = useToast();

  const act = (fn: () => Promise<Result>, ok: string, after?: (r: Result) => void) =>
    start(async () => {
      const r = await fn();
      if (r.ok) { toast.show(ok); after?.(r); } else toast.show(r.error, true);
    });

  const inCat = (p: EditorProduct, id: string) => (id === NO_CAT ? !categories.find((c) => c.id === p.categoryId) : p.categoryId === id);
  const q = norm(search.trim());
  const visible = q ? products.filter((p) => norm(p.name).includes(q) || norm(p.description).includes(q)) : products.filter((p) => inCat(p, active));
  const current = cats.find((c) => c.id === active);
  const catIndex = categories.findIndex((c) => c.id === active);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);

  if (lists.length === 0) {
    return <p className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-800">Primero elige en <b>Listas de precios</b> qué lista usan las mesas y cuál la web/delivery.</p>;
  }

  return (
    <div className="grid min-w-0 gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
      {/* Sidebar (desktop) */}
      <aside className="hidden lg:block">
        <div className="sticky top-4 rounded-2xl border border-stone-200 bg-white p-2 shadow-sm">
          <p className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wider text-stone-500">Categorías</p>
          <nav className="max-h-[calc(100vh-12rem)] space-y-0.5 overflow-y-auto">
            {cats.map((c) => (
              <button key={c.id} onClick={() => { setActive(c.id); setSearch(""); }}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm ${active === c.id && !q ? "bg-red-600 font-semibold text-white" : "text-stone-700 hover:bg-stone-100"}`}>
                <span className="truncate">{c.name}{c.web === false && <span className={`ml-1.5 rounded px-1 text-[10px] font-semibold uppercase ${active === c.id && !q ? "bg-white/20" : "bg-stone-200 text-stone-600"}`}>oculta web</span>}</span>
                <span className={`shrink-0 text-xs ${active === c.id && !q ? "text-red-100" : "text-stone-400"}`}>{c.count}</span>
              </button>
            ))}
          </nav>
          <button onClick={() => setCatDialog({ id: null, name: "" })}
            className="mt-2 w-full rounded-lg border border-dashed border-stone-300 px-3 py-2 text-sm font-semibold text-stone-600 hover:border-red-400 hover:text-red-600">
            + Nueva categoría
          </button>
        </div>
      </aside>

      <div className="min-w-0 space-y-4">
        {/* Search */}
        <div className="relative">
          <svg aria-hidden viewBox="0 0 24 24" className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-stone-400" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar un plato en todo el menú…"
            className="w-full rounded-xl border border-stone-300 bg-white py-3 pl-10 pr-10 text-base text-stone-900 placeholder:text-stone-400 focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-100" />
          {search && <button onClick={() => setSearch("")} aria-label="Borrar búsqueda" className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg px-2 py-1 text-stone-500">✕</button>}
        </div>

        {/* Category pills (mobile/tablet) */}
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 lg:hidden">
          {cats.map((c) => (
            <button key={c.id} onClick={() => { setActive(c.id); setSearch(""); }}
              className={`shrink-0 whitespace-nowrap rounded-full border px-3.5 py-2 text-sm ${active === c.id && !q ? "border-red-600 bg-red-600 font-semibold text-white" : "border-stone-300 bg-white text-stone-700"}`}>
              {c.name} <span className="opacity-60">{c.count}</span>{c.web === false && <span className="ml-1 text-[10px] font-semibold uppercase opacity-70">· oculta web</span>}
            </button>
          ))}
          <button onClick={() => setCatDialog({ id: null, name: "" })} className="shrink-0 rounded-full border border-dashed border-stone-400 bg-white px-3.5 py-2 text-sm font-semibold text-stone-600">+ Categoría</button>
        </div>

        {/* Header of the current category */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-bold text-stone-900">{q ? `Resultados para “${search.trim()}”` : current?.name}</h2>
            <p className="text-sm text-stone-500">{visible.length} {visible.length === 1 ? "plato" : "platos"}</p>
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            {!q && current && active !== NO_CAT && (
              <>
                <IconButton label="Subir categoría" disabled={pending || catIndex <= 0} onClick={() => act(() => moveCategory(active, -1), "Orden guardado")}>↑</IconButton>
                <IconButton label="Bajar categoría" disabled={pending || catIndex >= categories.length - 1} onClick={() => act(() => moveCategory(active, 1), "Orden guardado")}>↓</IconButton>
                <button onClick={() => setCatDialog({ id: active, name: current.name })} className="rounded-lg border border-stone-300 px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50">Renombrar</button>
                <button disabled={pending} onClick={() => act(() => setCategoryOnWeb(active, current.web === false), current.web === false ? "Visible en la web" : "Oculta en la web")}
                  title="Mostrar u ocultar esta categoría en la carta y los pedidos online (casaji.cl / mirchi.cl) y delivery. En las mesas sigue igual."
                  className={`rounded-lg border px-3 py-2 text-sm font-medium ${current.web === false ? "border-amber-300 bg-amber-50 text-amber-800" : "border-stone-300 text-stone-700 hover:bg-stone-50"}`}>
                  {current.web === false ? "🚫 Oculta en la web · Mostrar" : "🌐 Visible en la web · Ocultar"}
                </button>
                {confirmDel === active ? (
                  <>
                    <button disabled={pending} onClick={() => { setConfirmDel(null); act(() => deleteCategory(active, true), "Categoría eliminada"); }}
                      className="rounded-lg bg-red-600 px-3 py-2 text-sm font-semibold text-white">Sí, eliminar{current.count ? ` con sus ${current.count} platos` : ""}</button>
                    <button onClick={() => setConfirmDel(null)} className="rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-700">Cancelar</button>
                  </>
                ) : (
                  <button onClick={() => setConfirmDel(active)} className="rounded-lg border border-stone-300 px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50">Eliminar</button>
                )}
              </>
            )}
            <button onClick={() => setEditing("new")} className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-red-700 whitespace-nowrap max-sm:flex-1">+ Agregar plato</button>
          </div>
        </div>

        {/* Column titles (desktop) */}
        {visible.length > 0 && (
          <div className="hidden grid-cols-[minmax(0,1fr)_repeat(var(--n),200px)_44px] gap-3 px-4 text-xs font-semibold uppercase tracking-wider text-stone-500 md:grid" style={{ ["--n" as string]: lists.length }}>
            <span>Plato</span>
            {lists.map((l) => <span key={l.id}>Precio {l.label}</span>)}
            <span />
          </div>
        )}

        <ul className="space-y-2">
          {visible.map((p) => (
            <ProductRow key={p.id} p={p} lists={lists} showCategory={!!q ? cats.find((c) => inCat(p, c.id))?.name : undefined}
              onEdit={() => setEditing(p)} toast={toast.show} />
          ))}
        </ul>

        {visible.length === 0 && (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-8 text-center">
            <p className="text-stone-600">{q ? "Ningún plato coincide con la búsqueda." : "Esta categoría no tiene platos."}</p>
            {!q && current && active !== NO_CAT && (
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <button onClick={() => setEditing("new")} className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white">+ Agregar plato</button>
                <button disabled={pending} onClick={() => act(() => deleteCategory(active), "Categoría eliminada")} className="rounded-lg border border-stone-300 px-4 py-2 text-sm font-medium text-red-600">Eliminar categoría</button>
              </div>
            )}
          </div>
        )}
        <p className="px-1 text-xs text-stone-400">Los cambios se guardan al instante.</p>
      </div>

      {editing && (
        <ProductSheet
          product={editing === "new" ? null : editing}
          defaultCategory={active === NO_CAT ? categories[0]?.id ?? "" : active}
          categories={categories} lists={lists} groups={groups}
          onClose={() => setEditing(null)}
          onSaved={(msg, catId) => { toast.show(msg); setEditing(null); if (catId && !q) setActive(catId); }}
          onError={(m) => toast.show(m, true)}
        />
      )}
      {catDialog && (
        <CategoryDialog initial={catDialog} canDelete={!!catDialog.id && (current?.count ?? 0) === 0}
          onClose={() => setCatDialog(null)}
          onSave={(name) => act(() => saveCategory(catDialog.id, name), catDialog.id ? "Categoría renombrada" : "Categoría creada", (r) => { setCatDialog(null); if (r.ok && r.id) setActive(r.id); })}
          onDelete={() => act(() => deleteCategory(catDialog.id!), "Categoría eliminada", () => setCatDialog(null))}
          pending={pending} />
      )}
      {toast.node}
    </div>
  );
}

function IconButton({ label, children, ...rest }: { label: string; children: React.ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button aria-label={label} title={label} {...rest} className="grid h-9 w-9 place-items-center rounded-lg border border-stone-300 text-stone-700 hover:bg-stone-50 disabled:opacity-30">{children}</button>;
}

/* ---------- list row ---------- */
function ProductRow({ p, lists, showCategory, onEdit, toast }: {
  p: EditorProduct; lists: List[]; showCategory?: string; onEdit: () => void; toast: (t: string, e?: boolean) => void;
}) {
  return (
    <li className="rounded-2xl border border-stone-200 bg-white p-3 shadow-sm md:grid md:grid-cols-[minmax(0,1fr)_repeat(var(--n),200px)_44px] md:items-center md:gap-3 md:px-4" style={{ ["--n" as string]: lists.length }}>
      <button onClick={onEdit} className="flex w-full min-w-0 items-center gap-3 text-left">
        <Thumb src={p.imageUrl} name={p.name} />
        <span className="min-w-0">
          <span className="block truncate font-semibold text-stone-900">{p.name}</span>
          {showCategory && <span className="block truncate text-xs font-medium text-red-600">{showCategory}</span>}
          {p.description && <span className="block truncate text-sm text-stone-500">{p.description}</span>}
        </span>
      </button>
      <div className="mt-3 grid grid-cols-2 gap-2 md:contents">
        {lists.map((l) => <PriceCell key={`${l.id}:${p.prices[l.id]?.price}:${p.prices[l.id]?.available}`} productId={p.id} list={l} value={p.prices[l.id]} toast={toast} />)}
      </div>
      <button onClick={onEdit} aria-label={`Editar ${p.name}`} className="mt-2 w-full rounded-lg border border-stone-200 py-2 text-sm font-medium text-stone-700 md:mt-0 md:grid md:h-10 md:w-10 md:place-items-center md:p-0">
        <span className="md:hidden">Editar plato</span><span className="hidden md:inline">✎</span>
      </button>
    </li>
  );
}

function PriceCell({ productId, list, value, toast }: { productId: string; list: List; value: Price; toast: (t: string, e?: boolean) => void }) {
  const [text, setText] = useState(fmt(value?.price ?? 0));
  const [available, setAvailable] = useState(value?.available ?? false);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const last = useRef({ price: value?.price ?? 0, available: value?.available ?? false });

  const commit = async (price: number, av: boolean) => {
    if (price === last.current.price && av === last.current.available) return;
    setState("saving");
    const before = last.current;
    const r = await setProductPrice(productId, list.id, price, av);
    if (r.ok) {
      last.current = { price, available: av };
      if (price !== before.price) toast(`Precio ${list.label} guardado: ${"$"}${fmt(price) || "0"}`);
      else toast(av ? `Disponible en ${list.label}` : `Oculto en ${list.label}`);
      setState("saved");
      setTimeout(() => setState("idle"), 1500);
    } else {
      setState("idle");
      toast(r.error, true);
    }
  };

  return (
    <div className={`rounded-xl border p-2 md:border-0 md:p-0 ${available ? "border-stone-200" : "border-stone-200 bg-stone-50 md:bg-transparent"}`}>
      <span className="mb-1 flex items-center justify-between text-xs font-semibold text-stone-500 md:hidden">{list.label}<Status state={state} /></span>
      <div className="flex items-center gap-1.5 md:gap-2">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">Precio {list.label}</span>
          <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-stone-400">$</span>
          <input inputMode="numeric" value={text} placeholder="0"
            onChange={(e) => setText(fmt(digits(e.target.value)))}
            onFocus={(e) => e.target.select()}
            onBlur={() => commit(digits(text), available || (!value && digits(text) > 0))}
            onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
            className={`w-full rounded-lg border border-stone-300 bg-white py-2 pl-6 pr-2.5 text-right text-base font-semibold tabular-nums focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-100 ${available ? "text-stone-900" : "text-stone-400"}`} />
        </label>
        <Switch checked={available} label={`Disponible en ${list.label}`}
          onChange={(v) => { setAvailable(v); commit(digits(text), v); }} />
        <span className="hidden w-3 md:inline"><Status state={state} /></span>
      </div>
    </div>
  );
}

function Status({ state }: { state: "idle" | "saving" | "saved" }) {
  return state === "saving" ? <span className="text-xs text-stone-400">…</span> : state === "saved" ? <span className="text-xs font-bold text-emerald-600">✓</span> : null;
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} title={checked ? `${label}: sí` : `${label}: no (oculto)`}
      onClick={() => onChange(!checked)}
      className={`relative h-7 w-12 shrink-0 rounded-full max-md:scale-90 transition ${checked ? "bg-emerald-500" : "bg-stone-300"}`}>
      <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${checked ? "left-[22px]" : "left-0.5"}`} />
    </button>
  );
}

const TILE_COLORS = ["bg-red-100 text-red-700", "bg-amber-100 text-amber-700", "bg-rose-100 text-rose-700", "bg-emerald-100 text-emerald-700", "bg-sky-100 text-sky-700", "bg-violet-100 text-violet-700"];
function Thumb({ src, name, big }: { src: string; name: string; big?: boolean }) {
  const [failedSrc, setFailed] = useState("");
  const failed = failedSrc === src;
  const size = big ? "h-20 w-20 text-3xl sm:h-28 sm:w-28 sm:text-4xl" : "h-12 w-12 text-lg";
  if (src && !failed) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" loading="lazy" onError={() => setFailed(src)} className={`${size} shrink-0 rounded-xl object-cover`} />;
  }
  const color = TILE_COLORS[[...name].reduce((s, c) => s + c.charCodeAt(0), 0) % TILE_COLORS.length];
  return <span className={`${size} grid shrink-0 place-items-center rounded-xl font-extrabold ${color}`}>{(name.replace(/^[^A-Za-zÁÉÍÓÚÑáéíóúñ]+/, "").slice(0, 1) || "?").toUpperCase()}</span>;
}

/* ---------- product sheet (add / edit) ---------- */
function ProductSheet({ product, defaultCategory, categories, lists, groups, onClose, onSaved, onError }: {
  product: EditorProduct | null; defaultCategory: string; categories: EditorCategory[]; lists: List[]; groups: GroupSummary[];
  onClose: () => void; onSaved: (msg: string, categoryId?: string) => void; onError: (m: string) => void;
}) {
  const [name, setName] = useState(product?.name ?? "");
  const [description, setDescription] = useState(product?.description ?? "");
  const [kitchenNote, setKitchenNote] = useState(product?.kitchenNote ?? "");
  const [imageUrl, setImageUrl] = useState(product?.imageUrl ?? "");
  const [diet, setDiet] = useState<string[]>(product?.diet ?? []);
  const [categoryId, setCategoryId] = useState(product?.categoryId && categories.find((c) => c.id === product.categoryId) ? product.categoryId : defaultCategory);
  const [prices, setPrices] = useState<Record<string, { text: string; available: boolean }>>(
    Object.fromEntries(lists.map((l) => [l.id, { text: fmt(product?.prices[l.id]?.price ?? 0), available: product ? (product.prices[l.id]?.available ?? false) : true }])),
  );
  const [groupIds, setGroupIds] = useState<string[]>(product?.groupIds ?? []);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pending, start] = useTransition();
  const nameRef = useRef<HTMLInputElement>(null);

  const isNew = !product;
  useEffect(() => { if (isNew) nameRef.current?.focus(); }, [isNew]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
  }, [onClose]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { onError("Escribe el nombre del plato."); nameRef.current?.focus(); return; }
    start(async () => {
      const r = await saveProduct({
        id: product?.id, name, description, kitchenNote, imageUrl, categoryId, diet,
        prices: Object.fromEntries(lists.map((l) => [l.id, { price: digits(prices[l.id].text), available: prices[l.id].available }])),
        groupIds,
      });
      if (r.ok) onSaved(product ? "Plato guardado" : "Plato agregado", categoryId);
      else onError(r.error);
    });
  };
  const remove = () => start(async () => {
    const r = await deleteProduct(product!.id);
    if (r.ok) onSaved("Plato eliminado"); else onError(r.error);
  });

  const field = "w-full rounded-xl border border-stone-300 bg-white px-3.5 py-3 text-base text-stone-900 placeholder:text-stone-400 focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-100";
  const labelCls = "mb-1.5 block text-sm font-semibold text-stone-700";

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 sm:items-center sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form onSubmit={submit} role="dialog" aria-modal="true" aria-label={product ? "Editar plato" : "Nuevo plato"}
        className="flex max-h-[100dvh] w-full flex-col bg-white shadow-2xl sm:max-h-[90vh] sm:max-w-2xl sm:rounded-2xl max-sm:h-[100dvh]">
        <header className="flex items-center justify-between gap-3 border-b border-stone-200 px-5 py-4">
          <h2 className="text-lg font-bold text-stone-900">{product ? "Editar plato" : "Nuevo plato"}</h2>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="grid h-10 w-10 place-items-center rounded-full text-xl text-stone-500 hover:bg-stone-100">✕</button>
        </header>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          <div className="flex items-start gap-4">
            <Thumb src={imageUrl} name={name || "?"} big />
            <div className="min-w-0 flex-1 space-y-4">
              <div>
                <label htmlFor="pname" className={labelCls}>Nombre del plato</label>
                <input id="pname" ref={nameRef} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej: Butter Chicken" className={field} />
              </div>
              <div>
                <label htmlFor="pcat" className={labelCls}>Categoría</label>
                <select id="pcat" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={field}>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
            </div>
          </div>

          <fieldset className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
            <legend className="px-1 text-sm font-semibold text-stone-700">Precios</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {lists.map((l) => (
                <div key={l.id} className="rounded-xl border border-stone-200 bg-white p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-semibold text-stone-900">{l.label}</span>
                    <span className="flex items-center gap-2 text-xs text-stone-500">
                      {prices[l.id].available ? "Disponible" : "Oculto"}
                      <Switch checked={prices[l.id].available} label={`Disponible en ${l.label}`}
                        onChange={(v) => setPrices((s) => ({ ...s, [l.id]: { ...s[l.id], available: v } }))} />
                    </span>
                  </div>
                  <label className="relative block">
                    <span className="sr-only">Precio {l.label}</span>
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400">$</span>
                    <input inputMode="numeric" value={prices[l.id].text} placeholder="0" onFocus={(e) => e.target.select()}
                      onChange={(e) => setPrices((s) => ({ ...s, [l.id]: { ...s[l.id], text: fmt(digits(e.target.value)) } }))}
                      className={`${field} pl-8 text-right text-lg font-bold tabular-nums`} />
                  </label>
                </div>
              ))}
            </div>
            {lists.length === 2 && (
              <button type="button" onClick={() => setPrices((s) => ({ ...s, [lists[1].id]: { ...s[lists[1].id], text: s[lists[0].id].text } }))}
                className="mt-3 text-sm font-medium text-red-600 hover:underline">Copiar precio {lists[0].label} a {lists[1].label}</button>
            )}
          </fieldset>

          <fieldset className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
            <legend className="px-1 text-sm font-semibold text-stone-700">Opciones del plato</legend>
            <p className="mb-3 text-xs text-stone-500">Lo que se pregunta al agregar este plato (picor, acompañamiento…). Los grupos se editan en la pestaña Opciones.</p>
            <ul className="space-y-2">
              {groupIds.map((id, i) => {
                const g = groups.find((x) => x.id === id);
                if (!g) return null;
                return (
                  <li key={id} className="flex items-center gap-2 rounded-xl border border-stone-200 bg-white p-2 pl-3">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-stone-900">{g.name}</span>
                      <span className="block text-xs text-stone-500">{ruleText(g.min, g.max)} · {g.count} {g.count === 1 ? "opción" : "opciones"}</span>
                    </span>
                    <IconButton type="button" label={`Subir ${g.name}`} disabled={i === 0}
                      onClick={() => setGroupIds((s) => { const n = [...s]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n; })}>↑</IconButton>
                    <IconButton type="button" label={`Quitar ${g.name}`} onClick={() => setGroupIds((s) => s.filter((x) => x !== id))}>✕</IconButton>
                  </li>
                );
              })}
            </ul>
            {groupIds.length === 0 && <p className="text-sm text-stone-500">Este plato no pide opciones.</p>}
            <select aria-label="Agregar grupo de opciones" value="" onChange={(e) => { const v = e.target.value; if (v) setGroupIds((s) => [...s, v]); }}
              className={`${field} mt-3`}>
              <option value="">+ Agregar grupo de opciones…</option>
              {groups.filter((g) => !groupIds.includes(g.id)).map((g) => <option key={g.id} value={g.id}>{g.name} ({g.count})</option>)}
            </select>
          </fieldset>

          <div>
            <label htmlFor="pdesc" className={labelCls}>Descripción <span className="font-normal text-stone-400">(la ven los clientes)</span></label>
            <textarea id="pdesc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Ingredientes, tamaño, picor…" className={field} />
          </div>
          <div>
            <PhotoField value={imageUrl} onChange={setImageUrl} aspect="aspect-[4/3]" labelText="Foto del plato" />
            <label htmlFor="pimg" className="mt-2 block text-xs text-stone-500">O pega un enlace (la foto se copia a tu servidor al guardar)</label>
            <input id="pimg" type="url" value={imageUrl.startsWith("/img/") ? "" : imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="https://…" className={field} />
          </div>
          <div>
            <label htmlFor="pnote" className={labelCls}>Nota para cocina <span className="font-normal text-stone-400">(sale en la comanda)</span></label>
            <input id="pnote" value={kitchenNote} onChange={(e) => setKitchenNote(e.target.value)} placeholder="Opcional" className={field} />
          </div>
          <fieldset>
            <legend className={labelCls}>Apto para <span className="font-normal text-stone-400">(sale como ícono en la web)</span></legend>
            <div className="flex flex-wrap gap-2">
              {DIETS.map((d) => {
                const on = diet.includes(d.key);
                return (
                  <button key={d.key} type="button" aria-pressed={on}
                    onClick={() => setDiet(on ? diet.filter((x) => x !== d.key) : [...diet, d.key])}
                    className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-semibold ${on ? "border-green-600 bg-green-50 text-green-800" : "border-stone-300 text-stone-600"}`}>
                    <DietIcon diet={d.key} className="h-5 w-5" />{d.label}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {product && (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-4">
              {!confirmDelete ? (
                <button type="button" onClick={() => setConfirmDelete(true)} className="text-sm font-semibold text-red-700">Eliminar este plato del menú…</button>
              ) : (
                <div className="space-y-3">
                  <p className="text-sm text-red-800">¿Eliminar <b>{product.name}</b>? Deja de aparecer en mesas y en la web. Las cuentas antiguas no cambian.</p>
                  <div className="flex gap-2">
                    <button type="button" disabled={pending} onClick={remove} className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white">Sí, eliminar</button>
                    <button type="button" onClick={() => setConfirmDelete(false)} className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700">Cancelar</button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <footer className="flex gap-3 border-t border-stone-200 px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <button type="button" onClick={onClose} className="flex-1 rounded-xl border border-stone-300 py-3 font-semibold text-stone-700 sm:flex-none sm:px-6">Cancelar</button>
          <button type="submit" disabled={pending} className="flex-[2] rounded-xl bg-red-600 py-3 font-semibold text-white shadow-sm hover:bg-red-700 disabled:opacity-60 sm:flex-1">
            {pending ? "Guardando…" : product ? "Guardar cambios" : "Agregar plato"}
          </button>
        </footer>
      </form>
    </div>
  );
}

/* ---------- category dialog ---------- */
function CategoryDialog({ initial, canDelete, onClose, onSave, onDelete, pending }: {
  initial: { id: string | null; name: string }; canDelete: boolean; pending: boolean;
  onClose: () => void; onSave: (name: string) => void; onDelete: () => void;
}) {
  const [name, setName] = useState(initial.name);
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 sm:items-center sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form role="dialog" aria-modal="true" aria-label={initial.id ? "Renombrar categoría" : "Nueva categoría"}
        onSubmit={(e) => { e.preventDefault(); onSave(name); }}
        className="w-full space-y-4 rounded-t-2xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:max-w-md sm:rounded-2xl">
        <h2 className="text-lg font-bold text-stone-900">{initial.id ? "Renombrar categoría" : "Nueva categoría"}</h2>
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej: Postres"
          className="w-full rounded-xl border border-stone-300 px-3.5 py-3 text-base text-stone-900 focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-100" />
        {initial.id && !canDelete && <p className="text-xs text-stone-500">Para eliminar una categoría primero mueve o elimina sus platos.</p>}
        <div className="flex gap-3">
          {initial.id && canDelete && <button type="button" disabled={pending} onClick={onDelete} className="rounded-xl border border-red-200 px-4 py-3 font-semibold text-red-600">Eliminar</button>}
          <button type="button" onClick={onClose} className="flex-1 rounded-xl border border-stone-300 py-3 font-semibold text-stone-700">Cancelar</button>
          <button type="submit" disabled={pending || !name.trim()} className="flex-1 rounded-xl bg-red-600 py-3 font-semibold text-white disabled:opacity-50">Guardar</button>
        </div>
      </form>
    </div>
  );
}
