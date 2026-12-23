import { connection } from "next/server";
import { getAdIds } from "@/lib/ads";

/**
 * Hidden page that holds the Google and Meta tags (see AdTags.tsx). The store opens it only after the customer accepts,
 * and sends it what happened: page seen, dish added, checkout, purchase. It never receives names, phones or order links.
 */
export async function GET() {
  await connection();
  const ids = await getAdIds().catch(() => ({ ga: "", aw: "", awLabel: "", pixel: "" }));
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>Medición</title></head><body><script>(${tags.toString()})(${JSON.stringify(ids).replace(/</g, "\\u003c")})</script></body></html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "X-Frame-Options": "SAMEORIGIN", "Referrer-Policy": "strict-origin-when-cross-origin" } });
}

/** Runs in the browser: must not use anything from outside this function. */
/* eslint-disable @typescript-eslint/no-explicit-any, prefer-rest-params, @typescript-eslint/no-unused-expressions */
function tags(ids: { ga: string; aw: string; awLabel: string; pixel: string }) {
  const w = window as any;
  if (w.parent === w) return; // opened by hand
  const load = (src: string) => { const s = document.createElement("script"); s.async = true; s.src = src; document.head.appendChild(s); };
  const google = ids.ga || ids.aw;
  if (google) {
    w.dataLayer = [];
    w.gtag = function () { w.dataLayer.push(arguments); };
    w.gtag("consent", "default", { ad_storage: "granted", ad_user_data: "granted", ad_personalization: "granted", analytics_storage: "granted" });
    w.gtag("js", new Date());
    if (ids.ga) w.gtag("config", ids.ga, { send_page_view: false });
    if (ids.aw) w.gtag("config", ids.aw);
    load("https://www.googletagmanager.com/gtag/js?id=" + google);
  }
  if (ids.pixel) {
    const f: any = w.fbq = function () { f.callMethod ? f.callMethod(...arguments) : f.queue.push(arguments); };
    w._fbq = f; f.push = f; f.loaded = true; f.version = "2.0"; f.queue = [];
    load("https://connect.facebook.net/en_US/fbevents.js");
    // No automatic reading of forms and buttons
    f("set", "autoConfig", false, ids.pixel);
    f("init", ids.pixel);
  }
  const g = (name: string, data: object) => { if (google) w.gtag("event", name, data); };
  const m = (name: string, data?: object, opts?: object) => { if (ids.pixel) w.fbq("track", name, data, opts); };
  let landing = w.location.search;
  w.addEventListener("message", (msg: MessageEvent) => {
    if (msg.source !== w.parent || msg.origin !== w.location.origin) return;
    if (msg.data === "ads-ready?") { w.parent.postMessage("ads-ready", w.location.origin); return; }
    const e = msg.data && msg.data.ads;
    if (!e) return;
    const money = { currency: "CLP", value: Number(e.value) || 0 };
    if (e.name === "page") {
      if (google) w.gtag("set", { page_location: w.location.origin + e.path + landing, page_referrer: e.referrer || "" });
      landing = "";
      g("page_view", {}); m("PageView");
    }
    if (e.name === "add") { g("add_to_cart", money); m("AddToCart", money); }
    if (e.name === "checkout") { g("begin_checkout", money); m("InitiateCheckout", money); }
    if (e.name === "purchase") {
      g("purchase", { ...money, transaction_id: e.id });
      if (ids.aw && ids.awLabel) g("conversion", { ...money, transaction_id: e.id, send_to: ids.aw + "/" + ids.awLabel });
      m("Purchase", money, { eventID: e.id });
    }
  });
  w.parent.postMessage("ads-ready", w.location.origin);
}
