"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AttributionControl, Map as LibreMap, NavigationControl, Popup, setWorkerUrl, type GeoJSONSource, type MapLayerMouseEvent } from "maplibre-gl";
import type { MapFeature } from "@/data/repository";
import { stackFeatures } from "@/domain/map-stacks";
import { cameraBounds, isUpcoming, sitesNewIn, sitesOpenIn, type Bounds, type TimelineSite, type TimelineView, type UndatedSite } from "@/domain/timeline";
import { DARK_STYLE } from "@/components/map/world-map";
import { LoadingState, ErrorState } from "@/components/explorer/states";

const SITES = "timeline-sites";
const UNDATED = "timeline-undated";
const POINTS = "timeline-points";
const PULSE = "timeline-pulse";
const COUNT = "timeline-count";
const UNDATED_POINTS = "timeline-undated-points";
const PULSE_MS = 900;
/** The design's accent (--accent in globals.css). MapLibre paints in WebGL and cannot resolve CSS
 * variables, so the value is read from the page when the style loads, with the same colour as fallback. */
const ACCENT_FALLBACK = "#F97316";
const accentColour = () => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || ACCENT_FALLBACK;
/** This year's new sites: a lighter tint of the accent, inside their ring. */
const NEW_TINT = "#FDBA74";
/** Sites without a known opening year. */
const UNDATED_GREY = "#9CA3AF";
/** Dots grow with the window: 1 on a laptop map or a phone, about 1.8 on a 1080 px recording. */
const dotScale = (element: HTMLElement) => Math.min(2.4, Math.max(1, Math.min(element.clientWidth, element.clientHeight) / 600));
/** Room for the year and count overlaid at the top and the note at the bottom. */
const padding = (element: HTMLElement) => {
  const { clientWidth: width, clientHeight: height } = element;
  // Just enough at the sides for an edge dot's ring: the sites, not the margin, should fill a portrait frame.
  const side = Math.min(40, Math.round(width * 0.035));
  return { top: Math.round(height * 0.2) + 16, bottom: Math.round(height * 0.12) + 16, left: side, right: side };
};

/** Dot, ring and label sizes for the current window size. */
function sizeDots(map: LibreMap) {
  const scale = dotScale(map.getContainer());
  map.setPaintProperty(POINTS, "circle-radius", ["case", [">", ["get", "count"], 1], 10 * scale, 6 * scale]);
  map.setPaintProperty(POINTS, "circle-stroke-width", Math.min(3, 1.5 * scale));
  map.setPaintProperty(PULSE, "circle-radius", 18 * scale);
  map.setLayoutProperty(COUNT, "text-size", Math.round(11 * scale));
  // Grey: listed sites are small filled dots; planned and under-construction ones are rings (not open yet).
  map.setPaintProperty(UNDATED_POINTS, "circle-radius", 3.5 * scale);
  map.setPaintProperty(UNDATED_POINTS, "circle-stroke-width", ["case", ["==", ["get", "upcoming"], true], Math.min(2, 1.2 * scale), 0]);
}

/** Year-by-year map. Open sites are orange (accent) dots; sites that appear in the current year are a lighter tint with a ring. */
export default function TimelineMap({ sites, undated, year, start, view, showUndated, reducedMotion, interactive, onReady }: {
  sites: TimelineSite[]; undated: UndatedSite[]; year: number; start: number; view: TimelineView;
  showUndated: boolean; reducedMotion: boolean; interactive: boolean; onReady: (ready: boolean) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LibreMap | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  // The camera fits the view once for the whole timeline, so it stays still while the years play.
  const camera = useMemo(() => cameraBounds(view, sites), [view, sites]);
  const cameraRef = useRef<Bounds>(camera);
  useEffect(() => { cameraRef.current = camera; }, [camera]);
  const byId = useMemo(() => new Map(sites.map(site => [site.id, site])), [sites]);
  const byIdRef = useRef(byId);
  useEffect(() => { byIdRef.current = byId; }, [byId]);

  // The open sites this year, folded into shared markers where several sit on one point (e.g. a campus).
  const frame = useMemo(() => {
    const open = sitesOpenIn(sites, year);
    const fresh = new Set(sitesNewIn(sites, year, start).map(site => site.id));
    const asFeatures: MapFeature[] = open.map(site => ({ type: "Feature", id: site.id, geometry: { type: "Point", coordinates: site.coordinates },
      properties: { id: site.id, name: site.name, operator: site.operator, status: null, isDemo: false, ...(site.detailPath ? { detailPath: site.detailPath } : {}) } }));
    const stacked = stackFeatures(asFeatures);
    return { type: "FeatureCollection" as const, features: stacked.features.map(feature => ({ ...feature,
      properties: { ...feature.properties, isNew: (stacked.sites.get(feature.id) ?? []).some(site => fresh.has(site.id)),
        ids: (stacked.sites.get(feature.id) ?? []).map(site => site.id).join(",") } })) };
  }, [sites, year, start]);

  useEffect(() => {
    if (!container.current) return;
    setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");
    let disposed = false;
    let loaded = false;
    let popup: Popup | null = null;
    const timer = window.setTimeout(() => { if (!disposed && !loaded) setError("The map is taking longer than expected. Check your connection and retry."); }, 25000);
    let map: LibreMap;
    try {
      map = new LibreMap({ container: container.current, style: DARK_STYLE, bounds: cameraRef.current,
        fitBoundsOptions: { padding: padding(container.current) }, attributionControl: false, interactive, maxZoom: 14, minZoom: 3, fadeDuration: 0 });
    } catch {
      window.clearTimeout(timer);
      queueMicrotask(() => { if (!disposed) setError("WebGL could not start. Try a browser with hardware acceleration enabled."); });
      return () => { disposed = true; };
    }
    mapRef.current = map;
    if (interactive) map.addControl(new NavigationControl({ showCompass: false }), "top-right");
    map.addControl(new AttributionControl({ compact: true }), "bottom-right");
    map.getCanvas().setAttribute("aria-label", "Map of data centres by opening year. Use the year controls to change the year.");
    map.on("style.load", () => {
      map.addSource(UNDATED, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addSource(SITES, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      const accent = accentColour();
      // Under the orange layers, so the dated sites stay on top. Visible on the dark map, but quiet.
      map.addLayer({ id: UNDATED_POINTS, type: "circle", source: UNDATED, layout: { visibility: "none" },
        paint: { "circle-color": UNDATED_GREY, "circle-opacity": ["case", ["==", ["get", "upcoming"], true], 0, 0.6],
          "circle-stroke-color": UNDATED_GREY, "circle-stroke-opacity": 0.75 } });
      map.addLayer({ id: PULSE, type: "circle", source: SITES, filter: ["==", ["get", "isNew"], true],
        paint: { "circle-color": accent, "circle-opacity": 0.28, "circle-stroke-color": accent, "circle-stroke-width": 1.5, "circle-stroke-opacity": 0.8 } });
      // Every open site is an accent dot, not only the year's new ones (those used to be the only orange dots).
      map.addLayer({ id: POINTS, type: "circle", source: SITES,
        paint: { "circle-color": ["case", ["==", ["get", "isNew"], true], NEW_TINT, accent], "circle-stroke-color": "#050505" } });
      map.addLayer({ id: COUNT, type: "symbol", source: SITES, filter: [">", ["get", "count"], 1],
        layout: { "text-field": ["to-string", ["get", "count"]], "text-font": ["Noto Sans Regular"], "text-allow-overlap": true }, paint: { "text-color": "#050505" } });
      sizeDots(map);
    });
    map.on("load", () => { loaded = true; window.clearTimeout(timer); setReady(true); setError(null); });
    map.on("error", () => { if (!disposed && !loaded) setError("Some map resources could not load. Check your connection, then retry the map."); });
    map.on("webglcontextlost", () => setError("The map graphics context was interrupted. Retry to restore the map."));
    if (interactive) {
      map.on("mouseenter", POINTS, (event: MapLayerMouseEvent) => {
        const feature = event.features?.[0];
        if (!feature || feature.geometry.type !== "Point") return;
        map.getCanvas().style.cursor = "pointer";
        popup?.remove();
        const content = document.createElement("div");
        for (const id of String(feature.properties?.ids ?? "").split(",")) {
          const site = byIdRef.current.get(id);
          if (!site) continue;
          const title = document.createElement("strong");
          title.textContent = site.name;
          const detail = document.createElement("span");
          detail.textContent = `${site.fact.label}: ${site.fact.value}`;
          content.append(title, detail);
        }
        popup = new Popup({ closeButton: false, offset: 12, className: "atlas-tooltip" }).setLngLat(feature.geometry.coordinates as [number, number]).setDOMContent(content).addTo(map);
      });
      map.on("mouseleave", POINTS, () => { map.getCanvas().style.cursor = ""; popup?.remove(); });
      map.on("click", POINTS, (event: MapLayerMouseEvent) => {
        const ids = String(event.features?.[0]?.properties?.ids ?? "").split(",");
        const site = ids.length === 1 ? byIdRef.current.get(ids[0]) : undefined;
        if (site?.detailPath) window.location.assign(site.detailPath);
      });
    }
    // Without interaction (the recording mode) the view keeps fitting the area when the window is resized.
    const observer = new ResizeObserver(() => {
      map.resize();
      if (map.getLayer(POINTS)) sizeDots(map);
      if (!interactive) map.fitBounds(cameraRef.current, { padding: padding(map.getContainer()), duration: 0 });
    });
    observer.observe(container.current);
    return () => { disposed = true; window.clearTimeout(timer); observer.disconnect(); popup?.remove(); map.remove(); mapRef.current = null; setReady(false); };
  }, [attempt, interactive]);

  useEffect(() => { onReady(ready); }, [ready, onReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    map.getSource<GeoJSONSource>(SITES)?.setData(frame);
    if (reducedMotion || !frame.features.some(feature => feature.properties.isNew)) return;
    // New sites get a ring that grows and fades once; no movement at all when reduced motion is on.
    let raf = 0;
    const began = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - began) / PULSE_MS);
      if (!map.getLayer(PULSE)) return;
      const ease = 1 - (1 - t) ** 3;
      map.setPaintProperty(PULSE, "circle-radius", (6 + ease * 22) * dotScale(map.getContainer()));
      map.setPaintProperty(PULSE, "circle-opacity", 0.45 * (1 - t) + 0.12);
      map.setPaintProperty(PULSE, "circle-stroke-opacity", 0.9 * (1 - t) + 0.2);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [frame, ready, reducedMotion]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    map.getSource<GeoJSONSource>(UNDATED)?.setData({ type: "FeatureCollection", features: undated.map((site, i) => ({ type: "Feature", id: i,
      geometry: { type: "Point", coordinates: site.coordinates }, properties: { upcoming: isUpcoming(site) } })) });
    if (map.getLayer(UNDATED_POINTS)) map.setLayoutProperty(UNDATED_POINTS, "visibility", showUndated ? "visible" : "none");
  }, [undated, showUndated, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    map.fitBounds(camera, { padding: padding(map.getContainer()), duration: reducedMotion ? 0 : 1200, essential: false });
  }, [camera, ready, reducedMotion]);

  return <div className="timeline-map">
    <div className="map-canvas" ref={container} />
    {!ready && !error && <div className="map-message"><LoadingState message="Loading map…" /></div>}
    {error && <div className="map-message"><ErrorState message={error} onRetry={() => { setError(null); setReady(false); setAttempt(value => value + 1); }} /></div>}
  </div>;
}
