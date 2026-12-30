import "server-only";
import { picanteText } from "./picante";
import { createHash } from "node:crypto";
import { q, getSetting, getMenuRoles, getSchedules } from "@/lib/pos";
import { getShopHours, uberPeriods } from "@/lib/hours";
import type { CategorySchedule } from "@/lib/schedule";
import { getUberConfig, setSetting, uberFetch, detectPriceScale } from "@/lib/uber";

/**
 * Sends the app's Delivery menu to Uber Eats (PUT /v2/eats/stores/{store_id}/menus, scope eats.store).
 * The whole menu is replaced each time: dishes, categories, choices and their Delivery prices.
 * Uber has no per-category schedule, so categories with a delivery schedule are expressed as several
 * Uber menus, each one covering the hours when the same set of categories is open.
 */

type Text = { translations: Record<string, string> };
const t = (s: string): Text => ({ translations: { es: s } });

// ───────── Opening hours on Uber (per weekday, "12:00-16:00, 19:00-23:30"; empty = closed) ─────────
export const DAYS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
const UBER_DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
export type UberHours = string[]; // index 0 = Monday
export const ALL_DAY = "00:00-23:59";

/** The restaurant's hours (Horario). Until they are saved there: what was typed in this page before. */
export async function getUberHours(): Promise<UberHours> {
  const shop = await getShopHours();
  if (shop) return shop.week.map((d) => uberPeriods(d).map((x) => `${x.start_time}-${x.end_time}`).join(", "));
  try {
    const v = JSON.parse((await getSetting("uber_hours")) ?? "null");
    if (Array.isArray(v) && v.length === 7) return v.map((x) => String(x ?? ""));
  } catch { /* fall through */ }
  return Array(7).fill(ALL_DAY);
}

/** "12:00-16:00, 19:00-23:30" → [[720, 960], [1140, 1410]]. Throws on bad input. 23:59 counts as end of day. */
export function parseHours(text: string, day = ""): [number, number][] {
  const out: [number, number][] = [];
  for (const part of text.split(/[,;]/).map((s) => s.trim()).filter(Boolean)) {
    const m = part.match(/^(\d{1,2})[:.]?(\d{2})?\s*(?:-|–|a)\s*(\d{1,2})[:.]?(\d{2})?$/);
    if (!m) throw new Error(`No entiendo el horario “${part}”${day ? ` (${day})` : ""}. Usa por ejemplo 12:00-16:00, 19:00-23:00.`);
    const a = Number(m[1]) * 60 + Number(m[2] ?? 0);
    let b = Number(m[3]) * 60 + Number(m[4] ?? 0);
    if (b === 23 * 60 + 59 || b === 0) b = 1440;
    if (a >= 1440 || b > 1440 || a >= b) throw new Error(`Horario no válido “${part}”${day ? ` (${day})` : ""}. Uber no acepta horarios que pasen de medianoche: divídelo en dos días.`);
    out.push([a, b]);
  }
  return out;
}

const hhmm = (m: number) => m >= 1440 ? "23:59" : `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Minutes of a weekday (1 = Monday) when a category is open for delivery. null = always. */
function openIntervals(s: CategorySchedule | undefined, day: number): [number, number][] | null {
  if (!s || s.mode === "always") return null;
  if (s.mode === "never") return [];
  const days = s.days.split(",").map(Number);
  const prev = day === 1 ? 7 : day - 1;
  if (s.from_minute <= s.to_minute) return days.includes(day) ? [[s.from_minute, s.to_minute]] : [];
  const out: [number, number][] = [];
  if (days.includes(prev)) out.push([0, s.to_minute]);
  if (days.includes(day)) out.push([s.from_minute, 1440]);
  return out;
}
const inside = (iv: [number, number][], m: number) => iv.some(([a, b]) => m >= a && m < b);

// ───────── Build the payload ─────────
type Row = { id: string; name: string; description: string | null; image_url: string | null; price: number; available: number };
export type UberMenuPreview = {
  payload: Record<string, unknown>;
  summary: { menus: { title: string; hours: string; categories: number }[]; categories: number; items: number; options: number; groups: number; scale: number; photos: number };
};

export async function buildUberMenu(opts: { origin: string; photos: boolean; onlyWeb?: boolean; scale?: number }): Promise<UberMenuPreview> {
  const { delivery: menuId } = await getMenuRoles();
  if (!menuId) throw new Error("Elige primero la lista de precios de Delivery en Menú.");
  const scale = opts.scale ?? await detectPriceScale();
  const hours = await getUberHours();
  const open = hours.map((h, i) => parseHours(h, DAYS[i]));

  const [categories, products, cats, links, groups, options] = await Promise.all([
    q<{ id: string; name: string; description: string | null }>("SELECT id, name, description FROM categories WHERE active=1 ORDER BY sort_index, name"),
    q<Row>(`SELECT p.id, p.name, p.description, p.image_url, pp.price, pp.available FROM products p
      JOIN product_prices pp ON pp.product_id=p.id AND pp.menu_id=?
      WHERE p.active=1 ORDER BY p.sort_index, p.name`, [menuId]),
    q<{ product_id: string; category_id: string }>("SELECT product_id, category_id FROM product_categories"),
    q<{ product_id: string; group_id: string }>("SELECT product_id, group_id FROM product_modifier_groups ORDER BY sort_index"),
    q<{ id: string; name: string; min_select: number; max_select: number | null }>("SELECT id, name, min_select, max_select FROM modifier_groups WHERE active=1"),
    q<{ id: string; group_id: string; name: string; max_qty: number; price: number }>(`
      SELECT o.id, o.group_id, o.name, o.max_qty, COALESCE(op.price, 0) AS price
      FROM modifier_options o LEFT JOIN modifier_option_prices op ON op.option_id=o.id AND op.menu_id=?
      WHERE o.active=1 AND (op.available IS NULL OR op.available=1) ORDER BY o.sort_index, o.name`, [menuId]),
  ]);
  const schedules = await getSchedules();
  // By default every dish priced in the Delivery menu goes to Uber, also from categories hidden on the website
  // ("never" for delivery). With onlyWeb, Uber gets exactly what the website shows.
  const sched = (catId: string) => {
    const s = schedules.get(`${catId}:delivery`);
    return s?.mode === "never" && !opts.onlyWeb ? undefined : s;
  };
  const productById = new Map(products.map((p) => [p.id, p]));

  // Categories shown on delivery, with their dishes
  const shown = categories
    .filter((c) => sched(c.id)?.mode !== "never")
    .map((c) => ({ ...c, items: cats.filter((x) => x.category_id === c.id && productById.has(x.product_id)).map((x) => x.product_id) }))
    .filter((c) => c.items.length);
  if (!shown.length) throw new Error("No hay platos con precio de Delivery para enviar.");
  // Keep the dishes in menu order inside each category
  const order = new Map(products.map((p, i) => [p.id, i]));
  for (const c of shown) c.items.sort((a, b) => order.get(a)! - order.get(b)!);

  // Choices actually used by the dishes we send
  const usedItems = new Set(shown.flatMap((c) => c.items));
  const optsByGroup = new Map<string, typeof options>();
  for (const o of options) optsByGroup.set(o.group_id, [...(optsByGroup.get(o.group_id) ?? []), o]);
  const groupById = new Map(groups.filter((g) => optsByGroup.get(g.id)?.length).map((g) => [g.id, g]));
  const groupsOf = (pid: string) => links.filter((l) => l.product_id === pid && groupById.has(l.group_id)).map((l) => l.group_id);
  const usedGroups = new Set([...usedItems].flatMap(groupsOf));

  const price = (clp: number) => Math.max(0, Math.round(clp)) * scale;
  const tax = { vat_rate_percentage: 19 }; // Chile: IVA 19 %, already included in the price
  let photos = 0;
  const image = (url: string | null) => {
    if (!opts.photos || !url) return undefined;
    const abs = url.startsWith("/") ? opts.origin + url : /^https:\/\//.test(url) ? url : null;
    if (abs) photos++;
    return abs ?? undefined;
  };

  const items: Record<string, unknown>[] = [...usedItems].map((id) => {
    const p = productById.get(id)!;
    const g = groupsOf(id);
    const img = image(p.image_url);
    return {
      id: p.id, external_data: p.id, title: t(p.name),
      ...(p.description?.trim() ? { description: t(p.description.trim().slice(0, 500)) } : {}),
      ...(img ? { image_url: img } : {}),
      price_info: { price: price(p.price), core_price: price(p.price) },
      // Turned off for Delivery in Menú = sold out on Uber (it comes back when switched on again)
      ...(p.available ? {} : { suspension_info: { suspension: { suspend_until: SOLD_OUT_UNTIL(), reason: "Agotado" } } }),
      tax_info: tax,
      ...(g.length ? { modifier_group_ids: { ids: g } } : {}),
    };
  });
  // Choices are items too on Uber; their id is the option id so orders can be matched back
  const optionItems = options.filter((o) => usedGroups.has(o.group_id)).map((o) => ({
    id: o.id, external_data: o.id, title: t(picanteText(o.name)),
    price_info: { price: price(o.price), core_price: price(o.price) },
    quantity_info: { quantity: { min_permitted: 0, max_permitted: Math.max(1, o.max_qty || 1) } },
    tax_info: tax,
  }));
  const modifierGroups = [...usedGroups].map((gid) => {
    const g = groupById.get(gid)!;
    const os = optsByGroup.get(gid)!;
    const possible = os.reduce((s, o) => s + Math.max(1, o.max_qty || 1), 0);
    const min = Math.min(Math.max(0, g.min_select || 0), possible);
    const max = Math.max(min, Math.min(g.max_select && g.max_select > 0 ? g.max_select : possible, possible));
    return {
      id: g.id, external_data: g.id, title: t(g.name), display_type: "expanded",
      quantity_info: { quantity: { min_permitted: min, max_permitted: max } },
      modifier_options: os.map((o) => ({ id: o.id, type: "ITEM" })),
    };
  });

  // Time slices: for each weekday cut the opening hours where any category schedule starts or ends,
  // and group slices that show the same categories into one Uber menu.
  type Slice = { cats: string[]; periods: Map<number, [number, number][]> };
  const slices = new Map<string, Slice>();
  for (let d = 1; d <= 7; d++) {
    const ivs = shown.map((c) => ({ id: c.id, iv: openIntervals(sched(c.id), d) }));
    const cuts = new Set<number>([0, 1440]);
    for (const [a, b] of open[d - 1]) { cuts.add(a); cuts.add(b); }
    for (const c of ivs) for (const [a, b] of c.iv ?? []) { cuts.add(a); cuts.add(b); }
    const points = [...cuts].sort((a, b) => a - b);
    for (let i = 0; i < points.length - 1; i++) {
      const [a, b] = [points[i], points[i + 1]];
      if (!inside(open[d - 1], a)) continue;
      const ids = ivs.filter((c) => c.iv === null || inside(c.iv, a)).map((c) => c.id);
      if (!ids.length) continue;
      const key = ids.join(",");
      const s = slices.get(key) ?? { cats: ids, periods: new Map() };
      const day = s.periods.get(d) ?? [];
      const last = day[day.length - 1];
      if (last && last[1] === a) last[1] = b; else day.push([a, b]);
      s.periods.set(d, day);
      slices.set(key, s);
    }
  }
  if (!slices.size) throw new Error("Con este horario el local quedaría cerrado toda la semana en Uber. Revisa el horario.");
  // The menu open the most hours is the main "Carta"; the others are named by what they add or leave out
  const minutes = (s: Slice) => [...s.periods.values()].flat().reduce((n, [a, b]) => n + b - a, 0);
  const ranked = [...slices.values()].sort((x, y) => minutes(y) - minutes(x));
  const catName = new Map(shown.map((c) => [c.id, c.name]));
  const describeHours = (s: Slice) => [...s.periods.entries()].map(([d, ps]) => `${DAYS[d - 1].slice(0, 3)} ${ps.map(([a, b]) => `${hhmm(a)}–${hhmm(b)}`).join(", ")}`).join(" · ");
  const menus = ranked.map((s, i) => {
    const extra = s.cats.filter((c) => !ranked[0].cats.includes(c)).map((c) => catName.get(c)!);
    const missing = ranked[0].cats.filter((c) => !s.cats.includes(c)).map((c) => catName.get(c)!);
    const list = (xs: string[]) => xs.slice(0, 2).join(", ") + (xs.length > 2 ? "…" : "");
    const title = i === 0 ? "Carta" : [extra.length ? `+ ${list(extra)}` : "", missing.length ? `sin ${list(missing)}` : ""].filter(Boolean).join(", ").replace(/^/, "Carta ");
    return {
      id: "menu-" + createHash("sha1").update(s.cats.join(",")).digest("hex").slice(0, 12),
      title: t(title.slice(0, 120)),
      service_availability: [...s.periods.entries()].map(([d, ps]) => ({
        day_of_week: UBER_DAYS[d - 1], time_periods: ps.map(([a, b]) => ({ start_time: hhmm(a), end_time: hhmm(b) })),
      })),
      category_ids: s.cats,
      _hours: describeHours(s),
    };
  });

  const payload = {
    menus: menus.map((m) => ({ id: m.id, title: m.title, service_availability: m.service_availability, category_ids: m.category_ids })),
    categories: shown.map((c) => ({ id: c.id, title: t(c.name), entities: c.items.map((id) => ({ id, type: "ITEM" })) })),
    items: [...items, ...optionItems],
    modifier_groups: modifierGroups,
  };
  return {
    payload,
    summary: {
      menus: menus.map((m) => ({ title: m.title.translations.es, hours: m._hours, categories: m.category_ids.length })),
      categories: shown.length, items: items.length, options: optionItems.length, groups: modifierGroups.length, scale, photos,
    },
  };
}

// ───────── Single dishes: price and sold out (POST /v2/eats/stores/{id}/menus/items/{item}) ─────────
const SOLD_OUT_UNTIL = () => Math.floor(Date.now() / 1000) + 365 * 86400;

/** Sends the Delivery price and availability of these dishes to Uber. Returns how many Uber updated. */
export async function pushUberItems(productIds: string[]) {
  const cfg = await getUberConfig();
  if (!cfg.storeId || !cfg.clientId || !productIds.length) return 0;
  const { delivery: menuId } = await getMenuRoles();
  if (!menuId) return 0;
  const scale = await detectPriceScale();
  const rows = await q<{ id: string; price: number; available: number }>(
    "SELECT product_id AS id, price, available FROM product_prices WHERE menu_id=? AND product_id IN (?)", [menuId, productIds]);
  let done = 0;
  for (const r of rows) {
    await setUberItem(cfg.storeId, r.id, { price: Math.round(r.price) * scale, soldOut: !r.available });
    done++;
  }
  return done;
}

export async function setUberItem(storeId: string, itemId: string, o: { price?: number; soldOut: boolean }) {
  await uberFetch(`/v2/eats/stores/${encodeURIComponent(storeId)}/menus/items/${encodeURIComponent(itemId)}`, {
    method: "POST",
    body: JSON.stringify({
      ...(o.price != null ? { price_info: { price: o.price, core_price: o.price } } : {}),
      suspension_info: { suspension: o.soldOut ? { suspend_until: SOLD_OUT_UNTIL(), reason: "Agotado" } : null },
    }),
  });
}

// ───────── Upload and read back ─────────
export async function uploadUberMenu(opts: { origin: string; photos: boolean; onlyWeb?: boolean; storeId?: string; reason?: string }) {
  const cfg = await getUberConfig();
  if (opts.storeId) cfg.storeId = opts.storeId;
  if (!cfg.storeId) throw new Error("Primero vincula tu local de Uber Eats (más arriba).");
  const built = await buildUberMenu(opts);
  try {
    await uberFetch(`/v2/eats/stores/${encodeURIComponent(cfg.storeId)}/menus`, { method: "PUT", body: JSON.stringify(built.payload) });
  } catch (e) {
    const message = (e as Error).message;
    await setSetting("uber_menu_last", JSON.stringify({ at: new Date().toISOString(), ok: false, message }));
    if (/scope|forbidden|403/i.test(message)) throw new Error(`${message} — Tu app de Uber necesita el permiso “eats.store” (Menu API). Revísalo en el panel de Uber.`);
    if (opts.photos && /image/i.test(message)) throw new Error(`${message} — Uber rechazó una foto. Prueba enviar sin fotos.`);
    throw e;
  }
  const s = built.summary;
  // A change of hours sends the menu again with the same choices (lib/hours.ts)
  await setSetting("uber_menu_opts", JSON.stringify({ storeId: cfg.storeId, photos: opts.photos, onlyWeb: !!opts.onlyWeb }));
  await setSetting("uber_menu_last", JSON.stringify({ at: new Date().toISOString(), ok: true, message: `${s.items} platos, ${s.categories} categorías, ${s.options} opciones, ${s.menus.length} horario(s)${opts.reason ? ` (${opts.reason})` : ""}` }));
  return built.summary;
}

type UberMoneyItem = { id: string; title?: Text; price_info?: { price?: number } };
/** Reads the menu Uber has now and compares a few prices with ours. */
export async function readUberMenu() {
  const cfg = await getUberConfig();
  if (!cfg.storeId) throw new Error("Primero vincula tu local de Uber Eats.");
  const data = await (await uberFetch(`/v2/eats/stores/${encodeURIComponent(cfg.storeId)}/menus`)).json() as
    { menus?: unknown[]; categories?: unknown[]; items?: UberMoneyItem[]; modifier_groups?: unknown[] };
  const items = data.items ?? [];
  const ours = new Map((await q<{ id: string; name: string }>("SELECT id, name FROM products")).map((p) => [p.id, p.name]));
  const scale = await detectPriceScale();
  const sample = items.filter((i) => ours.has(i.id)).slice(0, 3).map((i) => ({
    name: i.title?.translations ? Object.values(i.title.translations)[0] : i.id, price: Math.round((i.price_info?.price ?? 0) / scale),
  }));
  return { menus: data.menus?.length ?? 0, categories: data.categories?.length ?? 0, items: items.length, matched: items.filter((i) => ours.has(i.id)).length, sample };
}
