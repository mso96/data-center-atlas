"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AttributionControl, Map as LibreMap, NavigationControl, Popup, setWorkerUrl, type GeoJSONSource, type MapLayerMouseEvent } from "maplibre-gl";
import type { MapFeature } from "@/data/repository";
import { stackFeatures } from "@/domain/map-stacks";
import { sitesNewIn, sitesOpenIn, timelineViews, type TimelineSite, type TimelineView } from "@/domain/timeline";
import { DARK_STYLE } from "@/components/map/world-map";
import { LoadingState, ErrorState } from "@/components/explorer/states";

const SITES = "timeline-sites";
const UNDATED = "timeline-undated";
const POINTS = "timeline-points";
const PULSE = "timeline-pulse";
const COUNT = "timeline-count";
const UNDATED_POINTS = "timeline-undated-points";
const PULSE_MS = 900;
/** Room for the year and count overlaid at the top and the note at the bottom. */
const padding = (element: HTMLElement) => {
  const { clientWidth: width, clientHeight: height } = element;
  const side = Math.min(48, Math.round(width * 0.05));
  return { top: Math.round(height * 0.2) + 16, bottom: Math.round(height * 0.12) + 16, left: side, right: side };
};

/** Year-by-year map. Open sites are white dots; sites that appear in the current year get an orange ring. */
export default function TimelineMap({ sites, undated, year, start, view, showUndated, reducedMotion, interactive, onReady }: {
  sites: TimelineSite[]; undated: [number, number][]; year: number; start: number; view: TimelineView;
  showUndated: boolean; reducedMotion: boolean; interactive: boolean; onReady: (ready: boolean) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LibreMap | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const viewRef = useRef(view);
  useEffect(() => { viewRef.current = view; }, [view]);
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
      map = new LibreMap({ container: container.current, style: DARK_STYLE, bounds: timelineViews[viewRef.current].bounds,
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
      map.addLayer({ id: UNDATED_POINTS, type: "circle", source: UNDATED, layout: { visibility: "none" },
        paint: { "circle-radius": 3, "circle-color": "#525252", "circle-opacity": 0.7 } });
      map.addLayer({ id: PULSE, type: "circle", source: SITES, filter: ["==", ["get", "isNew"], true],
        paint: { "circle-radius": 18, "circle-color": "#F97316", "circle-opacity": 0.28, "circle-stroke-color": "#F97316", "circle-stroke-width": 1.5, "circle-stroke-opacity": 0.8 } });
      map.addLayer({ id: POINTS, type: "circle", source: SITES,
        paint: { "circle-radius": ["case", [">", ["get", "count"], 1], 10, 6], "circle-color": ["case", ["==", ["get", "isNew"], true], "#F97316", "#F5F5F5"],
          "circle-stroke-width": 2, "circle-stroke-color": "#050505" } });
      map.addLayer({ id: COUNT, type: "symbol", source: SITES, filter: [">", ["get", "count"], 1],
        layout: { "text-field": ["to-string", ["get", "count"]], "text-font": ["Noto Sans Regular"], "text-size": 11, "text-allow-overlap": true }, paint: { "text-color": "#050505" } });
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
    const observer = new ResizeObserver(() => { map.resize(); if (!interactive) map.fitBounds(timelineViews[viewRef.current].bounds, { padding: padding(map.getContainer()), duration: 0 }); });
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
      map.setPaintProperty(PULSE, "circle-radius", 6 + ease * 22);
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
    map.getSource<GeoJSONSource>(UNDATED)?.setData({ type: "FeatureCollection", features: undated.map((coordinates, i) => ({ type: "Feature", id: i, geometry: { type: "Point", coordinates }, properties: {} })) });
    if (map.getLayer(UNDATED_POINTS)) map.setLayoutProperty(UNDATED_POINTS, "visibility", showUndated ? "visible" : "none");
  }, [undated, showUndated, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    map.fitBounds(timelineViews[view].bounds, { padding: padding(map.getContainer()), duration: reducedMotion ? 0 : 1200, essential: false });
  }, [view, ready, reducedMotion]);

  return <div className="timeline-map">
    <div className="map-canvas" ref={container} />
    {!ready && !error && <div className="map-message"><LoadingState message="Loading map…" /></div>}
    {error && <div className="map-message"><ErrorState message={error} onRetry={() => { setError(null); setReady(false); setAttempt(value => value + 1); }} /></div>}
  </div>;
}
