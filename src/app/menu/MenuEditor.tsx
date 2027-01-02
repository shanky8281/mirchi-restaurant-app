"use client";
import { useT } from "@/components/Lang";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { ruleText } from "./OptionsEditor";
import { DIETS } from "@/lib/diet";
import { DietIcon } from "@/components/DietIcons";
import { PhotoField } from "../delivery/web/SiteEditor";
import { saveProduct, saveMenuChanges, deleteProduct, saveCategory, deleteCategory, moveCategory, setCategoryOnWeb, setCategoryActive, type Result, type MenuChanges, type SubInput } from "./actions";

export type Price = { price: number; available: boolean } | null;
export type EditorProduct = {
  id: string; name: string; /** English, for the websites */ nameEn: string; description: string; descriptionEn: string; kitchenNote: string; imageUrl: string; categoryId: string; /** Subcategory ("" = none) */ sub: string;
  prices: Record<string, Price>; // by menu id (Mesa / Delivery lists only)
  groupIds: string[]; // choice groups the dish asks for, in order
  diet: string[]; // vegano / vegetariano / sin_gluten (icons on the web menu)
};
export type GroupSummary = { id: string; name: string; min: number; max: number | null; count: number };
export type EditorCategory = { id: string; name: string; nameEn?: string; /** Subcategories, in order */ subs?: string[]; count: number; /** sold at all (the On/Off switch) */ on?: boolean; /** shown on the website and delivery */ web?: boolean };
type List = { id: string; label: string };

const NO_CAT = "__none__";
export const digits = (s: string) => Number(s.replace(/\D/g, "") || 0);
export const fmt = (n: number) => (n ? n.toLocaleString("es-CL") : "");
export const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/* ---------- toast ---------- */
type Toast = { text: string; error?: boolean; id: number };
export function useToast() {
  const tr = useT();
  const [toast, setToast] = useState<Toast | null>(null);
  const show = (text: string, error = false) => {
    const id = Date.now();
    setToast({ text, error, id });
    setTimeout(() => setToast((t) => (t?.id === id ? null : t)), error ? 5000 : 2200);
  };
  const node = toast && (
    <div role="status" className={`fixed inset-x-4 bottom-32 z-50 mx-auto w-fit max-w-md rounded-xl px-4 py-3 text-sm font-medium text-white shadow-lg sm:bottom-24 ${toast.error ? "bg-red-500" : "bg-neutral-700"}`}>
      {tr(toast.text)}
    </div>
  );
  return { show, node };
}

/* ---------- main ---------- */
export function MenuEditor({ products, categories, lists, groups }: { products: EditorProduct[]; categories: EditorCategory[]; lists: List[]; groups: GroupSummary[] }) {
  const tr = useT();
  const hasOrphans = products.some((p) => !p.categoryId || !categories.find((c) => c.id === p.categoryId));
  const cats = useMemo(
    () => (hasOrphans ? [...categories, { id: NO_CAT, name: tr("Sin categoría"), count: products.filter((p) => !categories.find((c) => c.id === p.categoryId)).length }] : categories),
    [categories, products, hasOrphans, tr],
  );
  const [selected, setActive] = useState<string>(cats.find((c) => c.count > 0)?.id ?? cats[0]?.id ?? NO_CAT);
  // If the selected category disappears (deleted), fall back to the first one.
  const active = cats.find((c) => c.id === selected) ? selected : cats[0]?.id ?? NO_CAT;
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<EditorProduct | "new" | null>(null);
  const [catDialog, setCatDialog] = useState<{ id: string | null; name: string; nameEn?: string; subs?: string[] } | null>(null);
  const [pending, start] = useTransition();
  const toast = useToast();

  // Changes to the dish list wait here until "Guardar todo". They survive switching category.
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [orders, setOrders] = useState<Record<string, string[]>>({}); // category id → dish ids in the new order
  const edit = (id: string, change: Draft) => setDrafts((s) => ({ ...s, [id]: { ...s[id], ...change } }));
  const setPrice = (id: string, listId: string, v: PriceValue) =>
    setDrafts((s) => ({ ...s, [id]: { ...s[id], prices: { ...s[id]?.prices, [listId]: v } } }));
  const forget = (id: string) => setDrafts((s) => Object.fromEntries(Object.entries(s).filter(([k]) => k !== id)));

  const act = (fn: () => Promise<Result>, ok: string, after?: (r: Result) => void) =>
    start(async () => {
      const r = await fn();
      if (r.ok) { toast.show(ok); after?.(r); } else toast.show(r.error, true);
    });

  const inCat = (p: EditorProduct, id: string) => (id === NO_CAT ? !categories.find((c) => c.id === p.categoryId) : p.categoryId === id);
  const q = norm(search.trim());
  /** Dishes of a category in the order shown: the pending order first, then any dish it doesn't know. */
  const ordered = (catId: string) => {
    const list = products.filter((p) => inCat(p, catId)), order = orders[catId];
    if (!order) return list;
    const at = new Map(order.map((id, i) => [id, i]));
    return [...list].sort((a, b) => (at.get(a.id) ?? Infinity) - (at.get(b.id) ?? Infinity) || 0);
  };
  const visible = q ? products.filter((p) => norm(p.name).includes(q) || norm(p.description).includes(q)) : ordered(active);

  // What is really different from the saved menu
  const productById = new Map(products.map((p) => [p.id, p]));
  const changes: MenuChanges = { products: [], deleted: [], orders: [] };
  const changedCats = new Set<string>();
  for (const [id, d] of Object.entries(drafts)) {
    const p = productById.get(id);
    if (!p) continue;
    if (d.deleted) { changes.deleted.push(id); changedCats.add(p.categoryId); continue; }
    const name = d.name !== undefined && d.name.trim() !== p.name ? d.name : undefined;
    const prices = Object.fromEntries(Object.entries(d.prices ?? {}).filter(([l, v]) =>
      v.price !== (p.prices[l]?.price ?? 0) || v.available !== (p.prices[l]?.available ?? false)));
    const sub = d.sub !== undefined && d.sub !== p.sub ? d.sub : undefined;
    if (name === undefined && sub === undefined && !Object.keys(prices).length) continue;
    changes.products.push({ id, name, sub, prices });
    changedCats.add(p.categoryId);
  }
  for (const catId of Object.keys(orders)) {
    const ids = ordered(catId).map((p) => p.id);
    if (ids.join() === products.filter((p) => inCat(p, catId)).map((p) => p.id).join()) continue;
    changes.orders.push(ids);
    changedCats.add(catId);
  }
  const changed = new Set(changes.products.map((p) => p.id));
  const dirty = changes.products.length + changes.deleted.length + changes.orders.length > 0;
  const summary = [
    changes.products.length && `${changes.products.length} ${changes.products.length === 1 ? tr("plato cambiado") : tr("platos cambiados")}`,
    changes.deleted.length && tr("{0} por eliminar", changes.deleted.length),
    changes.orders.length && tr("orden nuevo"),
  ].filter(Boolean).join(" · ");

  const toggleCategory = (c: EditorCategory, on: boolean) =>
    act(() => setCategoryActive(c.id, on), on ? tr("{0}: activada", c.name) : tr("{0}: apagada, no se vende en mesas ni en la web", c.name));

  const discard = () => { setDrafts({}); setOrders({}); };
  const saveAll = () => act(() => saveMenuChanges(changes), tr("Cambios guardados"), discard);
  useLeaveWarning(dirty);

  const move = (id: string, to: number) => setOrders((s) => {
    const ids = ordered(active).map((p) => p.id), from = ids.indexOf(id);
    if (from < 0 || to < 0 || to >= ids.length || from === to) return s;
    ids.splice(to, 0, ...ids.splice(from, 1));
    return { ...s, [active]: ids };
  });
  const [dragging, setDragging] = useState<string | null>(null);
  const moveRef = useRef(move);
  useEffect(() => { moveRef.current = move; });
  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: PointerEvent) => {
      if (e.clientY < 90) window.scrollBy(0, -14); else if (e.clientY > window.innerHeight - 110) window.scrollBy(0, 14);
      const rows = [...document.querySelectorAll<HTMLElement>("[data-dish]")];
      const from = rows.findIndex((r) => r.dataset.dish === dragging);
      // Swap only once the finger passes the middle of the other row, so rows of different height don't flicker
      const to = rows.findIndex((r, i) => {
        const b = r.getBoundingClientRect(), mid = b.top + b.height / 2;
        return i < from ? e.clientY < mid : i > from && e.clientY > mid && (i === rows.length - 1 || e.clientY < rows[i + 1].getBoundingClientRect().top + rows[i + 1].getBoundingClientRect().height / 2);
      });
      if (to >= 0) moveRef.current(dragging, to);
    };
    const stop = () => setDragging(null);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    return () => { window.removeEventListener("pointermove", onMove); window.removeEventListener("pointerup", stop); window.removeEventListener("pointercancel", stop); };
  }, [dragging]);

  /** Applies a change to one price list of every dish shown (not the ones marked for deletion). */
  const bulk = (listId: string, fn: (v: PriceValue) => PriceValue) => setDrafts((s) => {
    const next = { ...s };
    for (const p of visible) if (!s[p.id]?.deleted)
      next[p.id] = { ...s[p.id], prices: { ...s[p.id]?.prices, [listId]: fn(valueOf(p, s[p.id], listId)) } };
    return next;
  });
  const current = cats.find((c) => c.id === active);
  const catIndex = categories.findIndex((c) => c.id === active);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);

  if (lists.length === 0) {
    return <p className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-800">{tr("Primero elige en")}{" "}<b>{tr("Listas de precios")}</b>{" "}{tr("qué lista usan las mesas y cuál la web/delivery.")}</p>;
  }

  return (
    <div className={`grid min-w-0 gap-5 lg:grid-cols-[200px_minmax(0,1fr)] xl:grid-cols-[280px_minmax(0,1fr)] ${dirty ? "pb-28" : ""}`}>
      {/* Sidebar (desktop) */}
      <aside className="hidden lg:block">
        <div className="sticky top-4 rounded-2xl border border-stone-200 bg-card p-2 shadow-sm">
          <p className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wider text-stone-500">{tr("Categorías")}</p>
          <nav className="max-h-[calc(100vh-12rem)] space-y-0.5 overflow-y-auto">
            {cats.map((c) => (
              <div key={c.id} className={`flex items-center gap-1 rounded-lg pr-2 text-sm ${active === c.id && !q ? "bg-brand font-semibold text-black" : "text-stone-700 hover:bg-stone-100"}`}>
                <button onClick={() => { setActive(c.id); setSearch(""); }} className="flex min-w-0 flex-1 items-center justify-between gap-2 px-3 py-2 text-left">
                  <span className={`min-w-0 ${c.on === false ? "opacity-60" : ""}`}>
                    <span className="block truncate">{changedCats.has(c.id) && <span title={tr("Cambios sin guardar")} className="mr-1.5 inline-block h-2 w-2 rounded-full bg-amber-400" />}{c.name}</span>
                    {c.on !== false && c.web === false && <span className="block text-[10px] font-semibold uppercase opacity-70">{tr("oculta web")}</span>}
                  </span>
                  <span className="shrink-0 text-xs opacity-60">{c.count}</span>
                </button>
                {c.id !== NO_CAT && <Switch small checked={c.on !== false} label={tr("Categoría {0} activa", c.name)} disabled={pending} onChange={(v) => toggleCategory(c, v)} />}
              </div>
            ))}
          </nav>
          <button onClick={() => setCatDialog({ id: null, name: "" })}
            className="mt-2 w-full rounded-lg border border-dashed border-stone-300 px-3 py-2 text-sm font-semibold text-stone-600 hover:border-brand hover:text-brand">
            {tr("+ Nueva categoría")}
          </button>
        </div>
      </aside>

      <div className="min-w-0 space-y-4">
        {/* Search */}
        <div className="relative">
          <svg aria-hidden viewBox="0 0 24 24" className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-stone-400" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={tr("Buscar un plato en todo el menú…")}
            className="w-full rounded-xl border border-stone-300 bg-card py-3 pl-10 pr-10 text-base text-stone-900 placeholder:text-stone-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30" />
          {search && <button onClick={() => setSearch("")} aria-label={tr("Borrar búsqueda")} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg px-2 py-1 text-stone-500">✕</button>}
        </div>

        {/* Category pills (mobile/tablet) */}
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 lg:hidden">
          {cats.map((c) => (
            <button key={c.id} onClick={() => { setActive(c.id); setSearch(""); }}
              className={`shrink-0 whitespace-nowrap rounded-full border px-3.5 py-2 text-sm ${active === c.id && !q ? "border-brand bg-brand font-semibold text-black" : "border-stone-300 bg-card text-stone-700"}`}>
              {changedCats.has(c.id) && <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-amber-400" />}
              {c.name} <span className="opacity-60">{c.count}</span>{c.on === false ? <span className="ml-1 text-[10px] font-semibold uppercase opacity-70">{tr("· apagada")}</span> : c.web === false && <span className="ml-1 text-[10px] font-semibold uppercase opacity-70">{tr("· oculta web")}</span>}
            </button>
          ))}
          <button onClick={() => setCatDialog({ id: null, name: "" })} className="shrink-0 rounded-full border border-dashed border-stone-400 bg-card px-3.5 py-2 text-sm font-semibold text-stone-600">{tr("+ Categoría")}</button>
        </div>

        {/* Header of the current category */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-card p-4 shadow-sm">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-bold text-stone-900">{q ? tr("Resultados para “{0}”", search.trim()) : current?.name}</h2>
            <p className="text-sm text-stone-500">{visible.length} {visible.length === 1 ? tr("plato") : tr("platos")}</p>
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            {!q && current && active !== NO_CAT && (
              <>
                <span className={`flex items-center gap-2 rounded-lg border py-1 pl-3 pr-1.5 text-sm font-semibold ${current.on === false ? "border-stone-300 bg-stone-100 text-stone-600" : "border-emerald-300 bg-emerald-50 text-emerald-800"}`}
                  title={tr("Apagada: no aparece en mesas, web, chatbot ni en el menú que se envía a Uber Eats. Sus platos, precios y horarios se conservan.")}>
                  {current.on === false ? tr("Apagada") : tr("Activa")}
                  <Switch checked={current.on !== false} label={tr("Categoría activa")} disabled={pending} onChange={(v) => toggleCategory(current, v)} />
                </span>
                <IconButton label={tr("Subir categoría")} disabled={pending || catIndex <= 0} onClick={() => act(() => moveCategory(active, -1), tr("Orden guardado"))}>↑</IconButton>
                <IconButton label={tr("Bajar categoría")} disabled={pending || catIndex >= categories.length - 1} onClick={() => act(() => moveCategory(active, 1), tr("Orden guardado"))}>↓</IconButton>
                <button onClick={() => setCatDialog({ id: active, name: current.name, nameEn: current.nameEn, subs: current.subs })} className="rounded-lg border border-stone-300 px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50">{tr("Nombre y subcategorías")}</button>
                <button disabled={pending} onClick={() => act(() => setCategoryOnWeb(active, current.web === false), current.web === false ? tr("Visible en la web") : tr("Oculta en la web"))}
                  title={tr("Mostrar u ocultar esta categoría en la carta y los pedidos online (casaji.cl / mirchi.cl) y delivery. En las mesas sigue igual.")}
                  className={`rounded-lg border px-3 py-2 text-sm font-medium ${current.web === false ? "border-amber-300 bg-amber-50 text-amber-800" : "border-stone-300 text-stone-700 hover:bg-stone-50"}`}>
                  {current.web === false ? tr("🚫 Oculta en la web · Mostrar") : tr("🌐 Visible en la web · Ocultar")}
                </button>
                {confirmDel === active ? (
                  <>
                    <button disabled={pending} onClick={() => { setConfirmDel(null); act(() => deleteCategory(active, true), tr("Categoría eliminada")); }}
                      className="rounded-lg bg-red-500 px-3 py-2 text-sm font-semibold text-white">{tr("Sí, eliminar{0}", current.count ? (" " + tr("con sus {0} platos", current.count)) : "")}</button>
                    <button onClick={() => setConfirmDel(null)} className="rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-700">{tr("Cancelar")}</button>
                  </>
                ) : (
                  <button onClick={() => setConfirmDel(active)} className="rounded-lg border border-stone-300 px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50">{tr("Eliminar")}</button>
                )}
              </>
            )}
            <button onClick={() => setEditing("new")} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-black shadow-sm hover:bg-brand-dark whitespace-nowrap max-sm:flex-1">{tr("+ Agregar plato")}</button>
          </div>
        </div>

        {visible.length > 1 && <BulkBar lists={lists} count={visible.filter((p) => !drafts[p.id]?.deleted).length} bulk={bulk} toast={toast.show} />}

        {/* Column titles (desktop) */}
        {visible.length > 0 && (
          <div className="hidden grid-cols-[60px_minmax(0,1fr)_repeat(var(--n),165px)_76px] gap-3 px-3 text-xs font-semibold uppercase tracking-wider text-stone-500 md:grid" style={{ ["--n" as string]: lists.length }}>
            <span>{q ? "" : tr("Orden")}</span>
            <span>{tr("Plato")}</span>
            {lists.map((l) => <span key={l.id}>{tr("Precio {0}", tr(l.label))}</span>)}
            <span />
          </div>
        )}

        <ul className="space-y-2" inert={pending}>
          {visible.map((p, i) => (
            <ProductRow key={p.id} p={p} draft={drafts[p.id]} changed={changed.has(p.id)} lists={lists} showCategory={q ? cats.find((c) => inCat(p, c.id))?.name : undefined}
              onEdit={() => setEditing(withDraft(p, drafts[p.id]))}
              subs={categories.find((c) => c.id === p.categoryId)?.subs ?? []} onSub={(sub) => edit(p.id, { sub })}
              onName={(name) => edit(p.id, { name })}
              onPrice={(listId, v) => setPrice(p.id, listId, v)}
              onDelete={(deleted) => edit(p.id, { deleted })}
              order={q ? null : { first: i === 0, last: i === visible.length - 1, up: () => move(p.id, i - 1), down: () => move(p.id, i + 1), drag: () => setDragging(p.id), dragging: dragging === p.id }} />
          ))}
        </ul>

        {visible.length === 0 && (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-card p-8 text-center">
            <p className="text-stone-600">{q ? tr("Ningún plato coincide con la búsqueda.") : tr("Esta categoría no tiene platos.")}</p>
            {!q && current && active !== NO_CAT && (
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <button onClick={() => setEditing("new")} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-black">{tr("+ Agregar plato")}</button>
                <button disabled={pending} onClick={() => act(() => deleteCategory(active), tr("Categoría eliminada"))} className="rounded-lg border border-stone-300 px-4 py-2 text-sm font-medium text-red-600">{tr("Eliminar categoría")}</button>
              </div>
            )}
          </div>
        )}
        <p className="px-1 text-xs text-stone-400">{tr("Cambia todo lo que necesites y presiona Guardar todo. El orden de los platos es el mismo que ven los clientes en la web.")}</p>
      </div>

      {dirty && !editing && !catDialog && (
        <div role="region" aria-label={tr("Cambios sin guardar")} className="fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-card px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-4px_20px_rgba(0,0,0,0.12)]">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p className="text-sm text-stone-700"><b className="text-stone-900">{tr("Sin guardar:")}</b> {summary}</p>
            <div className="flex gap-2 max-sm:w-full">
              <button disabled={pending} onClick={discard} className="rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700 disabled:opacity-50">{tr("Descartar")}</button>
              <button disabled={pending} onClick={saveAll} className="rounded-xl bg-brand px-6 py-2.5 text-sm font-bold text-black shadow-sm hover:bg-brand-dark disabled:opacity-60 max-sm:flex-1">{pending ? tr("Guardando…") : tr("Guardar todo")}</button>
            </div>
          </div>
        </div>
      )}

      {editing && (
        <ProductSheet
          product={editing === "new" ? null : editing}
          defaultCategory={active === NO_CAT ? categories[0]?.id ?? "" : active}
          categories={categories} lists={lists} groups={groups}
          onClose={() => setEditing(null)}
          onSaved={(msg, catId) => { toast.show(msg); if (editing !== "new") forget(editing.id); setEditing(null); if (catId && !q) setActive(catId); }}
          onError={(m) => toast.show(m, true)}
        />
      )}
      {catDialog && (
        <CategoryDialog initial={catDialog} canDelete={!!catDialog.id && (current?.count ?? 0) === 0}
          onClose={() => setCatDialog(null)}
          onSave={(name, nameEn, subs) => act(() => saveCategory(catDialog.id, name, nameEn, subs), catDialog.id ? tr("Categoría guardada") : tr("Categoría creada"), (r) => { setCatDialog(null); if (r.ok && r.id) setActive(r.id); })}
          onDelete={() => act(() => deleteCategory(catDialog.id!), tr("Categoría eliminada"), () => setCatDialog(null))}
          pending={pending} />
      )}
      {toast.node}
    </div>
  );
}

function IconButton({ label, children, ...rest }: { label: string; children: React.ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const tr = useT();
  return <button aria-label={tr(label)} title={tr(label)} {...rest} className="grid h-9 w-9 place-items-center rounded-lg border border-stone-300 text-stone-700 hover:bg-stone-50 disabled:opacity-30">{children}</button>;
}

/* ---------- pending changes ---------- */
type PriceValue = { price: number; available: boolean };
type Draft = { name?: string; sub?: string; prices?: Record<string, PriceValue>; deleted?: boolean };
const valueOf = (p: EditorProduct, d: Draft | undefined, listId: string): PriceValue =>
  d?.prices?.[listId] ?? { price: p.prices[listId]?.price ?? 0, available: p.prices[listId]?.available ?? false };
/** The dish as it looks in the list, to open it in the full editor. */
const withDraft = (p: EditorProduct, d?: Draft): EditorProduct => (d ? { ...p, name: d.name ?? p.name, sub: d.sub ?? p.sub, prices: { ...p.prices, ...d.prices } } : p);

/** Asks before closing the tab or following a link with unsaved changes. */
function useLeaveWarning(dirty: boolean) {
  const tr = useT();
  useEffect(() => {
    if (!dirty) return;
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.("a[href]");
      if (!a || a.hasAttribute("download") || a.getAttribute("target") === "_blank") return;
      if (!window.confirm(tr("Tienes cambios sin guardar en el menú. ¿Salir sin guardar?"))) { e.preventDefault(); e.stopPropagation(); }
    };
    window.addEventListener("beforeunload", onUnload);
    document.addEventListener("click", onClick, true);
    return () => { window.removeEventListener("beforeunload", onUnload); document.removeEventListener("click", onClick, true); };
  }, [dirty, tr]);
}

/* ---------- change every dish of the list ---------- */
function BulkBar({ lists, count, bulk, toast }: {
  lists: List[]; count: number; bulk: (listId: string, fn: (v: PriceValue) => PriceValue) => void; toast: (t: string, e?: boolean) => void;
}) {
  const tr = useT();
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState("all");
  const [sign, setSign] = useState<1 | -1>(1);
  const [amount, setAmount] = useState("");
  const [unit, setUnit] = useState<"%" | "$">("%");
  const targets = lists.filter((l) => target === "all" || l.id === target);
  const n = digits(amount);
  const apply = () => {
    if (!n) return toast(tr("Escribe cuánto subir o bajar."), true);
    if (unit === "%" && sign < 0 && n > 100) return toast(tr("No se puede bajar más de 100%."), true);
    // Dishes without a price stay without one; results are rounded to $10
    for (const l of targets) bulk(l.id, (v) => (v.price ? { ...v, price: Math.max(0, Math.round((unit === "%" ? v.price * (1 + (sign * n) / 100) : v.price + sign * n) / 10) * 10) } : v));
    toast(tr("Precios cambiados. Revisa y presiona Guardar todo."));
    setAmount("");
  };
  const box = "rounded-lg border border-stone-300 bg-card px-3 py-2 text-sm text-stone-900";
  return (
    <div className="rounded-2xl border border-stone-200 bg-card shadow-sm">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-semibold text-stone-700">
        <span>{tr("Cambiar los {0} platos a la vez", count)}</span><span className="text-stone-400">{open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <div className="space-y-3 border-t border-stone-100 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label={tr("Lista de precios")} value={target} onChange={(e) => setTarget(e.target.value)} className={box}>
              {lists.length > 1 && <option value="all">{lists.map((l) => tr(l.label)).join(` ${tr("y")} `)}</option>}
              {lists.map((l) => <option key={l.id} value={l.id}>{tr(l.label)}</option>)}
            </select>
            <select aria-label={tr("Subir o bajar")} value={sign} onChange={(e) => setSign(Number(e.target.value) as 1 | -1)} className={box}>
              <option value={1}>{tr("Subir")}</option><option value={-1}>{tr("Bajar")}</option>
            </select>
            <input aria-label={tr("Cuánto")} inputMode="numeric" value={amount} placeholder="10" onChange={(e) => setAmount(fmt(digits(e.target.value)))}
              onKeyDown={(e) => { if (e.key === "Enter") apply(); }} className={`${box} w-24 text-right font-semibold tabular-nums`} />
            <select aria-label={tr("Porcentaje o pesos")} value={unit} onChange={(e) => setUnit(e.target.value as "%" | "$")} className={box}>
              <option value="%">%</option><option value="$">{tr("$ pesos")}</option>
            </select>
            <button onClick={apply} className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-semibold text-page">{tr("Aplicar")}</button>
          </div>
          <div className="flex flex-wrap gap-2">
            {targets.map((l) => (
              <span key={l.id} className="flex overflow-hidden rounded-lg border border-stone-300 text-sm">
                <span className="bg-stone-50 px-3 py-2 font-medium text-stone-600">{tr(l.label)}</span>
                <button onClick={() => bulk(l.id, (v) => ({ ...v, available: true }))} className="border-l border-stone-300 px-3 py-2 font-medium text-emerald-700 hover:bg-emerald-50">{tr("Todos disponibles")}</button>
                <button onClick={() => bulk(l.id, (v) => ({ ...v, available: false }))} className="border-l border-stone-300 px-3 py-2 font-medium text-stone-700 hover:bg-stone-50">{tr("Ninguno")}</button>
              </span>
            ))}
          </div>
          <p className="text-xs text-stone-500">{tr("Los precios se redondean a $10. Nada se guarda hasta que presionas Guardar todo.")}</p>
        </div>
      )}
    </div>
  );
}

/* ---------- list row ---------- */
type RowOrder = { first: boolean; last: boolean; up: () => void; down: () => void; drag: () => void; dragging: boolean };
function ProductRow({ p, draft, changed, lists, showCategory, order, subs, onSub, onEdit, onName, onPrice, onDelete }: {
  p: EditorProduct; draft?: Draft; changed: boolean; lists: List[]; showCategory?: string; order: RowOrder | null;
  subs: string[]; onSub: (v: string) => void; onEdit: () => void; onName: (v: string) => void; onPrice: (listId: string, v: PriceValue) => void; onDelete: (v: boolean) => void;
}) {
  const tr = useT();
  const grid = "md:grid md:grid-cols-[60px_minmax(0,1fr)_repeat(var(--n),165px)_76px] md:items-center md:gap-3";
  const name = draft?.name ?? p.name;
  if (draft?.deleted) {
    return (
      <li data-dish={p.id} className="flex items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 p-3 md:px-4">
        <span className="min-w-0 truncate text-sm text-red-800"><s className="font-semibold">{name}</s>{" "}{tr("se elimina al guardar")}</span>
        <button onClick={() => onDelete(false)} className="shrink-0 rounded-lg border border-red-300 bg-card px-3 py-2 text-sm font-semibold text-red-700">{tr("Deshacer")}</button>
      </li>
    );
  }
  const arrow = "grid h-8 w-8 place-items-center rounded-lg text-stone-600 hover:bg-stone-100 disabled:opacity-25 md:h-6 md:w-7";
  return (
    <li data-dish={p.id} style={{ ["--n" as string]: lists.length }}
      className={`rounded-2xl border p-3 shadow-sm ${grid} ${order?.dragging ? "border-brand bg-brand/10 text-brand shadow-lg" : changed ? "border-amber-300 bg-amber-50/60" : "border-stone-200 bg-card"}`}>
      <div className="flex items-center gap-2 md:contents">
        {order ? (
          <span className="flex shrink-0 items-center">
            <span onPointerDown={(e) => { e.preventDefault(); order.drag(); }} title={tr("Arrastra para mover")} aria-hidden
              className="grid h-10 w-7 cursor-grab touch-none select-none place-items-center text-lg leading-none text-stone-400">⠿</span>
            <span className="flex flex-col">
              <button aria-label={tr("Subir {0}", name)} disabled={order.first} onClick={order.up} className={arrow}>▲</button>
              <button aria-label={tr("Bajar {0}", name)} disabled={order.last} onClick={order.down} className={arrow}>▼</button>
            </span>
          </span>
        ) : <span className="hidden md:block" />}
        <span className="flex min-w-0 flex-1 items-center gap-3">
          <button onClick={onEdit} aria-label={tr("Editar {0}", name)} className="shrink-0 max-md:hidden"><Thumb src={p.imageUrl} name={p.name} /></button>
          <span className="min-w-0 flex-1">
            <input aria-label={tr("Nombre de {0}", p.name)} value={name} onChange={(e) => onName(e.target.value)}
              className={`-ml-2 w-full truncate rounded-lg border bg-transparent px-2 py-1 text-base font-semibold text-stone-900 hover:border-stone-300 focus:border-brand focus:bg-card focus:outline-none focus:ring-2 focus:ring-brand/30 ${name.trim() ? "border-transparent" : "border-brand"}`} />
            {showCategory && <span className="block truncate text-xs font-medium text-brand">{showCategory}</span>}
            {subs.length > 0 && <SubSelect value={draft?.sub ?? p.sub} subs={subs} onChange={onSub} label={tr("Subcategoría de {0}", p.name)} className="my-0.5 max-w-full px-1.5 py-1 text-xs font-medium" />}
            {p.description && <span className="block truncate text-sm text-stone-500">{p.description}</span>}
          </span>
        </span>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2 md:contents">
        {lists.map((l) => <PriceCell key={l.id} list={l} value={valueOf(p, draft, l.id)} isNew={!p.prices[l.id] && !draft?.prices?.[l.id]} onChange={(v) => onPrice(l.id, v)} />)}
      </div>
      <div className="mt-2 flex gap-2 md:mt-0 md:gap-1">
        <button onClick={onEdit} aria-label={tr("Editar {0}", name)} title={tr("Foto, descripción, opciones…")} className="flex-1 rounded-lg border border-stone-200 bg-card py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 md:h-9 md:py-0">
          <span className="md:hidden">{tr("Foto, descripción, opciones…")}</span><span className="hidden md:inline">✎</span>
        </button>
        <button onClick={() => onDelete(true)} aria-label={tr("Eliminar {0}", name)} title={tr("Eliminar plato")} className="grid w-11 place-items-center rounded-lg border border-stone-200 bg-card text-red-600 hover:bg-red-50 md:h-9 md:w-9">
          <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" /></svg>
        </button>
      </div>
    </li>
  );
}

/** Which subcategory the dish is in; amber when it has none. */
function SubSelect({ value, subs, onChange, label, id, className }: { value: string; subs: string[]; onChange: (v: string) => void; label?: string; id?: string; className: string }) {
  const tr = useT();
  const v = subs.includes(value) ? value : "";
  return (
    <select id={id} aria-label={label} value={v} onChange={(e) => onChange(e.target.value)}
      className={`block rounded-lg border text-stone-900 ${v ? "border-stone-300 bg-card" : "border-amber-300 bg-amber-50"} ${className}`}>
      <option value="">{tr("Sin subcategoría")}</option>
      {subs.map((s) => <option key={s} value={s}>{s}</option>)}
    </select>
  );
}

function PriceCell({ list, value, isNew, onChange }: { list: List; value: PriceValue; /** no price in this list yet */ isNew: boolean; onChange: (v: PriceValue) => void }) {
  const tr = useT();
  return (
    <div className={`rounded-xl border border-stone-200 p-2 md:border-0 md:p-0 ${value.available ? "" : "bg-stone-50 md:bg-transparent"}`}>
      <span className="mb-1 block text-xs font-semibold text-stone-500 md:hidden">{tr(list.label)}</span>
      <div className="flex items-center gap-1.5 md:gap-2">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">{tr("Precio {0}", tr(list.label))}</span>
          <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-stone-400">$</span>
          <input inputMode="numeric" value={fmt(value.price)} placeholder="0" data-price={list.id}
            onChange={(e) => { const price = digits(e.target.value); onChange({ price, available: value.available || (isNew && price > 0) }); }}
            onFocus={(e) => e.target.select()}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              // Enter jumps to the same price of the next dish, to fill a whole column quickly
              const cells = [...document.querySelectorAll<HTMLInputElement>(`input[data-price="${list.id}"]`)];
              const next = cells[cells.indexOf(e.currentTarget) + 1];
              if (next) next.focus(); else e.currentTarget.blur();
            }}
            className={`w-full rounded-lg border border-stone-300 bg-card py-2 pl-6 pr-2.5 text-right text-base font-semibold tabular-nums focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30 ${value.available ? "text-stone-900" : "text-stone-400"}`} />
        </label>
        <Switch checked={value.available} label={tr("Disponible en {0}", tr(list.label))} onChange={(available) => onChange({ ...value, available })} />
      </div>
    </div>
  );
}

export function Switch({ checked, onChange, label, small, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; small?: boolean; disabled?: boolean }) {
  const tr = useT();
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={tr(label)} title={checked ? tr("{0}: sí", tr(label)) : tr("{0}: no (oculto)", tr(label))} disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative shrink-0 rounded-full transition ${small ? "h-5 w-9" : "h-7 w-12 max-md:scale-90"} ${checked ? "bg-emerald-500" : "bg-stone-300"}`}>
      <span className={`absolute top-0.5 rounded-full bg-white shadow transition-all ${small ? "h-4 w-4" : "h-6 w-6"} ${checked ? (small ? "left-[18px]" : "left-[22px]") : "left-0.5"}`} />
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
  const tr = useT();
  const [name, setName] = useState(product?.name ?? "");
  const [nameEn, setNameEn] = useState(product?.nameEn ?? "");
  const [description, setDescription] = useState(product?.description ?? "");
  const [descriptionEn, setDescriptionEn] = useState(product?.descriptionEn ?? "");
  const [kitchenNote, setKitchenNote] = useState(product?.kitchenNote ?? "");
  const [imageUrl, setImageUrl] = useState(product?.imageUrl ?? "");
  const [diet, setDiet] = useState<string[]>(product?.diet ?? []);
  const [categoryId, setCategoryId] = useState(product?.categoryId && categories.find((c) => c.id === product.categoryId) ? product.categoryId : defaultCategory);
  const [sub, setSub] = useState(product?.sub ?? "");
  const subs = categories.find((c) => c.id === categoryId)?.subs ?? [];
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
        id: product?.id, name, nameEn, description, descriptionEn, kitchenNote, imageUrl, categoryId, sub: subs.includes(sub) ? sub : "", diet,
        prices: Object.fromEntries(lists.map((l) => [l.id, { price: digits(prices[l.id].text), available: prices[l.id].available }])),
        groupIds,
      });
      if (r.ok) onSaved(product ? tr("Plato guardado") : tr("Plato agregado"), categoryId);
      else onError(r.error);
    });
  };
  const remove = () => start(async () => {
    const r = await deleteProduct(product!.id);
    if (r.ok) onSaved(tr("Plato eliminado")); else onError(r.error);
  });

  const field = "w-full rounded-xl border border-stone-300 bg-card px-3.5 py-3 text-base text-stone-900 placeholder:text-stone-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30";
  const labelCls = "mb-1.5 block text-sm font-semibold text-stone-700";

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/70 sm:items-center sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form onSubmit={submit} role="dialog" aria-modal="true" aria-label={product ? tr("Editar plato") : tr("Nuevo plato")}
        className="flex max-h-[100dvh] w-full flex-col bg-card shadow-2xl sm:max-h-[90vh] sm:max-w-2xl sm:rounded-2xl max-sm:h-[100dvh]">
        <header className="flex items-center justify-between gap-3 border-b border-stone-200 px-5 py-4">
          <h2 className="text-lg font-bold text-stone-900">{product ? tr("Editar plato") : tr("Nuevo plato")}</h2>
          <button type="button" onClick={onClose} aria-label={tr("Cerrar")} className="grid h-10 w-10 place-items-center rounded-full text-xl text-stone-500 hover:bg-stone-100">✕</button>
        </header>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          <div className="flex items-start gap-4">
            <Thumb src={imageUrl} name={name || "?"} big />
            <div className="min-w-0 flex-1 space-y-4">
              <div>
                <label htmlFor="pname" className={labelCls}>{tr("Nombre del plato")}</label>
                <input id="pname" ref={nameRef} value={name} onChange={(e) => setName(e.target.value)} placeholder={tr("Ej: Butter Chicken")} className={field} />
              </div>
              <div>
                <label htmlFor="pnameen" className={labelCls}>{tr("Nombre en inglés")}{" "}<span className="font-normal text-stone-400">{tr("(sale en la web en inglés)")}</span></label>
                <input id="pnameen" lang="en" value={nameEn} onChange={(e) => setNameEn(e.target.value)} placeholder={tr("Vacío: sale el nombre en español")} className={field} />
              </div>
              <div>
                <label htmlFor="pcat" className={labelCls}>{tr("Categoría")}</label>
                <select id="pcat" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={field}>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              {subs.length > 0 && (
                <div>
                  <label htmlFor="psub" className={labelCls}>{tr("Subcategoría")}</label>
                  <SubSelect id="psub" value={sub} subs={subs} onChange={setSub} className="w-full rounded-xl px-3.5 py-3 text-base" />
                </div>
              )}
            </div>
          </div>

          <fieldset className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
            <legend className="px-1 text-sm font-semibold text-stone-700">{tr("Precios")}</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {lists.map((l) => (
                <div key={l.id} className="rounded-xl border border-stone-200 bg-card p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-semibold text-stone-900">{tr(l.label)}</span>
                    <span className="flex items-center gap-2 text-xs text-stone-500">
                      {prices[l.id].available ? tr("Disponible") : tr("Oculto")}
                      <Switch checked={prices[l.id].available} label={tr("Disponible en {0}", tr(l.label))}
                        onChange={(v) => setPrices((s) => ({ ...s, [l.id]: { ...s[l.id], available: v } }))} />
                    </span>
                  </div>
                  <label className="relative block">
                    <span className="sr-only">{tr("Precio {0}", tr(l.label))}</span>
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
                className="mt-3 text-sm font-medium text-brand hover:underline">{tr("Copiar precio {0} a {1}", tr(lists[0].label), tr(lists[1].label))}</button>
            )}
          </fieldset>

          <fieldset className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
            <legend className="px-1 text-sm font-semibold text-stone-700">{tr("Opciones del plato")}</legend>
            <p className="mb-3 text-xs text-stone-500">{tr("Lo que se pregunta al agregar este plato (picor, acompañamiento…). Los grupos se editan en la pestaña Opciones.")}</p>
            <ul className="space-y-2">
              {groupIds.map((id, i) => {
                const g = groups.find((x) => x.id === id);
                if (!g) return null;
                return (
                  <li key={id} className="flex items-center gap-2 rounded-xl border border-stone-200 bg-card p-2 pl-3">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-stone-900">{g.name}</span>
                      <span className="block text-xs text-stone-500">{ruleText(tr, g.min, g.max)} · {g.count} {g.count === 1 ? tr("opción") : tr("opciones")}</span>
                    </span>
                    <IconButton type="button" label={tr("Subir {0}", g.name)} disabled={i === 0}
                      onClick={() => setGroupIds((s) => { const n = [...s]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n; })}>↑</IconButton>
                    <IconButton type="button" label={tr("Quitar {0}", g.name)} onClick={() => setGroupIds((s) => s.filter((x) => x !== id))}>✕</IconButton>
                  </li>
                );
              })}
            </ul>
            {groupIds.length === 0 && <p className="text-sm text-stone-500">{tr("Este plato no pide opciones.")}</p>}
            <select aria-label={tr("Agregar grupo de opciones")} value="" onChange={(e) => { const v = e.target.value; if (v) setGroupIds((s) => [...s, v]); }}
              className={`${field} mt-3`}>
              <option value="">{tr("+ Agregar grupo de opciones…")}</option>
              {groups.filter((g) => !groupIds.includes(g.id)).map((g) => <option key={g.id} value={g.id}>{g.name} ({g.count})</option>)}
            </select>
          </fieldset>

          <div>
            <label htmlFor="pdesc" className={labelCls}>{tr("Descripción")}{" "}<span className="font-normal text-stone-400">{tr("(la ven los clientes)")}</span></label>
            <textarea id="pdesc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder={tr("Ingredientes, tamaño, picor…")} className={field} />
          </div>
          <div>
            <label htmlFor="pdescen" className={labelCls}>{tr("Descripción en inglés")}{" "}<span className="font-normal text-stone-400">{tr("(sale en la web en inglés)")}</span></label>
            <textarea id="pdescen" lang="en" rows={3} value={descriptionEn} onChange={(e) => setDescriptionEn(e.target.value)} placeholder={tr("Vacío: sale la descripción en español")} className={field} />
          </div>
          <div>
            <PhotoField value={imageUrl} onChange={setImageUrl} aspect="aspect-[4/3]" labelText={tr("Foto del plato")} />
            <label htmlFor="pimg" className="mt-2 block text-xs text-stone-500">{tr("O pega un enlace (la foto se copia a tu servidor al guardar)")}</label>
            <input id="pimg" type="url" value={imageUrl.startsWith("/img/") ? "" : imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="https://…" className={field} />
          </div>
          <div>
            <label htmlFor="pnote" className={labelCls}>{tr("Nota para cocina")}{" "}<span className="font-normal text-stone-400">{tr("(sale en la comanda)")}</span></label>
            <input id="pnote" value={kitchenNote} onChange={(e) => setKitchenNote(e.target.value)} placeholder={tr("Opcional")} className={field} />
          </div>
          <fieldset>
            <legend className={labelCls}>{tr("Apto para")}{" "}<span className="font-normal text-stone-400">{tr("(sale como ícono en la web)")}</span></legend>
            <div className="flex flex-wrap gap-2">
              {DIETS.map((d) => {
                const on = diet.includes(d.key);
                return (
                  <button key={d.key} type="button" aria-pressed={on}
                    onClick={() => setDiet(on ? diet.filter((x) => x !== d.key) : [...diet, d.key])}
                    className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-semibold ${on ? "border-green-600 bg-green-50 text-green-800" : "border-stone-300 text-stone-600"}`}>
                    <DietIcon diet={d.key} className="h-5 w-5" />{tr(d.label)}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {product && (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-4">
              {!confirmDelete ? (
                <button type="button" onClick={() => setConfirmDelete(true)} className="text-sm font-semibold text-red-700">{tr("Eliminar este plato del menú…")}</button>
              ) : (
                <div className="space-y-3">
                  <p className="text-sm text-red-800">{tr("¿Eliminar")}{" "}<b>{product.name}</b>{tr("? Deja de aparecer en mesas y en la web. Las cuentas antiguas no cambian.")}</p>
                  <div className="flex gap-2">
                    <button type="button" disabled={pending} onClick={remove} className="rounded-lg bg-red-500 px-4 py-2 text-sm font-semibold text-white">{tr("Sí, eliminar")}</button>
                    <button type="button" onClick={() => setConfirmDelete(false)} className="rounded-lg border border-stone-300 bg-card px-4 py-2 text-sm font-medium text-stone-700">{tr("Cancelar")}</button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <footer className="flex gap-3 border-t border-stone-200 px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <button type="button" onClick={onClose} className="flex-1 rounded-xl border border-stone-300 py-3 font-semibold text-stone-700 sm:flex-none sm:px-6">{tr("Cancelar")}</button>
          <button type="submit" disabled={pending} className="flex-[2] rounded-xl bg-brand py-3 font-semibold text-black shadow-sm hover:bg-brand-dark disabled:opacity-60 sm:flex-1">
            {pending ? tr("Guardando…") : product ? tr("Guardar cambios") : tr("Agregar plato")}
          </button>
        </footer>
      </form>
    </div>
  );
}

/* ---------- category dialog ---------- */
function CategoryDialog({ initial, canDelete, onClose, onSave, onDelete, pending }: {
  initial: { id: string | null; name: string; nameEn?: string; subs?: string[] }; canDelete: boolean; pending: boolean;
  onClose: () => void; onSave: (name: string, nameEn: string, subs: SubInput[]) => void; onDelete: () => void;
}) {
  const tr = useT();
  const [name, setName] = useState(initial.name);
  const [nameEn, setNameEn] = useState(initial.nameEn ?? "");
  const [subs, setSubs] = useState<(SubInput & { key: number })[]>((initial.subs ?? []).map((s, key) => ({ was: s, name: s, key })));
  const box = "w-full rounded-xl border border-stone-300 px-3.5 py-3 text-base text-stone-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30";
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/70 sm:items-center sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form role="dialog" aria-modal="true" aria-label={initial.id ? tr("Editar categoría") : tr("Nueva categoría")}
        onSubmit={(e) => { e.preventDefault(); onSave(name, nameEn, subs); }}
        className="max-h-[100dvh] w-full space-y-4 overflow-y-auto rounded-t-2xl bg-card p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:max-w-md sm:rounded-2xl">
        <h2 className="text-lg font-bold text-stone-900">{initial.id ? tr("Editar categoría") : tr("Nueva categoría")}</h2>
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={tr("Ej: Postres")} aria-label={tr("Nombre")}
          className="w-full rounded-xl border border-stone-300 px-3.5 py-3 text-base text-stone-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30" />
        <input lang="en" value={nameEn} onChange={(e) => setNameEn(e.target.value)} placeholder={tr("Nombre en inglés (para la web)")} aria-label={tr("Nombre en inglés")}
          className="w-full rounded-xl border border-stone-300 px-3.5 py-3 text-base text-stone-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30" />
        <fieldset className="space-y-2">
          <legend className="mb-1.5 text-sm font-semibold text-stone-700">{tr("Subcategorías")}{" "}<span className="font-normal text-stone-400">{tr("(al agregar platos a una cuenta)")}</span></legend>
          {subs.map((s, i) => (
            <div key={s.key} className="flex items-center gap-2">
              <input value={s.name} maxLength={80} onChange={(e) => setSubs((l) => l.map((x) => (x.key === s.key ? { ...x, name: e.target.value } : x)))}
                placeholder={tr("Ej: Vegetarianas")} aria-label={tr("Subcategoría {0}", i + 1)} className={box} />
              <IconButton type="button" label={tr("Subir {0}", s.name)} disabled={i === 0} onClick={() => setSubs((l) => { const n = [...l]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n; })}>↑</IconButton>
              <IconButton type="button" label={tr("Quitar {0}", s.name)} onClick={() => setSubs((l) => l.filter((x) => x.key !== s.key))}>✕</IconButton>
            </div>
          ))}
          <button type="button" onClick={() => setSubs((l) => [...l, { was: null, name: "", key: Math.max(-1, ...l.map((x) => x.key)) + 1 }])}
            className="w-full rounded-xl border border-dashed border-stone-300 py-2.5 text-sm font-semibold text-stone-600 hover:border-brand hover:text-brand">{tr("+ Subcategoría")}</button>
        </fieldset>
        {initial.id && !canDelete && <p className="text-xs text-stone-500">{tr("Para eliminar una categoría primero mueve o elimina sus platos.")}</p>}
        <div className="flex gap-3">
          {initial.id && canDelete && <button type="button" disabled={pending} onClick={onDelete} className="rounded-xl border border-red-200 px-4 py-3 font-semibold text-red-600">{tr("Eliminar")}</button>}
          <button type="button" onClick={onClose} className="flex-1 rounded-xl border border-stone-300 py-3 font-semibold text-stone-700">{tr("Cancelar")}</button>
          <button type="submit" disabled={pending || !name.trim()} className="flex-1 rounded-xl bg-brand py-3 font-semibold text-black disabled:opacity-50">{tr("Guardar")}</button>
        </div>
      </form>
    </div>
  );
}
