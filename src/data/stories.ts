/** The three shareable stories on /insights, built from the visible sites and the bundled snapshots.
 * Same visible set as the header and the insights page: mapped, in the open country. */
import type { DataCenterRepository } from "./repository";
import { coverage } from "../domain/countries";
import type { DataCenterFilters } from "../domain/data-center";
import { certificateSnapshot, networkSnapshot } from "./energy";
import ownershipJson from "./insights/snapshots/ownership.json";
import { comparisonFactors } from "./comparison-factors";
import { buildHomesLeaderboard, sitePower, type HomesSite, type HomesSummary } from "../domain/homes";
import { buildPowerQueue, type PipelineSite, type PowerQueue } from "../domain/power-queue";
import { buildOwnership, type OwnershipSnapshot, type OwnershipSummary } from "../domain/ownership";

export { comparisonFactors };
export const ownershipSnapshot = ownershipJson as unknown as OwnershipSnapshot;

export interface Stories { queue: PowerQueue; homes: HomesSummary; ownership: OwnershipSummary }

export async function loadStories(repository: DataCenterRepository): Promise<Stories> {
  const filters: DataCenterFilters = { mappedOnly: true, ...(coverage ? { countryCode: coverage.code } : {}) };
  const [metrics, features] = await Promise.all([repository.listFacilityMetrics(filters), repository.getMapFeatures(filters)]);
  const names = new Map(features.features.map(feature => [feature.id, { name: feature.properties.name, path: feature.properties.detailPath ?? null }]));
  const factors = comparisonFactors;

  const homesSites: HomesSite[] = [];
  const pipeline: PipelineSite[] = [];
  const ownershipSites = metrics.map(site => {
    const named = names.get(site.id) ?? { name: site.id, path: null };
    const power = sitePower(site.glances, certificateSnapshot.sites[site.id]?.certificates ?? [], factors);
    if (power) homesSites.push({ id: site.id, name: named.name, path: named.path, operator: site.operator, power });
    if (site.status === "planned" || site.status === "under-construction") pipeline.push({ id: site.id, name: named.name, path: named.path, status: site.status, glances: site.glances });
    const mw = power && (power.basis === "it-power" || power.basis === "site-power") ? power.mw : null;
    return { id: site.id, operator: site.operator, mw, name: named.name, path: named.path };
  });

  return {
    queue: buildPowerQueue(networkSnapshot, pipeline, factors),
    homes: buildHomesLeaderboard(homesSites, metrics.length),
    ownership: buildOwnership(ownershipSites, ownershipSnapshot),
  };
}
