"use client";

import { useT } from "@/components/Lang";
import { useEffect, useRef, useState } from "react";

type Pt = [number, number];
type LMap = { remove: () => void; setView: (p: Pt, z: number) => void; removeLayer: (l: object) => void };
type Layer = { addTo: (m: LMap) => Layer };
type Leaflet = {
  map: (el: HTMLElement, o: object) => LMap;
  tileLayer: (url: string, o: object) => Layer;
  marker: (p: Pt, o?: object) => Layer;
  divIcon: (o: object) => object;
};

const CDN = "https://unpkg.com/leaflet@1.9.4/dist";
let loading: Promise<Leaflet> | null = null;
/** Leaflet (open-source map) from a CDN, only on the pages that show a map. */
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

// OpenStreetMap streets (free, no key), recoloured with a CSS filter to match the site: dark in dark mode, soft grey in white
const TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const FILTER = {
  dark: "invert(1) hue-rotate(180deg) grayscale(.75) brightness(.85) contrast(.9)",
  light: "grayscale(.85) brightness(1.04) contrast(.92)",
};
const isLight = () => document.documentElement.dataset.theme === "light";

/** Where the address is, found once with OpenStreetMap's search and kept in this browser. */
async function locate(address: string): Promise<Pt | null> {
  const key = `geo:${address}`;
  try { const c = localStorage.getItem(key); if (c) return JSON.parse(c) as Pt; } catch { /* ignore */ }
  // "Local 84" and the like confuse the search: only the street, number and comuna
  const q = address.replace(/,?\s*(local|of\.?|oficina|depto\.?|dpto\.?)\s*[\w-]+/gi, "").replace(/\s+,/g, ",").trim();
  const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=cl&q=${encodeURIComponent(q)}`);
  const list = (await res.json()) as { lat: string; lon: string }[];
  if (!list[0]) return null;
  const p: Pt = [Number(list[0].lat), Number(list[0].lon)];
  try { localStorage.setItem(key, JSON.stringify(p)); } catch { /* ignore */ }
  return p;
}

/** The restaurant's pin with its name next to it, like on a maps app. */
const pin = (L: Leaflet, name: string, light: boolean) => L.divIcon({
  className: "",
  iconSize: [220, 44], iconAnchor: [16, 42],
  html: `<div style="display:flex;align-items:flex-end;gap:6px;white-space:nowrap;filter:drop-shadow(0 3px 3px rgba(0,0,0,.35))">`
    + `<svg width="32" height="44" viewBox="0 0 32 44"><path d="M16 43C12 34 2 27 2 16a14 14 0 0 1 28 0c0 11-10 18-14 27z" fill="#e5322d" stroke="#a51d19" stroke-width="1.5"/><circle cx="16" cy="16" r="5.5" fill="#8e1512"/></svg>`
    + `<span style="margin-bottom:22px;font:700 17px var(--font-body),sans-serif;color:${light ? "#111" : "#fff"};text-shadow:0 0 4px ${light ? "#fff" : "#000"},0 0 4px ${light ? "#fff" : "#000"}">${name.replace(/</g, "&lt;")}</span></div>`,
});

/** Map of the restaurant on the home page: no buttons, follows dark/white mode; the card around it opens directions. */
export function SiteMap({ name, address, at }: { name: string; address: string; at: Pt | null }) {
  const tr = useT();
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let map: LMap | null = null;
    let tiles: Layer | null = null;
    let marker: Layer | null = null;
    let L: Leaflet | null = null;
    let where: Pt | null = at;
    let off = false;
    const paint = () => {
      if (!map || !L || !where) return;
      const light = isLight();
      tiles ??= L.tileLayer(TILES, { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(map);
      const pane = box.current?.querySelector<HTMLElement>(".leaflet-tile-pane");
      if (pane) pane.style.filter = light ? FILTER.light : FILTER.dark;
      if (marker) map.removeLayer(marker);
      marker = L.marker(where, { icon: pin(L, name, light), interactive: false }).addTo(map);
    };
    (async () => {
      try {
        L = await loadLeaflet();
        where ??= address ? await locate(address) : null;
        if (off) return;
        if (!where || !box.current) { setFailed(true); return; }
        map = L.map(box.current, { zoomControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false, touchZoom: false, boxZoom: false, keyboard: false, attributionControl: true });
        map.setView(where, 16);
        paint();
      } catch { if (!off) setFailed(true); }
    })();
    // The sun/moon button changes html[data-theme]: swap the map's colours with it
    const watch = new MutationObserver(paint);
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => { off = true; watch.disconnect(); map?.remove(); };
  }, [name, address, at]);

  if (failed) return <div className="grid h-full place-items-center p-6 text-center text-stone-600">{tr("Mapa no disponible")}</div>;
  return <div ref={box} aria-label={tr("Mapa")} className="h-full w-full !bg-card [&_.leaflet-control-attribution]:!bg-transparent [&_.leaflet-control-attribution]:!text-[10px] [&_.leaflet-control-attribution]:!text-stone-500" />;
}
