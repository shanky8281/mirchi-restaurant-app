"use client";

import { LogoSquare, ThemedImg } from "@/components/Logo";
import { useT } from "@/components/Lang";
import { DietIcons } from "@/components/DietIcons";
import { StoreNav } from "./StoreNav";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { PosMenu, PosProduct } from "@/lib/pos";
import type { WebStoreConfig, WebPayment } from "@/lib/webstore";
import { longDay } from "@/lib/reserva-rules";
import { toHHMM } from "@/lib/schedule";
import { clp } from "@/lib/money";
import { cleanGroupName, cleanOptionName } from "@/lib/modifiers";
import { ModifierDialog, type NewItem } from "@/components/ModifierDialog";
import { placeWebOrder, quoteWebDelivery } from "./actions";
import { myCards, removeMyCard } from "./customer-actions";
import type { SavedCard } from "@/lib/cards";
import type { Customer as Account } from "@/lib/customers";
import { cleanEmail } from "@/lib/email";
import { saveChat, savedChat, usePlaceChat } from "./chat-dock";
import { StoreHeader } from "./StoreHeader";
import { rememberOrderToken, saveCart, savedCart, type CartLine } from "./browser-store";
import { adEvent, savedSource } from "./ad-events";
import { PayLogin } from "./PayLogin";
import { CustomerChip, GoogleButton, useGoogleLogin } from "./GoogleLogin";

type Line = CartLine;
type Service = "pickup" | "delivery";
const CUSTOMER_KEY = "casaaji-customer-v1";
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

type Sister = { name: string; about: string; url: string; logo: string; logoLight: string };

export function WebStore({ menu, cfg, payments, brand, initialService, highlights, sister, googleClientId = null, account: initialAccount = null, openCart = false }: {
  menu: PosMenu; cfg: WebStoreConfig; payments: { key: WebPayment; label: string; hint: string }[]; brand: { name: string };
  initialService?: Service; highlights: { best: string[]; picks: string[] }; sister: Sister;
  /** Google sign-in for customers (set in Delivery → Tienda web). */
  googleClientId?: string | null; account?: Account | null;
  /** Came from the cart button of another page. */ openCart?: boolean;
}) {
  const tr = useT();
  const router = useRouter();
  const [account, setAccount] = useState<Account | null>(initialAccount);
  const login = useGoogleLogin(googleClientId, account, setAccount);
  const [cart, setCart] = useState<Line[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [service, setService] = useState<Service>(
    initialService === "pickup" && cfg.pickup ? "pickup" : initialService === "delivery" && cfg.delivery ? "delivery" : cfg.delivery ? "delivery" : "pickup");
  const [choosing, setChoosing] = useState<PosProduct | null>(null);
  const [sheet, setSheet] = useState<null | "cart" | "checkout">(null);
  const [search, setSearch] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  // The cart survives a page reload (saved in this browser only).
  useEffect(() => {
    // Dishes and choices that are no longer on the menu are left out (an old order can be ordered again)
    const options = new Set(Object.values(menu.groups).flatMap((g) => g.options.map((o) => o.id)));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reading browser storage after the first render
    setCart(savedCart().filter((l) => menu.products.some((p) => p.id === l.productId) && l.modifiers.every((m) => options.has(m.optionId))));
    setLoaded(true);
    if (openCart) { setSheet("cart"); window.history.replaceState(null, "", "/pedir"); }
  }, [menu, openCart]);
  useEffect(() => { if (loaded) saveCart(cart); }, [cart, loaded]);

  const productById = useMemo(() => new Map(menu.products.map((p) => [p.id, p])), [menu.products]);
  const optionById = useMemo(() => {
    const m = new Map<string, { name: string; price: number; group: string }>();
    for (const g of Object.values(menu.groups)) for (const o of g.options) m.set(o.id, { name: o.name, price: o.price, group: g.name });
    return m;
  }, [menu.groups]);
  const lineTotal = (l: Line) => l.quantity * ((productById.get(l.productId)?.price ?? 0) + l.modifiers.reduce((s, m) => s + (optionById.get(m.optionId)?.price ?? 0) * m.quantity, 0));
  const subtotal = cart.reduce((s, l) => s + lineTotal(l), 0);
  const count = cart.reduce((s, l) => s + l.quantity, 0);
  usePlaceChat({ raised: count > 0 && !sheet, covered: !!sheet || !!choosing });
  // With Uber Direct the delivery price depends on the address, so it is only known at checkout
  const fee = service === "delivery" ? (cfg.feeFromUber ? null : cfg.deliveryFee) : 0;

  const show = (t: string) => { setToast(t); setTimeout(() => setToast((x) => (x === t ? null : x)), 2000); };
  const add = (item: NewItem) => {
    setCart((c) => {
      const same = !item.modifiers.length && !item.comment ? c.find((l) => l.productId === item.productId && !l.modifiers.length && !l.comment) : null;
      if (same) return c.map((l) => (l === same ? { ...l, quantity: l.quantity + item.quantity } : l));
      return [...c, { ...item, key: `${Date.now()}-${Math.random()}` }];
    });
    adEvent({ name: "add", value: lineTotal({ ...item, key: "" }) });
    show(tr("{0} agregado", productById.get(item.productId)?.name ?? tr("Producto")));
  };
  const tap = (p: PosProduct) => {
    if (!cfg.open) return;
    if (p.groups.some((g) => menu.groups[g]?.options.length)) setChoosing(p);
    else add({ productId: p.id, quantity: 1, modifiers: [] });
  };

  const q = norm(search.trim());
  const visibleCats = menu.categories.map((c) => ({
    ...c, products: menu.products.filter((p) => p.category_id === c.id && (!q || norm(p.name).includes(q) || norm(p.description ?? "").includes(q))),
  })).filter((c) => c.products.length);
  // Uber Eats-style top sections (hidden while searching)
  const pick = (ids: string[]) => ids.map((id) => productById.get(id)).filter((p): p is PosProduct => !!p);
  const featured = q ? [] : [
    { id: "mas-vendidos", name: tr("Más vendidos"), products: pick(highlights.best) },
    { id: "recomendados", name: tr("Recomendados para ti"), products: pick(highlights.picks) },
  ].filter((f) => f.products.length >= 2);
  const sections = [...featured.map((f) => ({ id: f.id, name: f.name })), ...visibleCats.map((c) => ({ id: c.id, name: c.name })),
    ...(q ? [] : [{ id: "grupo", name: tr("Del mismo grupo") }])];

  return (
    <div data-public className="-m-4 min-h-screen bg-page pb-28">
      <StoreHeader store />
      {login.error && <p role="alert" className="mx-auto max-w-6xl px-4 pb-3 text-sm text-red-700">{tr(login.error)}</p>}

      <StoreNav sections={sections} search={search} setSearch={setSearch} open={cfg.open} message={cfg.message} onCart={() => setSheet("cart")} />

      <div id="productos" className="mx-auto max-w-6xl space-y-14 px-4 py-10">
        {!cfg.open && <p className="rounded-2xl border border-red-200 bg-red-50 p-4 text-center text-sm text-red-800">{cfg.opens
          ? tr("Ahora estamos cerrados. Abrimos {0} a las {1}. Puedes ver la carta igual.", cfg.opens.inDays === 0 ? tr("hoy") : cfg.opens.inDays === 1 ? tr("mañana") : longDay(cfg.opens.day, tr.locale), toHHMM(cfg.opens.minute))
          : tr("Ahora no estamos recibiendo pedidos por la web. Puedes ver la carta igual.")}</p>}
        {featured.map((f) => (
          <section key={f.id} id={`s-${f.id}`}>
            <h2 className="display mb-5 text-4xl leading-[1.08] text-stone-900 sm:text-5xl">{f.name}</h2>
            <ul className="-mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:grid sm:grid-cols-3 sm:overflow-visible lg:grid-cols-5 [&::-webkit-scrollbar]:hidden">
              {f.products.map((p, i) => (
                <li key={p.id} className="w-[44%] shrink-0 snap-start sm:w-auto">
                  <PhotoCard p={p} open={cfg.open} onTap={() => tap(p)} badge={f.id === "mas-vendidos" ? tr("#{0} más pedido", i + 1) : undefined}
                    inCart={cart.filter((l) => l.productId === p.id).reduce((n, l) => n + l.quantity, 0)} />
                </li>
              ))}
            </ul>
          </section>
        ))}
        {visibleCats.map((c) => (
          <section key={c.id} id={`s-${c.id}`}>
            <h2 className="display mb-5 text-4xl leading-[1.08] text-stone-900 sm:text-5xl">{c.name}</h2>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {c.products.map((p) => {
                const inCart = cart.filter((l) => l.productId === p.id).reduce((s, l) => s + l.quantity, 0);
                return (
                  <li key={p.id}>
                    <button onClick={() => tap(p)} disabled={!cfg.open}
                      className={`flex h-full w-full flex-col rounded-2xl border bg-card p-4 text-left transition-colors hover:border-brand disabled:cursor-default ${inCart ? "border-brand" : "border-stone-200"}`}>
                      <span className="block text-[17px] font-semibold leading-snug text-stone-900">{p.name}</span>
                      {p.description && <span className="mt-1 line-clamp-3 text-sm text-stone-500">{p.description}</span>}
                      {/* Price bottom left, photo bottom right: same place on every card */}
                      <span className="mt-auto flex items-end gap-3 pt-3">
                        <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                          <DietIcons diet={p.diet} />
                          <span className="text-lg font-semibold text-brand">{clp(p.price)}</span>
                          {inCart > 0 && <span className="self-start rounded-full bg-brand px-2 py-0.5 text-xs font-bold text-black">{tr("{0} en el carro", inCart)}</span>}
                        </span>
                        {p.image_url
                          ? (
                            <span className="relative h-28 w-28 shrink-0">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={p.image_url} alt="" loading="lazy" className="h-28 w-28 rounded-xl object-cover" />
                              {cfg.open && <span aria-hidden className="absolute bottom-0 right-0 grid h-9 w-9 place-items-center rounded-tl-xl rounded-br-xl bg-brand text-xl text-black">+</span>}
                            </span>
                          )
                          : cfg.open && <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand text-xl text-black">+</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {visibleCats.length === 0 && <p className="py-10 text-center text-stone-500">{q ? tr("Ningún plato coincide con la búsqueda.") : tr("No hay productos disponibles en este horario.")}</p>}
        {!q && <SisterBand sister={sister} brand={brand.name} />}
      </div>

      {/* Cart bar */}
      {count > 0 && !sheet && (
        <div className="fixed inset-x-0 bottom-0 z-30 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button onClick={() => setSheet("cart")} className="mx-auto btn btn-main flex w-full max-w-xl justify-between px-5 py-4 text-sm shadow-xl">
            <span className="grid h-7 min-w-7 place-items-center rounded-full bg-black/20 px-2 text-sm">{count}</span>
            <span>{tr("Ver mi pedido")}</span>
            <span>{clp(subtotal)}</span>
          </button>
        </div>
      )}

      {choosing && (
        <ModifierDialog product={choosing} menu={menu} onClose={() => setChoosing(null)}
          noteLabel={tr("Comentario")} notePlaceholder={tr("Ej: sin cilantro")} addLabel={tr("Agregar al pedido")}
          onAdd={(item) => { add(item); setChoosing(null); }} />
      )}

      {sheet && (
        <Sheet onClose={() => setSheet(null)} title={sheet === "cart" ? tr("Tu pedido") : tr("Datos para tu pedido")} onBack={sheet === "checkout" ? () => setSheet("cart") : undefined}>
          {sheet === "cart" ? (
            <CartView cart={cart} setCart={setCart} productById={productById} optionById={optionById} lineTotal={lineTotal}
              subtotal={subtotal} fee={fee} service={service} cfg={cfg} onNext={() => { adEvent({ name: "checkout", value: subtotal }); setSheet("checkout"); }} />
          ) : (
            <Checkout loginError={login.error} account={account} googleClientId={googleClientId} onSignOut={login.signOut} cfg={cfg} payments={payments} service={service} setService={setService} subtotal={subtotal} baseFee={fee} cart={cart}
              onDone={(token, payUrl) => {
                setCart([]); saveCart([]); rememberOrderToken(token);
                if (payUrl) window.location.href = payUrl; // Mercado Pago / Webpay / Getnet payment page
                else router.push(`/pedir/estado/${token}`);
              }} />
          )}
        </Sheet>
      )}

      {toast && !sheet && <div role="status" className="fixed inset-x-4 bottom-24 z-50 mx-auto w-fit rounded-xl bg-stone-900 px-4 py-3 text-sm font-medium text-page shadow-lg">{tr(toast)}</div>}
    </div>
  );
}

/** Uber Eats-style dish card: big square photo with a "+" button, then the name and price. */
function PhotoCard({ p, open, onTap, inCart, badge }: { p: PosProduct; open: boolean; onTap: () => void; inCart: number; badge?: string }) {
  const tr = useT();
  return (
    <button onClick={onTap} disabled={!open} className="group block w-full text-left disabled:cursor-default">
      <span className={`relative block aspect-square overflow-hidden rounded-2xl bg-page light:bg-stone-50 ${inCart ? "ring-2 ring-brand" : ""}`}>
        {p.image_url
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={p.image_url} alt="" loading="lazy" className="h-full w-full object-cover transition group-hover:scale-105" />
          : <LogoSquare className="h-full w-full object-contain p-6 transition group-hover:scale-105" />}
        {badge && <span className="absolute left-2 top-2 rounded-md bg-brand px-2 py-1 text-[11px] font-semibold text-black">{badge}</span>}
        {inCart > 0 && <span className="absolute right-2 top-2 rounded-full bg-card px-2 py-0.5 text-xs font-bold text-brand">{tr("{0} en el carro", inCart)}</span>}
        {open && <span aria-hidden className="absolute bottom-0 right-0 grid h-11 w-11 place-items-center rounded-tl-xl bg-brand text-2xl text-black">+</span>}
      </span>
      <span className="mt-3 line-clamp-2 font-semibold leading-snug text-stone-900">{p.name}</span>
      <span className="flex items-center gap-2"><span className="font-bold text-brand">{clp(p.price)}</span><DietIcons diet={p.diet} className="h-5 w-5" /></span>
    </button>
  );
}

/** Cross-promotion: the other restaurant of the same group. */
function SisterBand({ sister, brand }: { sister: Sister; brand: string }) {
  const tr = useT();
  return (
    <section id="s-grupo">
      <h2 className="display text-4xl leading-[1.08] text-stone-900 sm:text-5xl">{tr("Del mismo grupo")}</h2>
      <p className="mb-5 mt-2 text-stone-600">{tr("{0} y {1} somos del mismo grupo. ¿Se te antoja algo distinto?", brand, sister.name)}</p>
      <a href={sister.url} className="flex items-center gap-4 bg-card rounded-2xl p-5 transition-colors hover:bg-stone-100 sm:p-8">
        <ThemedImg dark={sister.logo} light={sister.logoLight} alt={sister.name} className="h-20 w-20 shrink-0 object-contain mix-blend-lighten light:mix-blend-normal sm:h-24 sm:w-24" />
        <span className="min-w-0 flex-1">
          <span className="display block text-3xl">{sister.name}</span>
          <span className="block text-stone-700">{tr(sister.about)}</span>
          <span className="mt-2 block text-sm font-semibold text-brand">{tr("Pide también en {0} →", sister.name)}</span>
        </span>
      </a>
    </section>
  );
}

function Sheet({ title, onClose, onBack, children }: { title: string; onClose: () => void; onBack?: () => void; children: React.ReactNode }) {
  const tr = useT();
  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = ""; };
  }, []);
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/70 sm:items-center sm:p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={tr(title)} className="flex max-h-[95dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl bg-card shadow-2xl sm:rounded-3xl">
        <header className="flex items-center gap-2 border-b border-stone-100 px-4 py-3">
          {onBack && <button onClick={onBack} aria-label={tr("Volver")} className="grid h-10 w-10 place-items-center rounded-full text-xl text-stone-600 hover:bg-stone-100">←</button>}
          <h2 className="display flex-1 text-2xl text-stone-900">{tr(title)}</h2>
          <button onClick={onClose} aria-label={tr("Cerrar")} className="grid h-10 w-10 place-items-center rounded-full bg-stone-100 text-stone-600">✕</button>
        </header>
        {children}
      </div>
    </div>
  );
}

function Totals({ subtotal, fee, service, uber = false, discount = 0 }: { discount?: number; subtotal: number; fee: number | null; service: Service; uber?: boolean }) {
  const tr = useT();
  return (
    <dl className="space-y-1 text-sm">
      <div className="flex justify-between text-stone-600"><dt>{tr("Subtotal")}</dt><dd>{clp(subtotal)}</dd></div>
      {service === "delivery" && <div className="flex justify-between text-stone-600"><dt>{uber ? tr("Uber Delivery") : tr("Despacho")}</dt><dd>{fee == null ? tr("Según tu dirección") : fee ? clp(fee) : tr("Gratis")}</dd></div>}
      {discount > 0 && <div className="flex justify-between font-semibold text-emerald-700"><dt>{tr("Descuento tarjeta guardada")}</dt><dd>−{clp(discount)}</dd></div>}
      <div className="flex justify-between pt-1 text-lg font-bold text-stone-900"><dt>{tr("Total")}</dt><dd>{clp(subtotal + (fee ?? 0) - discount)}</dd></div>
    </dl>
  );
}

function CartView({ cart, setCart, productById, optionById, lineTotal, subtotal, fee, service, cfg, onNext }: {
  cart: Line[]; setCart: React.Dispatch<React.SetStateAction<Line[]>>;
  productById: Map<string, PosProduct>; optionById: Map<string, { name: string; price: number; group: string }>;
  lineTotal: (l: Line) => number; subtotal: number; fee: number | null; service: Service; cfg: WebStoreConfig; onNext: () => void;
}) {
  const tr = useT();
  const setQty = (key: string, qty: number) => setCart((c) => (qty <= 0 ? c.filter((l) => l.key !== key) : c.map((l) => (l.key === key ? { ...l, quantity: qty } : l))));
  const short = cfg.minOrder > subtotal ? cfg.minOrder - subtotal : 0;
  return (
    <>
      <ul className="flex-1 divide-y divide-stone-100 overflow-y-auto px-4">
        {cart.map((l) => {
          const p = productById.get(l.productId);
          const groups = new Map<string, string[]>();
          for (const m of l.modifiers) {
            const o = optionById.get(m.optionId);
            if (!o) continue;
            const g = cleanGroupName(o.group);
            groups.set(g, [...(groups.get(g) ?? []), `${m.quantity > 1 ? `${m.quantity}× ` : ""}${cleanOptionName(o.name)}`]);
          }
          return (
            <li key={l.key} className="flex gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-stone-900">{p?.name}</p>
                {[...groups].map(([g, items]) => <p key={g} className="text-xs text-stone-500"><span className="font-semibold text-stone-700">{g}:</span> {items.join(", ")}</p>)}
                {l.comment && <p className="text-xs italic text-stone-500">“{l.comment}”</p>}
                <p className="mt-1 text-sm font-bold text-stone-900">{clp(lineTotal(l))}</p>
              </div>
              <div className="flex h-10 items-center gap-1 self-center rounded-xl bg-stone-100 p-1">
                <button onClick={() => setQty(l.key, l.quantity - 1)} aria-label={tr("Quitar uno")} className="h-8 w-8 rounded-lg bg-card font-bold shadow-sm">{l.quantity === 1 ? "🗑" : "−"}</button>
                <span className="w-6 text-center font-bold">{l.quantity}</span>
                <button onClick={() => setQty(l.key, l.quantity + 1)} aria-label={tr("Agregar uno")} className="h-8 w-8 rounded-lg bg-card font-bold shadow-sm">+</button>
              </div>
            </li>
          );
        })}
        {cart.length === 0 && <li className="py-10 text-center text-stone-500">{tr("Tu pedido está vacío.")}</li>}
      </ul>
      <footer className="space-y-3 border-t border-stone-100 px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <Totals subtotal={subtotal} fee={fee} service={service} uber={cfg.courier} />
        {short > 0 && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{tr("El pedido mínimo es {0}. Te faltan {1}.", clp(cfg.minOrder), clp(short))}</p>}
        <button disabled={!cart.length || short > 0} onClick={onNext} className="btn btn-main w-full py-4 disabled:bg-stone-200 disabled:text-stone-500">{tr("Continuar")}</button>
      </footer>
    </>
  );
}

type Customer = { name: string; phone: string; /** Written on the payment step by customers without Google. */ email: string; address: string; comuna: string; addressNote: string };
type Quote = { key: string; fee?: number; eta?: number | null; error?: string; loading?: boolean };

function Checkout({ loginError, account, googleClientId, onSignOut, cfg, payments, service, setService, subtotal, baseFee, cart, onDone }: {
  loginError: string | null; account: Account | null; googleClientId: string | null; onSignOut: () => void;
  cfg: WebStoreConfig; payments: { key: WebPayment; label: string; hint: string }[]; service: Service; setService: (s: Service) => void;
  subtotal: number; baseFee: number | null; cart: Line[]; onDone: (token: string, payUrl?: string) => void;
}) {
  const tr = useT();
  const [c, setC] = useState<Customer>(() => {
    try { return { name: "", phone: "", email: "", address: "", comuna: "", addressNote: "", ...JSON.parse(localStorage.getItem(CUSTOMER_KEY) ?? "{}") }; }
    catch { return { name: "", phone: "", email: "", address: "", comuna: "", addressNote: "" }; }
  });
  // Signed in with Google: fill in what we know about the customer (only fields still empty)
  useEffect(() => {
    if (!account) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the account arrives after Google answers
    setC((x) => ({
      email: x.email,
      name: x.name || account.name,
      phone: x.phone || account.phone,
      address: x.address || account.address?.street || "",
      comuna: x.comuna || account.address?.locality || "",
      addressNote: x.addressNote || account.address?.extra || "",
    }));
  }, [account]);
  // Uber Direct: price and time for this address, asked a moment after the customer stops typing
  const needsQuote = cfg.courier && service === "delivery";
  const quoteKey = `${c.address.trim()}|${c.comuna.trim()}`;
  const [quote, setQuote] = useState<Quote | null>(null);
  useEffect(() => {
    if (!needsQuote || c.address.trim().length < 5 || c.comuna.trim().length < 3) return;
    const t = setTimeout(async () => {
      setQuote({ key: quoteKey, loading: true });
      const r = await quoteWebDelivery({ address: c.address, comuna: c.comuna, phone: c.phone });
      setQuote((q) => (q && q.key !== quoteKey ? q : r.ok ? { key: quoteKey, fee: r.fee, eta: r.eta } : { key: quoteKey, error: r.error }));
    }, 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-quote only when the address changes
  }, [needsQuote, quoteKey]);
  const q = quote?.key === quoteKey ? quote : null;
  const fee = service !== "delivery" ? 0 : needsQuote && cfg.feeFromUber ? (q?.fee ?? null) : baseFee ?? cfg.deliveryFee;
  const quoteOk = !needsQuote || (q?.fee != null && !q.error);
  const [note, setNote] = useState("");
  // Delivery is always paid online; pickup can be paid online or at the counter.
  const allowed = payments.filter((p) => (p.key === "mercadopago" ? cfg.mercadopago : p.key === "webpay" ? cfg.webpay : p.key === "online" ? cfg.getnet : service === "pickup" && cfg.payAtPickup));
  const [chosen, setPayment] = useState<WebPayment | null>(null);
  // Several online options: the customer chooses. With only one it comes already marked (paying at the counter is never assumed)
  const online = allowed.filter((p) => p.key !== "local");
  // Saved cards (signed-in customers): the last one used comes marked, so paying again is one tap
  const [cards, setCards] = useState<SavedCard[]>([]);
  const [cardId, setCardId] = useState<string | "new" | null>(null);
  const [rut, setRut] = useState("");
  const [canDiscount, setCanDiscount] = useState(false);
  const canSave = cfg.card && !!account && online.length > 0, accountId = account?.id;
  useEffect(() => {
    if (!canSave) return;
    let on = true;
    myCards().then((r) => { if (on) { setCards(r.cards); setCanDiscount(r.discount); } }).catch(() => {});
    return () => { on = false; };
  }, [canSave, accountId]);
  const shownCards = canSave ? cards : [];
  const card = !canSave ? null : cardId === "new" ? "new" as const : shownCards.find((x) => x.id === cardId) ?? (chosen ? null : shownCards[0] ?? null);
  const payment: WebPayment | undefined = card ? "card" : allowed.find((p) => p.key === chosen)?.key ?? (online.length > 1 || (canSave && online.length) ? undefined : (online[0] ?? allowed[0])?.key);
  const payOptions = useRef<HTMLFieldSetElement>(null);
  const [asking, setAsking] = useState(false);
  const [website, setWebsite] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const offer = canSave && canDiscount ? cfg.cardOffer : null;
  const discount = card && offer && subtotal >= offer.min ? Math.min(offer.amount, subtotal) : 0;
  const total = subtotal + (fee ?? 0) - discount;
  const saving = offer && (subtotal >= offer.min ? tr("Ahorras {0} en este pedido", clp(offer.amount)) : tr("Agrega {0} más y ahorras {1}", clp(offer.min - subtotal), clp(offer.amount)));
  const field = "w-full rounded-xl border border-stone-300 bg-card px-3.5 py-3 text-base text-stone-900 placeholder:text-stone-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30";
  const label = "mb-1.5 block text-sm font-semibold text-stone-700";

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!payment) {
      setError(allowed.length ? "Elige cómo pagar." : "No hay medios de pago disponibles para este pedido.");
      payOptions.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (!quoteOk) { setError(q?.error ?? tr("Espera a que calculemos el despacho a tu dirección.")); return; }
    // Getnet and Mercado Pago need an email: sign in (or write it) first
    if ((payment === "online" || payment === "mercadopago" || payment === "card") && !account?.email) { setAsking(true); return; }
    pay(account?.email ?? undefined);
  };
  const pay = (email?: string) => {
    if (!payment) return;
    start(async () => {
      const customer = account ? c : { ...c, email: email ?? c.email };
      setC(customer);
      localStorage.setItem(CUSTOMER_KEY, JSON.stringify(customer));
      const r = await placeWebOrder({
        service, name: c.name, phone: c.phone, email, chatId: savedChat(), address: c.address, comuna: c.comuna, addressNote: c.addressNote, note, payment, card: card === "new" ? { rut } : card ? { id: card.id } : undefined, website, from: savedSource(),
        shownDiscount: discount || undefined,
        shownFee: needsQuote && cfg.feeFromUber ? q?.fee : undefined,
        items: cart.map(({ productId, quantity, comment, modifiers }) => ({ productId, quantity, comment, modifiers })),
      });
      if (r.ok) { if (r.chatId) saveChat(r.chatId); onDone(r.token, r.payUrl); }
      else {
        setAsking(false);
        setError(r.error);
        if (r.noDiscount) setCanDiscount(false);
        if (r.fee != null) setQuote({ key: quoteKey, fee: r.fee, eta: q?.eta ?? null }); // Uber's price went up: show it
      }
    });
  };

  // Signed in with Google on that step: go on to the payment
  const signedEmail = cleanEmail(account?.email);
  useEffect(() => {
    if (asking && signedEmail) pay(signedEmail);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when Google answers
  }, [asking, signedEmail]);
  if (asking) return (
    <div className="overflow-y-auto px-4 py-6">
      <PayLogin gateway={payment === "mercadopago" ? tr("Mercado Pago") : tr("Getnet")} googleClientId={account ? null : googleClientId} initialEmail={c.email} pending={pending} error={loginError} onEmail={pay} />
      <button type="button" disabled={pending} onClick={() => setAsking(false)} className="mx-auto mt-4 block px-4 py-2 text-sm font-semibold text-stone-600 underline">{tr("Volver a mis datos")}</button>
    </div>
  );

  return (
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {googleClientId && (account
          ? <div className="flex items-center justify-between gap-2"><CustomerChip customer={account} onSignOut={onSignOut} />{account.email && <span className="truncate text-xs text-stone-500">{account.email}</span>}</div>
          : (
            <div className="rounded-2xl border border-stone-200 bg-stone-50 p-3 text-center">
              <p className="mb-2 text-sm text-stone-600">{cfg.cardOffer ? tr("Ingresa con un clic, guarda tu tarjeta y ahorra {0} en tu pedido desde {1}", clp(cfg.cardOffer.amount), clp(cfg.cardOffer.min)) : cfg.card ? tr("Ingresa con un clic para guardar tu tarjeta y pagar con un toque la próxima vez") : tr("Ingresa con un clic y no vuelvas a escribir tus datos")}</p>
              <div className="flex justify-center"><GoogleButton clientId={googleClientId} /></div>
              <p className="mt-2 text-xs text-stone-400">{tr("O sigue sin cuenta llenando los datos abajo.")}</p>
            </div>
          ))}
        {cfg.pickup && cfg.delivery && (
          <div className="grid grid-cols-2 gap-2">
            {(["delivery", "pickup"] as const).map((s) => (
              <button type="button" key={s} onClick={() => setService(s)}
                className={`rounded-xl border-2 px-3 py-3 text-left ${service === s ? "border-brand bg-brand/10 text-brand" : "border-stone-200"}`}>
                <span className="block font-semibold text-stone-900">{s === "delivery" ? tr("Delivery") : tr("Retiro en local")}</span>
                <span className="block text-xs text-stone-500">{s === "delivery" ? cfg.etaDelivery : cfg.etaPickup}</span>
              </button>
            ))}
          </div>
        )}
        {service === "pickup" && cfg.address && <p className="rounded-xl bg-stone-50 px-3 py-2 text-sm text-stone-600">{tr("Retira en:")}{" "}<b>{cfg.address}</b></p>}
        <div>
          <label htmlFor="wname" className={label}>{tr("Nombre")}</label>
          <input id="wname" required autoComplete="name" value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} className={field} />
        </div>
        <div>
          <label htmlFor="wphone" className={label}>{tr("Teléfono")}</label>
          <input id="wphone" required type="tel" autoComplete="tel" inputMode="tel" placeholder="+56 9 1234 5678" value={c.phone} onChange={(e) => setC({ ...c, phone: e.target.value })} className={field} />
        </div>
        {service === "delivery" && (
          <>
            <div>
              <label htmlFor="waddr" className={label}>{tr("Dirección de despacho")}</label>
              <input id="waddr" required autoComplete="street-address" placeholder={cfg.courier ? tr("Calle y número") : tr("Calle, número y comuna")} value={c.address} onChange={(e) => setC({ ...c, address: e.target.value })} className={field} />
            </div>
            {cfg.courier && (
              <div>
                <label htmlFor="wcomuna" className={label}>{tr("Comuna")}</label>
                <input id="wcomuna" required autoComplete="address-level2" placeholder={tr("Ej: Providencia")} value={c.comuna} onChange={(e) => setC({ ...c, comuna: e.target.value })} className={field} />
              </div>
            )}
            {needsQuote && (
              <p role="status" className={`rounded-xl px-3 py-2 text-sm ${q?.error ? "bg-red-50 text-red-700" : q?.fee != null ? "bg-emerald-50 text-emerald-800" : "bg-stone-50 text-stone-500"}`}>
                {q?.loading ? tr("Calculando despacho…")
                  : q?.error ? tr(q.error)
                  : q?.fee != null ? <>{tr("Despacho con Uber:")}{" "}<b>{q.fee ? clp(q.fee) : tr("gratis")}</b>{q.eta ? <>{" "}{tr("· llega en unos {0} min", q.eta)}</> : null}</>
                  : tr("Escribe tu dirección y comuna para calcular el despacho.")}
              </p>
            )}
            <div>
              <label htmlFor="wnote2" className={label}>{tr("Depto, block o indicaciones")}{" "}<span className="font-normal text-stone-400">{tr("(opcional)")}</span></label>
              <input id="wnote2" value={c.addressNote} onChange={(e) => setC({ ...c, addressNote: e.target.value })} className={field} />
            </div>
          </>
        )}
        <fieldset ref={payOptions}>
          <legend className={label}>{tr("¿Cómo pagas?")}</legend>
          <div className="grid gap-2">
            {shownCards.map((x) => (
              <div key={x.id} className={`flex items-center gap-1 rounded-xl border-2 pr-1 ${card === x ? "border-brand bg-brand/10" : "border-stone-200"}`}>
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 px-3 py-3">
                  <input type="radio" name="payment" value={`card:${x.id}`} checked={card === x} onChange={() => { setPayment(null); setCardId(x.id); }} className="h-4 w-4 accent-brand" />
                  <span className="min-w-0">
                    <span className="block font-medium text-stone-900">{x.brand} •••• {x.last4}</span>
                    <span className="block text-xs text-stone-500">{tr("Tu tarjeta guardada: paga con un toque")}</span>
                    {saving && <span className="mt-1 block text-xs font-bold text-emerald-700">{saving}</span>}
                  </span>
                </label>
                <button type="button" disabled={pending} onClick={() => start(async () => { const r = await removeMyCard(x.id); setCards(r.cards); setCanDiscount(r.discount); setCardId(null); })} aria-label={tr("Olvidar la tarjeta terminada en {0}", x.last4)} className="shrink-0 px-3 py-3 text-xs font-semibold text-stone-500 underline">{tr("Olvidar")}</button>
              </div>
            ))}
            {canSave && (
              <div className={`rounded-xl border-2 ${card === "new" ? "border-brand bg-brand/10" : "border-stone-200"}`}>
                <label className="flex cursor-pointer items-center gap-3 px-3 py-3">
                  <input type="radio" name="payment" value="card:new" checked={card === "new"} onChange={() => { setPayment(null); setCardId("new"); }} className="h-4 w-4 accent-brand" />
                  <span className="min-w-0">
                    <span className="block font-medium text-stone-900">{shownCards.length ? tr("Guardar otra tarjeta y pagar") : tr("Guardar mi tarjeta y pagar")}</span>
                    <span className="block text-xs text-stone-500">{tr("Crédito, débito o prepago con Getnet Click. La próxima vez pagas con un toque.")}</span>
                    {saving && <span className="mt-1 block text-xs font-bold text-emerald-700">{saving}</span>}
                    <span className="mt-1 block text-xs text-stone-600">🔒 {tr("Tu tarjeta no se guarda en este sitio: queda en la plataforma segura de Getnet (Santander).")}</span>
                  </span>
                </label>
                {card === "new" && (
                  <div className="px-3 pb-3">
                    <label htmlFor="wrut" className={label}>{tr("RUT del titular")}</label>
                    <input id="wrut" required autoComplete="off" placeholder="12.345.678-5" value={rut} onChange={(e) => setRut(e.target.value)} className={field} />
                    <p className="mt-2 text-xs text-stone-500">{tr("Suscribe tus tarjetas de crédito, débito o prepago. Paga seguro todo lo que necesitas con Getnet Click de Getnet.")}{" "}{tr("Escribes la tarjeta en la página de Getnet. Esta vez tu banco puede pedirte la clave. Nosotros solo vemos los últimos 4 números.")}</p>
                  </div>
                )}
              </div>
            )}
            {allowed.map((p) => (
              <label key={p.key} className={`flex cursor-pointer items-center gap-3 rounded-xl border-2 px-3 py-3 ${payment === p.key ? "border-brand bg-brand/10 text-brand" : "border-stone-200"}`}>
                <input type="radio" name="payment" value={p.key} checked={payment === p.key} onChange={() => { setPayment(p.key); setCardId(null); }} className="h-4 w-4 accent-brand" />
                <span className="min-w-0">
                  <span className="block font-medium text-stone-900">{tr(p.label)}</span>
                  <span className="block text-xs text-stone-500">{tr(p.hint)}</span>
                </span>
              </label>
            ))}
            {payment === "local" && (
              <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm font-semibold text-amber-900">
                {cfg.address ? tr("Tienes que venir a {0} a buscar tu pedido y pagarlo ahí. No lo llevamos a tu casa.", cfg.address) : tr("Tienes que venir al local a buscar tu pedido y pagarlo ahí. No lo llevamos a tu casa.")}
              </p>
            )}
            {service === "delivery" && <p className="text-xs text-stone-500">{tr("El delivery se paga online al hacer el pedido. No se puede pagar al repartidor.")}</p>}
          </div>
        </fieldset>
        <div>
          <label htmlFor="wnote" className={label}>{tr("Nota para el local")}{" "}<span className="font-normal text-stone-400">{tr("(opcional)")}</span></label>
          <textarea id="wnote" rows={2} value={note} onChange={(e) => setNote(e.target.value)} className={field} />
        </div>
        <input tabIndex={-1} autoComplete="off" aria-hidden className="hidden" name="website" value={website} onChange={(e) => setWebsite(e.target.value)} />
      </div>
      <footer className="space-y-3 border-t border-stone-100 px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <Totals subtotal={subtotal} fee={fee} service={service} uber={cfg.courier} discount={discount} />
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{tr(error)}</p>}
        <button type="submit" disabled={pending || (needsQuote && !quoteOk)} className="btn btn-main w-full py-4 disabled:opacity-60">
          {pending ? tr("Enviando…") : card && card !== "new" ? tr("Pagar {0} con •••• {1}", clp(total), card.last4) : payment !== "local" && allowed.length ? tr("Ir a pagar · {0}", clp(total)) : payment === "local" ? tr("Pedir y pagar {0} en el local", clp(total)) : tr("Enviar pedido · {0}", clp(total))}
        </button>
      </footer>
    </form>
  );
}
