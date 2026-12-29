import "server-only";
import { q } from "./pos";
import { chileYmd, chileHour } from "./time";
import { channelName } from "./channels";
import { SISTER } from "./brand";
import { sisterNet } from "./cuenta-status";
import { soldAtSister } from "./sister";

export type Report = {
  /** Bills with dishes of both restaurants. theirs = their dishes charged here; ours = our dishes charged there. */
  shared: { theirs: number; theirsCount: number; ours: number; oursCount: number };
  sales: number; count: number; avg: number; tips: number; discounts: number; guests: number;
  voided: { count: number; amount: number };
  byDay: { day: string; sales: number; count: number }[];
  byHour: { hour: number; sales: number; count: number }[];
  byKind: { label: string; sales: number; count: number }[];
  byMethod: { method: string; amount: number; tips: number; count: number }[];
  products: { name: string; category: string; qty: number; amount: number }[];
  categories: { name: string; qty: number; amount: number }[];
  /** Uber Direct couriers for web orders: what customers paid for delivery vs what Uber charges the restaurant. */
  uber: {
    trips: number; charged: number; paid: number; pending: number; canceled: number;
    orders: { code: string; at: Date; status: string; charged: number; paid: number | null }[];
  };
};

/**
 * Sales report for cuentas closed in [from, to). Amounts in CLP; sales = items − discounts (tips apart).
 * Sales are this restaurant's dishes only, also when charged on the other restaurant's bills. Payments and tips are what was charged here.
 */
export async function buildReport(from: Date, to: Date): Promise<Report> {
  const tabs = await q<{ id: string; status: string; service: string; channel: string | null; has_table: number; guests: number; closed_at: Date; subtotal: number; sister: number; discounts: number }>(`
    SELECT t.id, t.status, t.service, t.channel, t.guests, t.closed_at,
      EXISTS (SELECT 1 FROM tab_tables tt WHERE tt.tab_id=t.id) AS has_table,
      (SELECT COALESCE(SUM(i.quantity * (i.unit_price + COALESCE((SELECT SUM(m.unit_price*m.quantity) FROM tab_item_modifiers m WHERE m.tab_item_id=i.id),0))),0)
         FROM tab_items i WHERE i.tab_id=t.id AND i.voided_at IS NULL) AS subtotal,
      (SELECT COALESCE(SUM(i.quantity * (i.unit_price + COALESCE((SELECT SUM(m.unit_price*m.quantity) FROM tab_item_modifiers m WHERE m.tab_item_id=i.id),0))),0)
         FROM tab_items i WHERE i.tab_id=t.id AND i.voided_at IS NULL AND i.brand IS NOT NULL) AS sister,
      (SELECT COALESCE(SUM(d.amount),0) FROM tab_discounts d WHERE d.tab_id=t.id AND d.voided_at IS NULL) AS discounts
    FROM tabs t WHERE t.status IN ('closed','voided') AND t.closed_at >= ? AND t.closed_at < ?`, [from, to]);
  const closed = tabs.filter((t) => t.status === "closed").map((t) => {
    const subtotal = Number(t.subtotal), sister = Number(t.sister), all = Number(t.discounts);
    const theirs = sisterNet(subtotal, sister, all), discounts = all - (sister - theirs);
    return { ...t, theirs, discounts, total: subtotal - sister - discounts, own: sister === 0 || sister < subtotal };
  });
  const atSister = await soldAtSister(from, to);
  const voided = tabs.filter((t) => t.status === "voided");
  const ids = closed.map((t) => t.id);

  const [pays, items] = ids.length ? await Promise.all([
    q<{ method: string; amount: number; tips: number; n: number }>(`
      SELECT COALESCE(pm.name,'?') AS method, SUM(p.amount) AS amount, SUM(p.tip_amount) AS tips, COUNT(*) AS n
      FROM tab_payments p LEFT JOIN payment_methods pm ON pm.id=p.method_id WHERE p.voided_at IS NULL AND p.tab_id IN (?) GROUP BY method ORDER BY amount DESC`, [ids]),
    q<{ name: string; category: string | null; qty: number; amount: number }>(`
      SELECT i.name, (SELECT c.name FROM product_categories pc JOIN categories c ON c.id=pc.category_id WHERE pc.product_id=i.product_id ORDER BY c.sort_index LIMIT 1) AS category,
        SUM(i.quantity) AS qty, SUM(i.quantity * (i.unit_price + COALESCE((SELECT SUM(m.unit_price*m.quantity) FROM tab_item_modifiers m WHERE m.tab_item_id=i.id),0))) AS amount
      FROM tab_items i WHERE i.voided_at IS NULL AND i.brand IS NULL AND i.tab_id IN (?) GROUP BY i.name, category ORDER BY amount DESC`, [ids]),
  ]) : [[], []];

  const add = <K extends string | number>(m: Map<K, { sales: number; count: number }>, k: K, v: number) => {
    const e = m.get(k) ?? { sales: 0, count: 0 }; e.sales += v; e.count++; m.set(k, e);
  };
  const days = new Map<string, { sales: number; count: number }>(), hours = new Map<number, { sales: number; count: number }>(), kinds = new Map<string, { sales: number; count: number }>();
  const sold = closed.filter((t) => t.own); // bills with only the other restaurant's dishes are not a sale of ours
  for (const t of sold) {
    const d = new Date(t.closed_at);
    add(days, chileYmd(d), t.total);
    add(hours, chileHour(d), t.total);
    add(kinds, t.has_table ? "Mesa" : t.service === "delivery" ? `Delivery · ${channelName(t.channel)}` : t.channel ? `Para llevar · ${channelName(t.channel)}` : "Para llevar / mostrador", t.total);
  }
  for (const t of atSister.tabs) {
    const d = new Date(t.closed_at);
    add(days, chileYmd(d), t.total);
    add(hours, chileHour(d), t.total);
    add(kinds, `En cuentas de ${SISTER.name}`, t.total);
  }
  const ours = atSister.tabs.reduce((s, t) => s + t.total, 0);
  const sales = sold.reduce((s, t) => s + t.total, 0) + ours;
  const count = sold.length + atSister.tabs.length;
  const cats = new Map<string, { qty: number; amount: number }>();
  const byProduct = new Map<string, Report["products"][number]>();
  for (const i of [...items, ...atSister.products]) {
    const category = i.category ?? "Sin categoría", k = `${i.name}\n${category}`;
    const e = byProduct.get(k) ?? { name: i.name, category, qty: 0, amount: 0 };
    e.qty += Number(i.qty); e.amount += Number(i.amount); byProduct.set(k, e);
  }
  const products = [...byProduct.values()].sort((a, b) => b.amount - a.amount);
  for (const p of products) { const e = cats.get(p.category) ?? { qty: 0, amount: 0 }; e.qty += p.qty; e.amount += p.amount; cats.set(p.category, e); }

  // Uber Direct: every web order that booked a courier in the period (by order time)
  const trips = await q<{ code: string; opened_at: Date; courier_status: string | null; courier_fee: number | null; charged: number }>(`
    SELECT t.code, t.opened_at, t.courier_status, t.courier_fee,
      (SELECT COALESCE(SUM(i.quantity*i.unit_price),0) FROM tab_items i WHERE i.tab_id=t.id AND i.voided_at IS NULL AND i.product_id IS NULL
         AND i.name IN ('Uber Delivery','Despacho')) AS charged
    FROM tabs t WHERE t.courier_id IS NOT NULL AND t.opened_at >= ? AND t.opened_at < ? ORDER BY t.opened_at DESC`, [from, to]).catch(() => []);
  const done = (s: string | null) => ["delivered", "returned", "pickup_complete", "dropoff"].includes(s ?? "");
  const live = (s: string | null) => ["pending", "pickup", "requesting"].includes(s ?? "");
  const uber = {
    trips: trips.filter((t) => done(t.courier_status)).length,
    charged: trips.filter((t) => !["canceled", "failed"].includes(t.courier_status ?? "")).reduce((s, t) => s + Number(t.charged), 0),
    paid: trips.filter((t) => done(t.courier_status)).reduce((s, t) => s + Number(t.courier_fee ?? 0), 0),
    pending: trips.filter((t) => live(t.courier_status)).reduce((s, t) => s + Number(t.courier_fee ?? 0), 0),
    canceled: trips.filter((t) => t.courier_status === "canceled").length,
    orders: trips.map((t) => ({ code: t.code, at: t.opened_at, status: t.courier_status ?? "?", charged: Number(t.charged), paid: t.courier_fee == null ? null : Number(t.courier_fee) })),
  };

  return {
    uber,
    shared: { theirs: closed.reduce((s, t) => s + t.theirs, 0), theirsCount: closed.filter((t) => Number(t.sister) > 0).length, ours, oursCount: atSister.tabs.length },
    sales, count, avg: count ? Math.round(sales / count) : 0,
    tips: pays.reduce((s, p) => s + Number(p.tips), 0),
    discounts: closed.reduce((s, t) => s + t.discounts, 0) + atSister.tabs.reduce((s, t) => s + t.discount, 0),
    guests: closed.filter((t) => t.has_table).reduce((s, t) => s + (t.guests || 0), 0),
    voided: { count: voided.length, amount: voided.reduce((s, t) => s + Number(t.subtotal) - Number(t.discounts), 0) },
    byDay: [...days].map(([day, v]) => ({ day, ...v })).sort((a, b) => a.day.localeCompare(b.day)),
    byHour: [...hours].map(([hour, v]) => ({ hour, ...v })).sort((a, b) => a.hour - b.hour),
    byKind: [...kinds].map(([label, v]) => ({ label, ...v })).sort((a, b) => b.sales - a.sales),
    byMethod: pays.map((p) => ({ method: p.method, amount: Number(p.amount), tips: Number(p.tips), count: Number(p.n) })),
    products,
    categories: [...cats].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.amount - a.amount),
  };
}
