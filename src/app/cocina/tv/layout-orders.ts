/** Places the orders on the kitchen TV: long ones are split into boxes side by side so everything fits the screen. */

/** Heights in pixels, in the order they are shown. */
export type OrderSize = { rounds: number[][] };
export type Sizes = { /** Header, button and padding of the outer box */ frame: number; /** Time bar of a small box */ bar: number; /** Between small boxes */ inner: number; /** Between orders */ gap: number };
/** Part of a round: dishes [from, to) */
export type Piece = { round: number; from: number; to: number };
export type Placed = { x: number; y: number; span: number; height: number; columns: Piece[][] };

/** Fills columns of at most `cap` from top to bottom. */
function fill(o: OrderSize, cap: number, s: Sizes): { columns: Piece[][]; height: number } {
  const columns: Piece[][] = [[]];
  let used = 0, height = 0;
  o.rounds.forEach((dishes, round) => {
    let piece: Piece | null = null;
    dishes.forEach((h, i) => {
      const open = piece ? 0 : s.bar + (used ? s.inner : 0);
      if (used && used + open + h > cap) { columns.push([]); used = 0; piece = null; }
      if (!piece) {
        used += s.bar + (used ? s.inner : 0);
        piece = { round, from: i, to: i };
        columns[columns.length - 1].push(piece);
      }
      piece.to = i + 1;
      used += h;
      height = Math.max(height, used);
    });
  });
  return { columns, height };
}

/** The lowest box with at most `span` columns. */
function balance(o: OrderSize, span: number, s: Sizes) {
  let lo = 0, hi = fill(o, Infinity, s).height;
  while (hi - lo > 1) {
    const mid = (lo + hi) / 2;
    const r = fill(o, mid, s);
    if (r.columns.length <= span && r.height <= mid) hi = mid; else lo = mid;
  }
  return fill(o, hi, s);
}

/** Oldest order first, each in the highest free place. `fits` is false when something ends below the screen. */
export function placeOrders(orders: OrderSize[], columns: number, screen: number, s: Sizes): { placed: Placed[]; fits: boolean } {
  const free = Array<number>(columns).fill(0);
  let fits = true;
  const spot = (span: number) => {
    let best = { x: 0, y: Infinity };
    for (let x = 0; x + span <= columns; x++) {
      const y = Math.max(...free.slice(x, x + span));
      if (y < best.y) best = { x, y };
    }
    return best;
  };
  const placed = orders.map((o) => {
    let choice: Placed | null = null;
    for (let span = 1; span <= columns; span++) {
      const b = balance(o, span, s);
      if (b.columns.length < span) break; // no more dishes to spread
      const at = spot(span), height = b.height + s.frame;
      if (at.y + height <= screen) { choice = { ...at, span, height, columns: b.columns }; break; }
      // Nothing fits: the shape that ends highest
      if (!choice || at.y + height < choice.y + choice.height) choice = { ...at, span, height, columns: b.columns };
    }
    const c = choice!;
    if (c.y + c.height > screen) fits = false;
    for (let x = c.x; x < c.x + c.span; x++) free[x] = c.y + c.height + s.gap;
    return c;
  });
  return { placed, fits };
}
