/** The explorer map's display mode and the data behind its heatmaps.
 * Count mode weighs every mapped site as 1. MW mode uses only sites with a published,
 * sourced IT-power figure; a site without one is left out, never estimated. */
import { publishedPowerMw } from "./header-stats";

export type MapView = "dots" | "heatmap" | "heatmap-mw";
export const MAP_VIEWS: readonly MapView[] = ["dots", "heatmap", "heatmap-mw"];
export const MAP_VIEW_PARAM = "view";

/** Unknown or missing values are the default dot view. */
export function parseMapView(params: URLSearchParams): MapView {
  const value = params.get(MAP_VIEW_PARAM)?.trim().toLowerCase();
  return MAP_VIEWS.includes(value as MapView) ? value as MapView : "dots";
}

/** Adds the view to an already serialized explorer query. Dots, the default, adds nothing. */
export function withMapView(query: string, view: MapView): string {
  const params = new URLSearchParams(query);
  params.delete(MAP_VIEW_PARAM);
  if (view !== "dots") params.set(MAP_VIEW_PARAM, view);
  return params.toString();
}

/** The parts of a facility's metrics that can carry a sourced power figure. */
export interface SourcedPowerInput {
  /** Verified glance facts from a reviewed research profile. Every such fact cites at least one source. */
  glances: readonly { glance: string; value: string }[];
}

/** Megawatts from the site's verified `itPower` fact, when it states one single-site figure.
 * The facility record's own MW field is ignored: it is imported without a source.
 * Null (left out of MW mode) when there is no fact, the fact is a campus or multi-site total,
 * it is not in watts, or it is zero. */
export function sourcedMegawatts(site: SourcedPowerInput): number | null {
  const fact = site.glances.find(glance => glance.glance === "itPower");
  if (!fact) return null;
  const mw = publishedPowerMw(fact.value);
  return mw !== null && mw > 0 ? mw : null;
}

/** Sourced MW by facility id, only for sites that have one. */
export function sourcedMegawattsById(sites: readonly (SourcedPowerInput & { id: string })[]): Map<string, number> {
  const byId = new Map<string, number>();
  for (const site of sites) {
    const mw = sourcedMegawatts(site);
    if (mw !== null) byId.set(site.id, mw);
  }
  return byId;
}

export interface HeatmapSite {
  id: string;
  coordinates: [number, number];
  /** Published IT power, when the site has a sourced figure. */
  sourcedMw?: number | null;
}

export interface HeatmapPoint {
  type: "Feature";
  id: string;
  geometry: { type: "Point"; coordinates: [number, number] };
  properties: { id: string; weight: number };
}

/** Points for the heatmap. Count: every site, weight 1. MW: only sourced figures, weight = MW. */
export function heatmapPoints(sites: readonly HeatmapSite[], mode: Exclude<MapView, "dots">): HeatmapPoint[] {
  const points: HeatmapPoint[] = [];
  for (const site of sites) {
    const mw = site.sourcedMw;
    const weight = mode === "heatmap" ? 1 : typeof mw === "number" && Number.isFinite(mw) && mw > 0 ? mw : null;
    if (weight === null) continue;
    points.push({ type: "Feature", id: site.id, geometry: { type: "Point", coordinates: site.coordinates }, properties: { id: site.id, weight } });
  }
  return points;
}

export interface MwCoverage { withMw: number; total: number; mw: number }

export function mwCoverage(sites: readonly HeatmapSite[]): MwCoverage {
  const points = heatmapPoints(sites, "heatmap-mw");
  return { withMw: points.length, total: sites.length, mw: points.reduce((sum, point) => sum + point.properties.weight, 0) };
}

const count = (value: number) => new Intl.NumberFormat("en-GB").format(value);

/** e.g. "Based on 45 of 239 sites with published capacity". */
export function mwCoverageLabel({ withMw, total }: Pick<MwCoverage, "withMw" | "total">): string {
  return `Based on ${count(withMw)} of ${count(total)} ${total === 1 ? "site" : "sites"} with published capacity`;
}

export const MW_MODE_NOTE = "Weighted by each site’s published IT power (MW), from a cited source. Sites without a published MW figure, or with only a campus or multi-site total, are not shown in this mode. Nothing is estimated.";

export const MAP_VIEW_LABELS: Record<MapView, { label: string; short: string }> = {
  dots: { label: "Dots", short: "Dots" },
  heatmap: { label: "Heatmap: sites", short: "Sites" },
  "heatmap-mw": { label: "Heatmap: MW", short: "MW" },
};
