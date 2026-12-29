import "server-only";
import { BRAND } from "./brand";
import { db, getSetting, q } from "./pos";
import { HOURS_START, openState } from "./hours-rules";
import { getShopHours, uberLink } from "./hours";
import { getJustoConfig, justoSalesChannels, saveJustoSetting as save, setJustoChannel } from "./justo";
import { longestPause, SHOP_OFF, type ShopChannel, type ShopState } from "./shop-rules";

/**
 * One ON/OFF button for everything customers order from: the web store and its chatbot (they read SHOP_OFF, so they close
 * at once), and the delivery apps, which have to be told: Uber Eats and Rappi directly once they are connected with
 * production credentials, and until then through Justo (PedidosYa too).
 *
 * The delivery apps only allow a pause of some hours, so while the shop is off keepShopOff() renews it. It runs from the
 * staff screens, like the Justo readings. Tables, the counter and orders already taken go on as usual.
 */
const MIN = 60_000;
const DAY = 24 * 60;

type Saved = { at: number; by: string; channels: ShopChannel[]; /** Its turn is over at this moment even if it died half way. */ workingUntil?: number; /** Failed tries in a row. */ tries?: number };
const read = async (): Promise<Saved | null> => { const v = await getSetting("shop_state"); try { return v ? JSON.parse(v) as Saved : null; } catch { return null; } };

export async function getShop(): Promise<ShopState> {
  const [off, saved] = await Promise.all([getSetting(SHOP_OFF), read()]);
  return { on: off !== "1", since: saved?.at ?? null, by: saved?.by ?? null, channels: saved?.channels ?? [], working: (saved?.workingUntil ?? 0) > Date.now() };
}

async function attempt(name: string, on: boolean, work: () => Promise<ShopChannel>): Promise<ShopChannel> {
  try { return await work(); } catch (e) {
    console.error("[local]", name, on ? "abrir" : "pausar", (e as Error).message);
    return { name, state: "error", message: (e as Error).message.slice(0, 200) };
  }
}

/** Tells every delivery app of this restaurant. `before`: how each one was, so a pause that still lasts is not sent again. */
async function tellApps(on: boolean, before: ShopChannel[] = []): Promise<ShopChannel[]> {
  const out: ShopChannel[] = [];
  const lasts = (name: string) => before.find((c) => c.name === name && c.state === "paused" && (c.until ?? 0) - Date.now() > 3 * MIN);
  const direct = new Set<string>();

  if (await uberLink() === "production") {
    direct.add("ubereats");
    out.push((!on && lasts("Uber Eats")) || await attempt("Uber Eats", on, async () => {
      const { setStoreStatus } = await import("./uber");
      await setStoreStatus(on, DAY, "Local cerrado");
      return on ? { name: "Uber Eats", state: "open" } : { name: "Uber Eats", state: "paused", until: Date.now() + DAY * MIN };
    }));
  }
  const { getRappiConfig, setRappiStore } = await import("./rappi");
  const rappi = await getRappiConfig();
  if (rappi.env === "production" && rappi.clientId && rappi.clientSecret && rappi.storeId) {
    direct.add("rappi");
    out.push((!on && lasts("Rappi")) || await attempt("Rappi", on, async () => {
      await setRappiStore(on);
      return on ? { name: "Rappi", state: "open" } : { name: "Rappi", state: "paused", until: Date.now() + DAY * MIN };
    }));
  }

  const justo = await getJustoConfig();
  if (!justo.on) return out;
  let channels;
  try { channels = await justoSalesChannels(justo); }
  catch (e) { return [...out, { name: "Justo", state: "error", message: (e as Error).message.slice(0, 200) }]; }
  let sent = false;
  for (const c of channels) {
    if ((/uber/i.test(c.name) && direct.has("ubereats")) || (/rappi/i.test(c.name) && direct.has("rappi"))) continue;
    const old = lasts(c.name);
    if (on) {
      if (c.state === "suspended") out.push(await attempt(c.name, on, async () => { await setJustoChannel(justo, c.name, null); sent = true; return { name: c.name, state: "open" }; }));
      else out.push({ name: c.name, state: c.state === "open" ? "open" : "closed" });
    } else if (c.state === "suspended" && old) out.push(old);
    else if (c.canPause === false) out.push({ name: c.name, state: c.state === "open" ? "manual" : "closed" });
    // Outside its hours it already takes no orders; it is looked at again when it may open
    else if (c.state === "closed") out.push({ name: c.name, state: "closed" });
    else out.push(await attempt(c.name, on, async () => {
      const minutes = Math.min(DAY, longestPause(c.pauseOptions));
      await setJustoChannel(justo, c.name, minutes);
      sent = true;
      return { name: c.name, state: "paused", until: Date.now() + minutes * MIN };
    }));
  }
  if (sent) {
    // Justo said yes: look whether each app really followed
    await new Promise((r) => setTimeout(r, 2000));
    const now = await justoSalesChannels(justo).catch(() => null);
    for (const c of out) {
      const real = now?.find((x) => x.name === c.name)?.state;
      if (c.state === "paused" && real === "open") Object.assign(c, { state: "error", until: null, message: "Justo recibió la pausa, pero la app sigue abierta." });
      if (c.state === "open" && real === "suspended") Object.assign(c, { state: "error", message: "Justo recibió la orden, pero la app sigue pausada." });
    }
  }
  return out;
}

/** When to look at the delivery apps again while the shop is off. */
async function nextCheck(channels: ShopChannel[], tries: number) {
  const now = Date.now();
  const times = channels.map((c) => c.state === "paused" && c.until ? c.until - 2 * MIN : c.state === "error" ? now + (tries < 5 ? 3 : 15) * MIN : null).filter((t) => t != null);
  // An app that was closed by its hours opens by itself: often in our opening hours, seldom at night
  if (channels.some((c) => c.state === "closed")) times.push(now + (openState((await getShopHours()) ?? HOURS_START).open ? 10 : 30) * MIN);
  return Math.max(now + MIN, times.length ? Math.min(...times) : now + 60 * MIN);
}

let running: Promise<unknown> = Promise.resolve();
/** Does the calls after the answer: the button must not wait for three delivery apps. */
function work(on: boolean, saved: Saved) {
  running = running.then(async () => {
    const same = async () => (await read())?.at === saved.at; // nobody pressed the button again meanwhile
    if (!(await same())) return;
    const channels = await tellApps(on, saved.channels);
    if (!(await same())) return;
    const failed = channels.some((c) => c.state === "error"), tries = failed ? (saved.tries ?? 0) + 1 : 0;
    await save("shop_state", JSON.stringify({ at: saved.at, by: saved.by, channels, tries } satisfies Saved));
    // Switched on: only an app that did not open is tried again, for about a quarter of an hour
    if (on && (!failed || tries > 5)) await save("shop_next", null);
    else await save("shop_next", String(await nextCheck(channels, tries)));
  }).catch((e) => console.error("[local]", (e as Error).message));
}

export async function setShop(on: boolean, by: string): Promise<ShopState> {
  const before = await read();
  const saved: Saved = { at: Math.max(Date.now(), (before?.at ?? 0) + 1), by, channels: [], workingUntil: Date.now() + 60_000 };
  await save(SHOP_OFF, on ? null : "1");
  await save("shop_state", JSON.stringify(saved));
  // If this process stops half way, another screen takes it up a minute later
  await save("shop_next", String(Date.now() + MIN));
  work(on, saved);
  return getShop();
}

let lastLook = 0;
/** Called by the staff screens every few seconds: renews the pauses while the shop is off. Never fails, does not wait. */
export function keepShopOff() {
  if (Date.now() - lastLook < 15_000) return;
  lastLook = Date.now();
  void (async () => {
    const now = Date.now();
    const next = Number(await getSetting("shop_next"));
    if (!next || next > now) return;
    // Several processes and screens ask: only one gets the turn
    const [claim] = await db().query("UPDATE settings SET v=? WHERE k='shop_next' AND v=?", [String(now + 3 * MIN), String(next)]) as unknown as [{ affectedRows: number }];
    const saved = await read();
    if (claim.affectedRows && saved) work((await getSetting(SHOP_OFF)) !== "1", saved);
  })().catch((e) => console.error("[local]", (e as Error).message));
}

/** The other restaurant's app switched both, or only asks how this one is. */
export async function shopFromSister(m: { on: boolean | null; by: string }): Promise<{ on: boolean; brand: string }> {
  if (typeof m.on === "boolean") await setShop(m.on, String(m.by).slice(0, 80));
  const [r] = await q<{ v: string }>("SELECT v FROM settings WHERE k=?", [SHOP_OFF]);
  return { on: r?.v !== "1", brand: BRAND.key };
}
