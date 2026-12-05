import type { DataCenterRepository } from "./repository";
import { coverage } from "../domain/countries";
import { buildHeaderStats, type HeaderStatsModel } from "../domain/header-stats";
import type { DataCenterFilters } from "../domain/data-center";

/** Figures for the public atlas header. Same visible set as the explorer: mapped, and the open country when one is set. */
export async function loadHeaderStats(repository: DataCenterRepository, mode: "demo" | "imported"): Promise<HeaderStatsModel> {
  const filters: DataCenterFilters = { mappedOnly: true, ...(coverage ? { countryCode: coverage.code } : {}) };
  const [sites, options] = await Promise.all([
    repository.listFacilityMetrics(filters),
    repository.getFilterOptions(filters),
  ]);
  return buildHeaderStats({
    sites,
    operators: options.operators.length,
    places: options.cities.length,
    countryName: coverage?.name ?? null,
    includeGrid: mode === "imported" && coverage?.code === "GB",
  });
}
