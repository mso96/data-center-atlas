import type { DataCenterRepository } from "./repository";
import { coverage } from "../domain/countries";
import { buildAtlasInsights, type AtlasInsights, type InsightSite } from "../domain/insights";
import type { DataCenterFilters } from "../domain/data-center";

/** Insights for the public atlas. Same visible set as the header: mapped, and the open country when one is set. */
export async function loadAtlasInsights(repository: DataCenterRepository): Promise<AtlasInsights> {
  return (await loadInsightsPage(repository)).atlas;
}

/** The atlas charts plus the IDs of the same visible sites, so the energy snapshots are counted against what is on the map now. */
export async function loadInsightsPage(repository: DataCenterRepository): Promise<{ atlas: AtlasInsights; visibleIds: string[] }> {
  const filters: DataCenterFilters = { mappedOnly: true, ...(coverage ? { countryCode: coverage.code } : {}) };
  const sites = await repository.listFacilityMetrics(filters);
  const insightSites: InsightSite[] = sites.map(site => ({
    powerCapacityMw: site.powerCapacityMw,
    glances: site.glances,
    operator: site.operator,
    city: site.city,
    address: site.address,
    status: site.status,
  }));
  return { atlas: buildAtlasInsights(insightSites), visibleIds: sites.map(site => site.id) };
}
