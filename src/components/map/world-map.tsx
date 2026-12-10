"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { LngLatBounds, Map as LibreMap, NavigationControl, FullscreenControl, AttributionControl, Popup, setWorkerUrl, type GeoJSONSource, type MapLayerMouseEvent, type DataDrivenPropertyValueSpecification, type ExpressionSpecification } from "maplibre-gl";
import { RotateCcw } from "lucide-react";
import type { MapFeature, MapFeatures } from "@/data/repository";
import { hasValidCoordinates, type DataCenter } from "@/domain/data-center";
import { clusterAction, sitesOf, stackFeatures, type StackedFeatures, type StackFeature } from "@/domain/map-stacks";
import { detailHref } from "@/domain/detail-navigation";
import { Button } from "@/components/ui/button";
import { LoadingState, ErrorState } from "@/components/explorer/states";
import { coverage } from "@/domain/countries";
import { heatmapPoints, mwCoverage, type HeatmapSite, type MapView } from "@/domain/map-heatmap";
import { HEAT_RAMP, MapViewControl } from "@/components/map/map-view-control";

// Verified against the Dark button in https://openfreemap.org/quick_start/.
export const DARK_STYLE = "https://tiles.openfreemap.org/styles/dark";
// A single-country atlas opens on that country rather than spinning in from the globe.
const INITIAL_VIEW = { ...(coverage?.view ?? { center: [15, 22] as [number, number], zoom: 1.4 }), bearing: 0, pitch: 0 };
const SOURCE = "atlas-facilities";
const POINTS = "atlas-points";
const SELECTED = "atlas-selected";
const SELECTED_SOURCE = "atlas-selected-source";
const CLUSTERS = "atlas-clusters";
const STACK_COUNT = "atlas-stack-count";
const CLUSTER_COUNT = "atlas-cluster-count";
const HEAT_SOURCE = "atlas-heat-source";
const HEAT = "atlas-heat";
/** Layers of the default dot view, hidden while a heatmap is shown. */
const DOT_LAYERS = [CLUSTERS, CLUSTER_COUNT, POINTS, STACK_COUNT];
/** Count mode: every site weighs 1. MW mode: the weight is the site's sourced MW, linear (no capping or scaling
 * by rank), with a lower intensity so the densest area does not wash out at the country zoom. */
const heatPaint = (view: MapView): { weight: DataDrivenPropertyValueSpecification<number>; intensity: ExpressionSpecification } => view === "heatmap-mw"
  ? { weight: ["get", "weight"], intensity: ["interpolate", ["linear"], ["zoom"], 3, 0.02, 6, 0.035, 9, 0.08, 12, 0.16] }
  : { weight: 1, intensity: ["interpolate", ["linear"], ["zoom"], 3, 0.12, 6, 0.3, 9, 0.7, 12, 1.4] };
const motionDuration = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 1200;
const displayName = (name: unknown) => String(name ?? "Facility").replace(/^Demo — /, "");

/** A list of every site behind a marker or cluster that zooming cannot separate, each linking to its page. */
function siteList(sites: MapFeature[]): HTMLElement {
  const content = document.createElement("div");
  const title = document.createElement("strong");
  title.textContent = `${sites.length} sites at this location`;
  const list = document.createElement("ul");
  list.className = "atlas-site-list";
  const query = window.location.search.slice(1);
  for (const site of sites) {
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.href = detailHref({ id: site.id, detailPath: site.properties.detailPath }, query);
    link.textContent = displayName(site.properties.name);
    item.append(link);
    if (site.properties.operator) {
      const operator = document.createElement("span");
      operator.textContent = site.properties.operator;
      item.append(operator);
    }
    list.append(item);
  }
  content.append(title, list);
  return content;
}

export default function WorldMap({ features, selected, onSelect, area = "", view = "dots", onViewChange }: { features: MapFeatures; selected: DataCenter | null; onSelect: (id: string) => void; /** Changes when the visible area (country/city filter) changes; empty means worldwide. */ area?: string;
  /** Dots (default) or a heatmap weighted by site count or by sourced MW. */ view?: MapView; onViewChange?: (view: MapView) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LibreMap | null>(null);
  const framedArea = useRef("");
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [projection, setProjection] = useState("Globe");
  // Sites on (practically) the same point share one marker that knows its site count.
  const stacked = useMemo(() => stackFeatures(features.features), [features]);
  const stackedRef = useRef<StackedFeatures>(stacked);
  const heatSites = useMemo<HeatmapSite[]>(() => features.features.map(feature => ({ id: feature.id, coordinates: feature.geometry.coordinates, sourcedMw: feature.properties.sourcedMw })), [features]);
  const mw = useMemo(() => mwCoverage(heatSites), [heatSites]);

  useEffect(() => {
    if (!container.current) return;
    setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");
    let map: LibreMap;
    let disposed = false;
    let hasLoaded = false;
    let popup: Popup | null = null;
    let listPopup: Popup | null = null;
    const timer = window.setTimeout(() => {
      if (!disposed && !hasLoaded) setError("The map is taking longer than expected. Check your connection and retry.");
    }, 25000);
    try {
      map = new LibreMap({ container: container.current, style: DARK_STYLE, ...INITIAL_VIEW,
        attributionControl: false, maxZoom: 18, minZoom: 0.5 });
    } catch {
      window.clearTimeout(timer);
      // Defer React notification from the imperative initializer.
      queueMicrotask(() => { if (!disposed) setError("WebGL could not start. Try a browser with hardware acceleration enabled."); });
      return () => { disposed = true; };
    }
    mapRef.current = map;
    map.addControl(new NavigationControl({ visualizePitch: true }), "top-right");
    map.addControl(new FullscreenControl({ container: frame.current ?? undefined }), "top-right");
    map.addControl(new AttributionControl({ compact: false }), "bottom-right");
    map.getCanvas().setAttribute("aria-label", "Interactive map. Use arrow keys to pan, plus and minus to zoom. Select facilities from the list for keyboard access.");

    map.on("style.load", () => {
      try { map.setProjection({ type: "globe" }); }
      catch { map.setProjection({ type: "mercator" }); setProjection("World map · globe unavailable"); }
      // One point per site (not per shared marker), so every site counts. Hidden until a heatmap view is chosen.
      map.addSource(HEAT_SOURCE, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({ id: HEAT, type: "heatmap", source: HEAT_SOURCE, layout: { visibility: "none" },
        paint: {
          "heatmap-weight": heatPaint("heatmap").weight,
          "heatmap-intensity": heatPaint("heatmap").intensity,
          "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 3, 10, 5, 16, 8, 28, 12, 44, 16, 64],
          "heatmap-opacity": 0.88,
          "heatmap-color": ["interpolate", ["linear"], ["heatmap-density"], ...HEAT_RAMP.flat()],
        } });
      // Clusters sum the site count of their markers, so the number shown is the number of sites inside.
      map.addSource(SOURCE, { type: "geojson", data: { type: "FeatureCollection", features: [] }, cluster: true, clusterMaxZoom: 14, clusterRadius: 45,
        clusterProperties: { sites: ["+", ["get", "count"]] } });
      map.addLayer({ id: CLUSTERS, type: "circle", source: SOURCE, filter: ["has", "point_count"],
        paint: { "circle-color": "#262626", "circle-radius": ["step", ["get", "sites"], 18, 100, 23, 1000, 29], "circle-stroke-color": "#A3A3A3", "circle-stroke-width": 1 } });
      map.addLayer({ id: CLUSTER_COUNT, type: "symbol", source: SOURCE, filter: ["has", "point_count"],
        layout: { "text-field": ["number-format", ["get", "sites"], { locale: "en-GB" }], "text-font": ["Noto Sans Regular"], "text-size": 12 }, paint: { "text-color": "#F5F5F5" } });
      map.addSource(SELECTED_SOURCE, { type: "geojson", data: {type:"FeatureCollection",features:[]} });
      // A marker for several sites at one point is larger and shows how many it holds.
      map.addLayer({ id: POINTS, type: "circle", source: SOURCE, filter: ["!", ["has", "point_count"]],
        paint: { "circle-radius": ["case", [">", ["get", "count"], 1], 11, 6], "circle-color": ["case", [">", ["get", "count"], 1], "#262626", "#F5F5F5"],
          "circle-stroke-width": 2, "circle-stroke-color": ["case", [">", ["get", "count"], 1], "#F5F5F5", "#050505"] } });
      map.addLayer({ id: SELECTED, type: "circle", source: SELECTED_SOURCE,
        paint: { "circle-radius": 9, "circle-color": "#F97316", "circle-stroke-width": 5, "circle-stroke-color": "#F97316", "circle-stroke-opacity": 0.22 } });
      // Above the selection, so a selected site inside a shared marker still shows the marker's count.
      map.addLayer({ id: STACK_COUNT, type: "symbol", source: SOURCE, filter: ["all", ["!", ["has", "point_count"]], [">", ["get", "count"], 1]],
        layout: { "text-field": ["to-string", ["get", "count"]], "text-font": ["Noto Sans Regular"], "text-size": 11, "text-allow-overlap": true }, paint: { "text-color": "#F5F5F5" } });
    });
    const showList = (coordinates: [number, number], sites: MapFeature[]) => {
      popup?.remove(); listPopup?.remove();
      const { clientWidth: width, clientHeight: height } = map.getContainer();
      const content = siteList(sites);
      // The list scrolls inside the popup, so the popup always fits the map (small on phones).
      content.querySelector<HTMLElement>(".atlas-site-list")!.style.maxHeight = `${Math.max(96, Math.min(260, height - 130))}px`;
      listPopup = new Popup({ anchor: "bottom", closeButton: true, closeOnClick: true, offset: 14, maxWidth: "300px", className: "atlas-tooltip atlas-list-popup" })
        .setLngLat(coordinates).setDOMContent(content).addTo(map);
      // Pan just enough that the whole list is on screen above the marker.
      const box = listPopup.getElement().getBoundingClientRect();
      const point = map.project(coordinates);
      const margin = 12;
      const dy = Math.min(0, point.y - box.height - 14 - margin) || Math.max(0, point.y - (height - margin));
      const dx = Math.min(0, point.x - box.width / 2 - margin) || Math.max(0, point.x + box.width / 2 - (width - margin));
      if (dx || dy) map.panBy([dx, dy], { duration: motionDuration(), essential: false });
      listPopup.getElement().querySelector<HTMLAnchorElement>(".atlas-site-list a")?.focus({ preventScroll: true });
    };
    map.on("load", () => {
      hasLoaded = true; window.clearTimeout(timer); setReady(true); setError(null);
    });
    map.on("error", () => {
      if (!disposed) setError("Some map resources could not load. Check your connection, then retry the map.");
    });
    map.on("idle", () => { if (hasLoaded && map.areTilesLoaded()) setError(null); });
    map.on("webglcontextlost", () => setError("The map graphics context was interrupted. Retry to restore the map."));
    const click = (event: MapLayerMouseEvent) => {
      const feature = event.features?.[0];
      const id = feature?.properties?.id;
      if (typeof id !== "string") return;
      const sites = stackedRef.current.sites.get(id);
      // A marker for several sites lists them all; a single site is selected as before.
      if (sites && sites.length > 1 && feature?.geometry.type === "Point") showList(feature.geometry.coordinates as [number, number], sites);
      else if (!id.startsWith("stack:")) { popup?.remove(); onSelect(id); }
    };
    const hover = (event: MapLayerMouseEvent) => {
      map.getCanvas().style.cursor = "pointer";
      const feature = event.features?.[0];
      if (!feature || feature.geometry.type !== "Point") return;
      popup?.remove();
      const content = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = displayName(feature.properties?.name);
      content.append(title);
      if (feature.properties?.operator) {
        const operator = document.createElement("span");
        operator.textContent = String(feature.properties.operator);
        content.append(operator);
      }
      popup = new Popup({ closeButton: false, closeOnClick: true, offset: 12, className: "atlas-tooltip" })
        .setLngLat(feature.geometry.coordinates as [number, number]).setDOMContent(content).addTo(map);
    };
    map.on("click", POINTS, click);
    map.on("click", SELECTED, click);
    map.on("click", CLUSTERS, async event => {
      const feature = event.features?.[0];
      if (!feature || feature.geometry.type !== "Point") return;
      const center = feature.geometry.coordinates as [number, number];
      try {
        const source = map.getSource<GeoJSONSource>(SOURCE)!;
        const clusterId = Number(feature.properties.cluster_id);
        const zoom = await source.getClusterExpansionZoom(clusterId);
        const markers = await source.getClusterLeaves(clusterId, Infinity, 0) as unknown as StackFeature[];
        if (disposed) return;
        // Zoom in while that separates the markers; otherwise (one point, or the deepest zoom) list every site.
        if (clusterAction({ expansionZoom: zoom, maxZoom: map.getMaxZoom(), markers }) === "list") {
          showList(center, sitesOf(markers.map(marker => String(marker.properties.id)), stackedRef.current.sites));
        } else map.easeTo({ center, zoom, duration: motionDuration(), essential: false });
      } catch { if(!disposed) setError("This cluster changed. Try selecting it again."); }
    });
    map.on("mouseenter", CLUSTERS, () => { map.getCanvas().style.cursor="pointer"; });
    map.on("mouseleave", CLUSTERS, () => { map.getCanvas().style.cursor=""; });
    map.on("mouseenter", POINTS, hover);
    map.on("mouseleave", POINTS, () => { map.getCanvas().style.cursor = ""; popup?.remove(); });
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { popup?.remove(); listPopup?.remove(); } };
    const frameElement = frame.current;
    frameElement?.addEventListener("keydown", escape);
    const observer = new ResizeObserver(() => map.resize());
    observer.observe(container.current);
    return () => {
      disposed = true; window.clearTimeout(timer); observer.disconnect(); popup?.remove(); listPopup?.remove();
      frameElement?.removeEventListener("keydown", escape);
      map.remove(); mapRef.current = null;
    };
  }, [onSelect, attempt]);

  useEffect(() => {
    const source = mapRef.current?.getSource<GeoJSONSource>(SOURCE);
    stackedRef.current = stacked;
    if (ready && source) source.setData({ type: "FeatureCollection", features: stacked.features });
  }, [stacked, ready]);

  // Dots and heatmap are never shown together; the selected site stays marked in every view.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !map.getLayer(HEAT)) return;
    const heat = view !== "dots";
    map.getSource<GeoJSONSource>(HEAT_SOURCE)?.setData({ type: "FeatureCollection", features: heat ? heatmapPoints(heatSites, view) : [] });
    const paint = heatPaint(view);
    map.setPaintProperty(HEAT, "heatmap-weight", paint.weight);
    map.setPaintProperty(HEAT, "heatmap-intensity", paint.intensity);
    map.setLayoutProperty(HEAT, "visibility", heat ? "visible" : "none");
    for (const layer of DOT_LAYERS) map.setLayoutProperty(layer, "visibility", heat ? "none" : "visible");
    if (heat) map.getCanvas().style.cursor = "";
  }, [view, heatSites, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !map.getLayer(SELECTED)) return;
    map.getSource<GeoJSONSource>(SELECTED_SOURCE)?.setData({ type:"FeatureCollection", features: selected && hasValidCoordinates(selected) ? [{ type:"Feature",id:selected.id,geometry:{type:"Point",coordinates:[selected.longitude,selected.latitude]},properties:{id:selected.id,name:selected.name,operator:selected.operator} }] : [] });
  }, [selected, ready]);

  const selectedId = selected?.id;
  const longitude = selected?.longitude;
  const latitude = selected?.latitude;
  useEffect(() => {
    if (!ready || !selectedId || longitude == null || latitude == null) return;
    mapRef.current?.flyTo({center:[longitude,latitude],zoom:7,duration:motionDuration(),essential:false});
  }, [selectedId, longitude, latitude, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || framedArea.current === area) return;
    framedArea.current = area;
    // A selected facility already positions the map.
    if (selectedId && longitude != null && latitude != null) return;
    if (!area) { map.flyTo({ ...INITIAL_VIEW, duration: motionDuration(), essential: false }); return; }
    if (!features.features.length) return;
    const bounds = new LngLatBounds();
    for (const feature of features.features) bounds.extend(feature.geometry.coordinates);
    map.fitBounds(bounds, { padding: 60, maxZoom: 9, duration: motionDuration(), essential: false });
  }, [area, features, ready, selectedId, longitude, latitude]);

  function reset() {
    const map = mapRef.current;
    if (!map) return;
    // Back to the filtered area (country/city) when there is one, else the opening view.
    if (area && features.features.length) {
      const bounds = new LngLatBounds();
      for (const feature of features.features) bounds.extend(feature.geometry.coordinates);
      map.fitBounds(bounds, { padding: 60, maxZoom: 9, duration: motionDuration(), essential: false });
    } else map.flyTo({ ...INITIAL_VIEW, duration: motionDuration(), essential: false });
  }
  function retry() { framedArea.current = ""; setReady(false); setError(null); setAttempt(value => value + 1); }

  return <div className="map-frame" ref={frame}>
    <div className="map-canvas" ref={container} />
    <div className="map-caption"><span className="eyebrow">{coverage ? coverage.name.toUpperCase() : "GLOBAL INFRASTRUCTURE"}</span><span>{coverage ? `${features.features.length} ${features.features.length === 1 ? "site" : "sites"} mapped` : `${projection} overview`}</span></div>
    <Button className="reset-map" variant="outline" size="sm" onClick={reset} disabled={!ready} aria-label={coverage ? "Reset the map view" : "Reset to global view"}><RotateCcw size={13} />{coverage ? "Reset view" : "Global view"}</Button>
    {onViewChange && <MapViewControl view={view} onChange={onViewChange} coverage={mw} disabled={!ready} />}
    {!ready && !error && <div className="map-message"><LoadingState message="Loading map…" /></div>}
    {error && <div className="map-message"><ErrorState message={error} onRetry={retry} /></div>}

  </div>;
}
