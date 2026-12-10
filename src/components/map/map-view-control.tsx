"use client";

import { Info } from "lucide-react";
import { MAP_VIEW_LABELS, MAP_VIEWS, MW_MODE_NOTE, mwCoverageLabel, type MapView, type MwCoverage } from "@/domain/map-heatmap";

/** Colour stops shared by the heatmap layer and its legend, low to high density. */
export const HEAT_RAMP: readonly [number, string][] = [
  [0, "rgba(40, 20, 100, 0)"],
  // Visible from a low density, so a single small site still shows.
  [0.015, "rgba(76, 36, 160, 0.5)"],
  [0.12, "#6d2ab0"],
  [0.3, "#b03490"],
  [0.5, "#e2545a"],
  [0.72, "#f6913a"],
  [0.9, "#fcc94a"],
  [1, "#fef3b4"],
];

/** Dots, heatmap by site count, or heatmap by sourced MW. Lives on the map so it also works in fullscreen. */
export function MapViewControl({ view, onChange, coverage, disabled }: { view: MapView; onChange: (view: MapView) => void; coverage: MwCoverage; disabled?: boolean }) {
  const gradient = `linear-gradient(to right, ${HEAT_RAMP.slice(1).map(([stop, colour]) => `${colour} ${Math.round(stop * 100)}%`).join(", ")})`;
  return <div className="map-view-control">
    <div className="map-view-switch" role="group" aria-label="Map view">
      {MAP_VIEWS.map(option => <button key={option} type="button" aria-pressed={view === option} disabled={disabled} onClick={() => onChange(option)} aria-label={MAP_VIEW_LABELS[option].label}><span className="map-view-long">{MAP_VIEW_LABELS[option].label}</span><span className="map-view-short" aria-hidden="true">{MAP_VIEW_LABELS[option].short}</span></button>)}
    </div>
    {view !== "dots" && <div className="map-heat-legend">
      <div className="map-heat-scale"><span>{view === "heatmap" ? "Fewer sites" : "Less MW"}</span><span className="map-heat-bar" style={{ background: gradient }} aria-hidden="true" /><span>{view === "heatmap" ? "More sites" : "More MW"}</span></div>
      {view === "heatmap"
        ? <p className="map-heat-hint">Each mapped site counts once. Switch to Dots to pick a site.</p>
        : <details className="map-heat-note">
          <summary><span>{mwCoverageLabel(coverage)}</span><Info size={12} aria-label="About this mode" /></summary>
          <p>{MW_MODE_NOTE}</p>
        </details>}
    </div>}
  </div>;
}
