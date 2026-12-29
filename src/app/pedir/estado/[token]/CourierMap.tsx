"use client";

import { useT } from "@/components/Lang";
import { useEffect, useRef, useState } from "react";

type P = [number, number] | null;
type Leaflet = {
  map: (el: HTMLElement, o: object) => LMap;
  tileLayer: (url: string, o: object) => { addTo: (m: LMap) => void };
  marker: (p: [number, number], o?: object) => LMarker;
  divIcon: (o: object) => object;
  latLngBounds: (ps: [number, number][]) => object;
};
type LMap = { fitBounds: (b: object, o?: object) => void; remove: () => void };
type LMarker = { addTo: (m: LMap) => LMarker; setLatLng: (p: [number, number]) => void; bindTooltip: (t: string, o?: object) => LMarker };

const CDN = "https://unpkg.com/leaflet@1.9.4/dist";
let loading: Promise<Leaflet> | null = null;
/** Leaflet (open-source map) loaded from a CDN only on this page, so the app needs no new package. */
function loadLeaflet(): Promise<Leaflet> {
  const w = window as unknown as { L?: Leaflet };
  if (w.L) return Promise.resolve(w.L);
  loading ??= new Promise((resolve, reject) => {
    const css = document.createElement("link");
    css.rel = "stylesheet"; css.href = `${CDN}/leaflet.css`;
    document.head.appendChild(css);
    const js = document.createElement("script");
    js.src = `${CDN}/leaflet.js`; js.async = true;
    js.onload = () => (w.L ? resolve(w.L) : reject(new Error("leaflet")));
    js.onerror = () => { loading = null; reject(new Error("leaflet")); };
    document.head.appendChild(js);
  });
  return loading;
}

const pin = (L: Leaflet, emoji: string, bg: string) =>
  L.divIcon({ html: `<div style="background:${bg};width:36px;height:36px;border-radius:50%;display:grid;place-items:center;font-size:20px;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35)">${emoji}</div>`, className: "", iconSize: [36, 36], iconAnchor: [18, 18] });

/** The restaurant: a glossy 3D red pin with the restaurant's logo inside. */
const storePin = (L: Leaflet, logo: string) =>
  L.divIcon({
    html: `<div style="position:relative;width:64px;height:86px;filter:drop-shadow(0 6px 5px rgba(0,0,0,.35))">`
      + `<div style="position:absolute;left:0;top:0;width:64px;height:64px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:radial-gradient(circle at 30% 25%,#ff6b6b 0,#dc2626 45%,#7f1d1d 100%);box-shadow:inset -4px -6px 10px rgba(0,0,0,.35),inset 4px 5px 8px rgba(255,255,255,.35)"></div>`
      + `<div style="position:absolute;left:8px;top:8px;width:48px;height:48px;border-radius:50%;background:#000 url('${logo}') center/86% no-repeat;border:2px solid #fff;box-sizing:border-box;box-shadow:0 1px 2px rgba(0,0,0,.4)"></div>`
      + `<div style="position:absolute;left:12px;top:9px;width:26px;height:14px;border-radius:50%;background:linear-gradient(rgba(255,255,255,.55),rgba(255,255,255,0))"></div>`
      + `<div style="position:absolute;left:20px;bottom:0;width:24px;height:8px;border-radius:50%;background:radial-gradient(rgba(0,0,0,.45),rgba(0,0,0,0) 70%)"></div>`
      + `</div>`,
    className: "", iconSize: [64, 86], iconAnchor: [32, 77], tooltipAnchor: [0, -50],
  });

/** Live map of the Uber courier: store, customer's address and the courier moving (updated with the page every 10 s). */
export function CourierMap({ from, to, at, storeName, storeLogo }: { from: P; to: P; at: P; storeName: string; storeLogo: string }) {
  const tr = useT();
  const box = useRef<HTMLDivElement>(null);
  const state = useRef<{ L: Leaflet; map: LMap; courier: LMarker | null } | null>(null);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(0);
  const key = JSON.stringify([from, to]);

  useEffect(() => {
    let cancelled = false;
    loadLeaflet().then((L) => {
      if (cancelled || !box.current || state.current) return;
      const map = L.map(box.current, { zoomControl: false, attributionControl: true, scrollWheelZoom: false });
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(map);
      if (from) L.marker(from, { icon: storePin(L, storeLogo) }).addTo(map).bindTooltip(storeName);
      if (to) L.marker(to, { icon: pin(L, "📍", "#111827") }).addTo(map).bindTooltip(tr("Tu dirección"));
      state.current = { L, map, courier: null };
      const pts = [from, to, at].filter(Boolean) as [number, number][];
      if (pts.length) map.fitBounds(L.latLngBounds(pts), { padding: [40, 40], maxZoom: 16 });
      setReady((n) => n + 1); // now the courier marker can be drawn
    }).catch(() => !cancelled && setFailed(true));
    return () => { cancelled = true; state.current?.map.remove(); state.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the map is built once per store/customer pair
  }, [key]);

  // The courier moves: move its marker and keep everything in view
  useEffect(() => {
    const s = state.current;
    if (!s || !at) return;
    if (s.courier) s.courier.setLatLng(at);
    else s.courier = s.L.marker(at, { icon: pin(s.L, "🛵", "#000"), zIndexOffset: 1000 }).addTo(s.map).bindTooltip(tr("Repartidor"));
    const pts = [from, at, to].filter(Boolean) as [number, number][];
    s.map.fitBounds(s.L.latLngBounds(pts), { padding: [40, 40], maxZoom: 16 });
  }, [at, to, from, ready, tr]);

  if (failed || (!from && !to && !at)) return null;
  return <div ref={box} className="mt-5 h-72 w-full overflow-hidden rounded-2xl border border-stone-200 bg-stone-100" aria-label={tr("Mapa del despacho")} />;
}
