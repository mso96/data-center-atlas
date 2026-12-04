import type { MapFeature } from "../data/repository";

/** Sites closer than this share one map marker: at the map's maximum zoom they would overlap,
 * so zooming cannot separate them. Campuses often share one postcode or permit point. */
export const STACK_TOLERANCE_METRES = 10;

export interface StackProperties {
  /** The site's id, or `stack:<first id>` for a marker that stands for several sites. */
  id: string;
  /** Number of sites behind the marker; summed by the map's clusters, so counts are sites, not markers. */
  count: number;
  name: string;
  operator: string | null;
}
export interface StackFeature {
  type: "Feature";
  id: string;
  geometry: { type: "Point"; coordinates: [number, number] };
  properties: StackProperties;
}
export interface StackedFeatures {
  features: StackFeature[];
  /** The sites behind each marker id, in name order. */
  sites: Map<string, MapFeature[]>;
}

const rad = (degrees: number) => degrees * Math.PI / 180;
/** Great-circle distance in metres between two [longitude, latitude] points. */
export function distanceMetres([lon1, lat1]: [number, number], [lon2, lat2]: [number, number]): number {
  const h = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Folds sites that sit on (practically) the same point into one marker, so every site stays reachable:
 * the marker carries the site count, and selecting it lists all of them. Single sites pass through. */
export function stackFeatures(features: readonly MapFeature[], tolerance = STACK_TOLERANCE_METRES): StackedFeatures {
  const groups: MapFeature[][] = [];
  // Sorted by longitude, so each site is compared only with neighbours inside the tolerance band.
  const sorted = [...features].sort((a, b) => a.geometry.coordinates[0] - b.geometry.coordinates[0] || a.id.localeCompare(b.id));
  const groupOf = new Map<MapFeature, MapFeature[]>();
  const band = tolerance / 111320 / Math.cos(rad(80)); // degrees of longitude, generous up to 80° latitude
  for (let i = 0; i < sorted.length; i++) {
    const site = sorted[i];
    let group = groupOf.get(site);
    if (!group) { group = [site]; groups.push(group); groupOf.set(site, group); }
    for (let j = i + 1; j < sorted.length && sorted[j].geometry.coordinates[0] - site.geometry.coordinates[0] <= band; j++) {
      const other = sorted[j];
      if (distanceMetres(site.geometry.coordinates, other.geometry.coordinates) > tolerance) continue;
      const otherGroup = groupOf.get(other);
      if (otherGroup === group) continue;
      if (otherGroup) { // merge two groups that a site links (rare: chains of near points)
        for (const member of otherGroup) { group.push(member); groupOf.set(member, group); }
        groups.splice(groups.indexOf(otherGroup), 1);
      } else { group.push(other); groupOf.set(other, group); }
    }
  }
  const sites = new Map<string, MapFeature[]>();
  const stacked = groups.map((group): StackFeature => {
    const members = [...group].sort((a, b) => a.properties.name.localeCompare(b.properties.name) || a.id.localeCompare(b.id));
    const [first] = members;
    const id = members.length === 1 ? first.id : `stack:${first.id}`;
    sites.set(id, members);
    const operators = [...new Set(members.map(m => m.properties.operator).filter((o): o is string => Boolean(o)))];
    return { type: "Feature", id, geometry: { type: "Point", coordinates: first.geometry.coordinates },
      properties: { id, count: members.length,
        name: members.length === 1 ? first.properties.name : `${members.length} sites at this location`,
        operator: members.length === 1 ? first.properties.operator : operators.length === 1 ? operators[0] : null } };
  });
  return { features: stacked, sites };
}

/** What selecting a cluster does: zoom in while that separates its markers, otherwise list its sites.
 * `expansionZoom` is the zoom at which the cluster splits; `markers` are the cluster's leaves. */
export function clusterAction({ expansionZoom, maxZoom, markers }: { expansionZoom: number; maxZoom: number; markers: Pick<StackFeature, "geometry">[] }): "zoom" | "list" {
  if (expansionZoom > maxZoom) return "list";
  const [first, ...rest] = markers;
  // Leaves within the tolerance of each other would land on one spot even after zooming.
  if (first && rest.every(m => distanceMetres(first.geometry.coordinates, m.geometry.coordinates) <= STACK_TOLERANCE_METRES)) return "list";
  return "zoom";
}

/** Every site behind a set of markers (a cluster's leaves), in name order. */
export function sitesOf(markerIds: readonly string[], sites: StackedFeatures["sites"]): MapFeature[] {
  return markerIds.flatMap(id => sites.get(id) ?? [])
    .sort((a, b) => a.properties.name.localeCompare(b.properties.name) || a.id.localeCompare(b.id));
}
