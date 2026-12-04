/** Shared contract. All unknown values are explicit nulls, never invented zeroes. */
export type FacilityStatus = "planned" | "under-construction" | "operational" | "closed";
export type TierLevel = "I" | "II" | "III" | "IV";
/** How exactly a reviewed pin places the facility:
 * `building`, on the building, from an official map; `site`, the site point in an official register
 * (e.g. an Environment Agency permit grid reference), shared by buildings on one campus;
 * `postcode`, the centroid of the official address's postcode. */
export const locationPrecisions = ["building", "site", "postcode"] as const;
export type LocationPrecision = typeof locationPrecisions[number];

export interface DataCenter {
  id: string;
  sourceId: string | null;
  name: string;
  operator: string | null;
  /** ISO 3166-1 alpha-2, uppercase when known. */
  countryCode: string | null;
  country: string | null;
  city: string | null;
  address: string | null;
  /** WGS84 decimal degrees: latitude [-90, 90], longitude [-180, 180]. */
  latitude: number | null;
  longitude: number | null;
  /** Set by review; absent or null for imported coordinates nobody has checked. */
  locationPrecision?: LocationPrecision | null;
  /** The official page a `building` or `site` pin was taken from. */
  locationSource?: string | null;
  description: string | null;
  imageUrl: string | null;
  status: FacilityStatus | null;
  /** Megawatts (MW); null is unknown, not zero. */
  powerCapacityMw: number | null;
  /** Square meters (m²). */
  facilityAreaSqM: number | null;
  tier: { level: TierLevel | null; certification: string | null } | null;
  /** Dimensionless power usage effectiveness ratio. */
  pue: number | null;
  /** Four-digit calendar year operations began. */
  operationalYear: number | null;
  sourceUrl: string | null;
  /** Source-provided ISO 8601 date or timestamp; never the import time. */
  sourceUpdatedAt: string | null;
  /** ISO 8601 UTC timestamp when this record was imported. */
  importedAt: string;
  isDemo: boolean;
}

/** Omitted, null, or blank filters mean unrestricted. Fields combine with AND. */
export interface DataCenterFilters {
  /** Server-enforced by the public explorer; imports retain ungeolocated records. */
  mappedOnly?: boolean;
  search?: string | null;
  countryCode?: string | null;
  city?: string | null;
  operator?: string | null;
  status?: FacilityStatus | null;
}

const statusLabels: Record<FacilityStatus, string> = { planned: "Planned", "under-construction": "Under construction", operational: "Operational", closed: "Closed" };
/** Reader-facing name of a facility stage, e.g. "Under construction" for `under-construction`. */
export function statusLabel(status: string): string {
  return statusLabels[status as FacilityStatus] ?? status.replaceAll("-", " ");
}
/** Label of an active filter value: country names for codes, stage names for statuses. */
export function filterLabel(key: keyof DataCenterFilters, value: string, countries: { code: string; name: string }[] = []): string {
  if (key === "countryCode") return countries.find(country => country.code === value)?.name ?? value;
  return key === "status" ? statusLabel(value) : value;
}

const hostname = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; } };
/** Where a reviewed pin's position comes from, for the facility's location tab. Null when it was not reviewed. */
export function locationNote({ locationPrecision, locationSource }: Pick<DataCenter, "locationPrecision" | "locationSource">): string | null {
  const source = locationSource ? hostname(locationSource) : null;
  const register = source === "environment.data.gov.uk" ? "the Environment Agency permit for this site" : source;
  switch (locationPrecision) {
    case "building": return `The pin marks the building itself${register ? `, placed from ${register}` : ""}.`;
    case "site": return `The pin marks the site location recorded in ${register ?? "an official register"}. Where a site has several buildings, they share this point.`;
    case "postcode": return "The pin marks the postcode of the address published by the operator or in a government record, so it can sit a short distance from the building.";
    default: return null;
  }
}

export function hasValidCoordinates<T extends Pick<DataCenter, "latitude" | "longitude">>(
  record: T,
): record is T & { latitude: number; longitude: number } {
  const { latitude, longitude } = record;
  return typeof latitude === "number" && Number.isFinite(latitude)
    && latitude >= -90 && latitude <= 90
    && typeof longitude === "number" && Number.isFinite(longitude)
    && longitude >= -180 && longitude <= 180;
}
