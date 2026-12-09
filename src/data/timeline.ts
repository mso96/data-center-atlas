import type { DataCenterRepository } from "./repository";
import { coverage } from "../domain/countries";
import type { DataCenterFilters } from "../domain/data-center";
import { buildTimeline, type Timeline } from "../domain/timeline";

/** The timeline of the visible sites: same set as the header, the map and /insights (mapped, in the open country). */
export async function loadTimeline(repository: DataCenterRepository, currentYear = new Date().getUTCFullYear()): Promise<Timeline> {
  const filters: DataCenterFilters = { mappedOnly: true, ...(coverage ? { countryCode: coverage.code } : {}) };
  const [metrics, features] = await Promise.all([repository.listFacilityMetrics(filters), repository.getMapFeatures(filters)]);
  return buildTimeline(metrics, features.features, currentYear);
}
