import type { DataCenter, DataCenterFilters, FacilityStatus } from "../domain/data-center";

export interface Pagination {
  /** One-based; defaults to 1. */
  page?: number;
  /** Integer 1–100; defaults to 20. Invalid pagination throws RangeError. */
  pageSize?: number;
}
export type PublicFacility = DataCenter & {
  detailPath?: string;
  /** The imported coordinates are known to be wrong; the facility stays public without a pin. */
  locationWithheld?: boolean;
};
export type FacilityListItem = PublicFacility & {
  /** Derived from completed research with verified facts; never imported as a source claim. */
  sourceVerified?: boolean;
};
export interface FacilityPage {
  items: FacilityListItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}
export interface FilterOptions {
  /** `comingSoon` countries are listed but not selectable (see domain/countries). */
  countries: { code: string; name: string; comingSoon?: boolean }[];
  cities: string[];
  operators: string[];
  statuses: FacilityStatus[];
}
export interface MapFeature {
  type: "Feature";
  id: string;
  geometry: { type: "Point"; /** GeoJSON order: [longitude, latitude]. */ coordinates: [number, number] };
  properties: Pick<DataCenter, "id" | "name" | "operator" | "status" | "isDemo"> & { /** The facility page, e.g. /united-kingdom/equinix-ld8. */ detailPath?: string;
    /** Published IT power from a verified, sourced research fact (see domain/map-heatmap). Absent when there is none. */ sourcedMw?: number };
}
export interface MapFeatures {
  type: "FeatureCollection";
  features: MapFeature[];
  /** All matches, including records that cannot be placed on the map. */
  matchingCount: number;
  missingCoordinatesCount: number;
}
export interface FacilityMetrics {
  id: string;
  /** Megawatts already, from the facility record. Null when that record has no figure. */
  powerCapacityMw: number | null;
  /** Verified At a glance facts from a reviewed profile. Empty when the site has none. */
  glances: { glance: string; value: string; /** The fact's own label, e.g. "Campus power". */ label?: string }[];
  /** Displayed operator, after the same placeholder cleanup as the filters. */
  operator: string | null;
  /** Displayed town, including reviewed city corrections. */
  city: string | null;
  /** Displayed address, including reviewed address corrections. */
  address: string | null;
  status: FacilityStatus | null;
}
export interface DataCenterRepository {
  /** Source-verified profiles first, then stable internal ID within each group.
   * Demo records have no research verification. Search is case-insensitive: the phrase, or every word in any order. */
  list(filters?: DataCenterFilters, pagination?: Pagination): Promise<FacilityPage>;
  getById(id: string): Promise<PublicFacility | null>;
  getByPath(path: string): Promise<PublicFacility | null>;
  /** Distinct sorted values within the supplied filters; unknowns excluded. */
  getFilterOptions(filters?: DataCenterFilters): Promise<FilterOptions>;
  /** All matching geolocated records, independent of list pagination. */
  getMapFeatures(filters?: DataCenterFilters): Promise<MapFeatures>;
  /** One row per matching facility, including reviewed glance facts used for header totals. */
  listFacilityMetrics(filters?: DataCenterFilters): Promise<FacilityMetrics[]>;
}
