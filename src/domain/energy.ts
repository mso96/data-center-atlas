/** UK Power Networks and EPC/DEC snapshots: chart rows for /insights and sourced facts for facility pages.
 * Every number comes from a snapshot file in src/data/insights/snapshots (see NOTES.md there).
 * Rounding happens in the label only. */
import type { ChartRow } from "./insights";
import { formatCount } from "./header-stats";

export interface UkpnSource { dataset: string; title: string; url: string; modified: string; licence: string }

export interface DemandProfileSnapshot {
  source: UkpnSource & { retrieved: string; attribution: string };
  period: { first: string; last: string; timezone: string };
  records: number;
  sites: number;
  sitesByType: Record<string, number>;
  sitesByVoltage: Record<string, number>;
  meanUtilisation: number;
  aboveOne: { records: number; sites: number };
  byHour: { hour: number; mean: number; colocated: number | null; enterprise: number | null }[];
  byYear: { year: number; records: number; mean: number; colocated: number | null; enterprise: number | null }[];
}

export interface GspSnapshot {
  name: string;
  floc: string | null;
  atlasSites: number;
  overview: { name: string; maxObservedMw: number | null; assetImportLimitMw: number | null; importUtilisationPercent: number | null; technicalLimitsAvailable: string | null } | null;
  largeDemand: { largeDemand: { projects: number; kva: number }; distributedEnergy: { projects: number; kva: number } };
  gbPeakForecastMw: { first: { year: string; mw: number | null }; last: { year: string; mw: number | null } } | null;
  carbon: { name: string; blendedMean: number | null; blendedHalfHours: number; halfHours: number; nesoForecastMean: number | null } | null;
}

export interface NetworkSnapshot {
  retrieved: string;
  licence: string;
  attribution: string;
  sources: Record<string, UkpnSource>;
  carbonWindow: { first: string; last: string };
  licenceAreaCarbon: Record<string, number | null>;
  gsps: GspSnapshot[];
  largeDemandTotals: { projects: number; byType: { type: string; projects: number; kva: number }[]; byLicenceArea: { area: string; projects: number; kva: number }[] };
  ltds6Totals: { status: string; substations: number; applications: number }[];
  queue: { technology: string; status: string; mw: number }[];
  dataCentresByLocalAuthority: { localAuthority: string; county: string; operationalMva: number | null; pipelineMva: number | null }[];
}

export interface SiteGrid {
  gsps: string[];
  licenceArea: string;
  primary: {
    name: string; gsp: string; demandRag: string | null; unutilisedPercent: number | null;
    heatmap: { name: string; demandAvailableMw: number | null; demandConstraint: string | null } | null;
    newDemandApplications: number | null;
  } | null;
}
export interface SiteGridSnapshot { retrieved: string; sites: Record<string, SiteGrid> }

export interface Certificate {
  number: string; url: string; kind: string; address: string; band: string | null; registered: string; validUntil: string | null;
  floorAreaM2: number | null; propertyType: string | null;
  assetRating?: number | null;
  operationalRating?: number | null; electricityKwhPerM2?: number | null; heatingKwhPerM2?: number | null; electricityKwh?: number | null;
}
export interface CertificateSnapshot {
  retrieved: string;
  reviewedAt: string;
  source: { name: string; url: string; licence: string; attribution: string };
  coverage: { visibleSites: number; searched: number; withCandidates: number; matched: number };
  sites: Record<string, { basis: "named" | "address"; note?: string; certificates: Certificate[] }>;
}

const number = (digits: number) => new Intl.NumberFormat("en-GB", { maximumFractionDigits: digits, minimumFractionDigits: digits });
export const formatPercent = (proportion: number, digits = 1) => `${number(digits).format(proportion * 100)}%`;
export const formatMva = (kva: number) => `${new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 }).format(kva / 1000)} MVA`;
export const formatMw = (mw: number) => `${new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 }).format(mw)} MW`;
export const formatCarbon = (grams: number) => `${new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 }).format(grams)} gCO₂/kWh`;
const plural = (count: number, one: string, many = `${one}s`) => `${formatCount(count)} ${count === 1 ? one : many}`;

function withShare(rows: Omit<ChartRow, "share">[]): ChartRow[] {
  const max = Math.max(0, ...rows.map(row => row.value));
  return rows.map(row => ({ ...row, share: max > 0 ? row.value / max : 0 }));
}

/** Mean half-hourly utilisation for each local hour of the day, all profiled sites together. */
export function demandHourRows(profile: DemandProfileSnapshot): ChartRow[] {
  return withShare(profile.byHour.map(hour => ({
    label: String(hour.hour).padStart(2, "0"),
    value: hour.mean,
    valueLabel: formatPercent(hour.mean),
  })));
}

/** Calendar-year means, with the co-located and enterprise means in the note. */
export function demandYearRows(profile: DemandProfileSnapshot): ChartRow[] {
  return withShare(profile.byYear.map(year => ({
    label: String(year.year),
    value: year.mean,
    valueLabel: formatPercent(year.mean),
    note: [year.colocated !== null ? `Co-located ${formatPercent(year.colocated)}` : null, year.enterprise !== null ? `enterprise ${formatPercent(year.enterprise)}` : null].filter(Boolean).join(" · "),
  })));
}

/** The flattest and the busiest hour, and how far apart they are, in percentage points. */
export function demandSwing(profile: DemandProfileSnapshot): { low: { hour: number; mean: number }; high: { hour: number; mean: number }; points: number } {
  const sorted = [...profile.byHour].sort((a, b) => a.mean - b.mean);
  const low = sorted[0], high = sorted[sorted.length - 1];
  return { low: { hour: low.hour, mean: low.mean }, high: { hour: high.hour, mean: high.mean }, points: (high.mean - low.mean) * 100 };
}

/** GSPs that serve atlas sites, by the share of import capacity UKPN says is used. GSPs with no figure are left out. */
export function gspUtilisationRows(network: NetworkSnapshot): ChartRow[] {
  return withShare(network.gsps
    .filter(gsp => gsp.overview?.importUtilisationPercent !== null && gsp.overview?.importUtilisationPercent !== undefined)
    .sort((a, b) => b.overview!.importUtilisationPercent! - a.overview!.importUtilisationPercent! || a.name.localeCompare(b.name, "en-GB"))
    .map(gsp => ({
      label: gsp.name,
      value: gsp.overview!.importUtilisationPercent!,
      valueLabel: `${number(0).format(gsp.overview!.importUtilisationPercent!)}%`,
      note: [
        plural(gsp.atlasSites, "atlas site"),
        gsp.overview!.maxObservedMw !== null && gsp.overview!.assetImportLimitMw !== null ? `peak ${formatMw(gsp.overview!.maxObservedMw)} of ${formatMw(gsp.overview!.assetImportLimitMw)}` : null,
        gsp.overview!.technicalLimitsAvailable ? `technical limits ${gsp.overview!.technicalLimitsAvailable.toLowerCase()}` : null,
      ].filter(Boolean).join(" · "),
    })));
}

/** Committed large-demand projects (5 MVA and above, demand only) under each GSP that serves atlas sites. */
export function largeDemandRows(network: NetworkSnapshot): ChartRow[] {
  return withShare(network.gsps
    .filter(gsp => gsp.largeDemand.largeDemand.projects > 0)
    .sort((a, b) => b.largeDemand.largeDemand.kva - a.largeDemand.largeDemand.kva || a.name.localeCompare(b.name, "en-GB"))
    .map(gsp => ({
      label: gsp.name,
      value: gsp.largeDemand.largeDemand.kva,
      valueLabel: formatMva(gsp.largeDemand.largeDemand.kva),
      note: `${plural(gsp.largeDemand.largeDemand.projects, "project")} · ${plural(gsp.atlasSites, "atlas site")}`,
    })));
}

export function largeDemandSummary(network: NetworkSnapshot): { atlasProjects: number; atlasKva: number; allProjects: number; allKva: number; gsps: number } {
  const demand = network.largeDemandTotals.byType.find(row => row.type === "Large Demand") ?? { projects: 0, kva: 0 };
  return {
    atlasProjects: network.gsps.reduce((sum, gsp) => sum + gsp.largeDemand.largeDemand.projects, 0),
    atlasKva: network.gsps.reduce((sum, gsp) => sum + gsp.largeDemand.largeDemand.kva, 0),
    allProjects: demand.projects, allKva: demand.kva, gsps: network.gsps.length,
  };
}

/** Mean blended carbon intensity over the window, for GSPs that serve atlas sites and have blended values. */
export function carbonRows(network: NetworkSnapshot): ChartRow[] {
  return withShare(network.gsps
    .filter(gsp => gsp.carbon?.blendedMean !== null && gsp.carbon?.blendedMean !== undefined)
    .sort((a, b) => b.carbon!.blendedMean! - a.carbon!.blendedMean! || a.name.localeCompare(b.name, "en-GB"))
    .map(gsp => ({
      label: gsp.name,
      value: gsp.carbon!.blendedMean!,
      valueLabel: formatCarbon(gsp.carbon!.blendedMean!),
      note: `${formatCount(gsp.carbon!.blendedHalfHours)} of ${formatCount(gsp.carbon!.halfHours)} half-hours have a blended value · ${plural(gsp.atlasSites, "atlas site")}`,
    })));
}

/** UKPN's own data-centre capacity by local authority. `kind` picks operational or pipeline; empty cells are left out. */
export function localAuthorityRows(network: NetworkSnapshot, kind: "operationalMva" | "pipelineMva", limit = 8): ChartRow[] {
  const rows = network.dataCentresByLocalAuthority.filter(row => (row[kind] ?? 0) > 0)
    .sort((a, b) => b[kind]! - a[kind]! || a.localAuthority.localeCompare(b.localAuthority, "en-GB"));
  const mva = (value: number) => `${new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 }).format(value)} MVA`;
  const head: Omit<ChartRow, "share">[] = rows.slice(0, limit).map(row => ({ label: row.localAuthority, value: row[kind]!, valueLabel: mva(row[kind]!) }));
  const rest = rows.slice(limit);
  if (rest.length) {
    const value = rest.reduce((sum, row) => sum + row[kind]!, 0);
    head.push({ label: "All other areas", value, valueLabel: mva(value), note: plural(rest.length, "local authority", "local authorities") });
  }
  return withShare(head);
}

export function localAuthorityTotals(network: NetworkSnapshot): { operationalMva: number; pipelineMva: number; areas: number } {
  return network.dataCentresByLocalAuthority.reduce((sum, row) => ({
    operationalMva: sum.operationalMva + (row.operationalMva ?? 0), pipelineMva: sum.pipelineMva + (row.pipelineMva ?? 0), areas: sum.areas + 1,
  }), { operationalMva: 0, pipelineMva: 0, areas: 0 });
}

/** The UKPN-wide row of the connections-reform queue, by status, as published. */
export function queueRows(network: NetworkSnapshot): ChartRow[] {
  return withShare(network.queue.filter(row => row.technology === "UKPN")
    .sort((a, b) => b.mw - a.mw)
    .map(row => ({ label: row.status, value: row.mw, valueLabel: formatMw(row.mw) })));
}

export function ltdsRows(network: NetworkSnapshot): ChartRow[] {
  return withShare([...network.ltds6Totals].sort((a, b) => b.applications - a.applications).map(row => ({
    label: row.status, value: row.applications, valueLabel: formatCount(row.applications), note: plural(row.substations, "substation row"),
  })));
}

/** A sourced fact for a facility's Overview. */
export interface EnergyFact { label: string; value: string; sourceUrl: string; sourceTitle: string }

export function siteGridFacts(siteId: string, grid: SiteGridSnapshot, network: NetworkSnapshot): EnergyFact[] {
  const site = grid.sites[siteId];
  if (!site) return [];
  const facts: EnergyFact[] = [];
  const area = network.sources.gspAreas, primaries = network.sources.primaryAreas;
  facts.push({ label: site.gsps.length > 1 ? "Grid supply points" : "Grid supply point", value: `${site.gsps.join(" and ")} (UK Power Networks, ${site.licenceArea})`, sourceUrl: area.url, sourceTitle: area.title });
  if (site.primary) {
    const parts = [`${site.primary.name}, fed from ${site.primary.gsp}`];
    if (site.primary.demandRag) parts.push(`demand ${site.primary.demandRag.charAt(0).toLowerCase()}${site.primary.demandRag.slice(1)}`);
    if (site.primary.unutilisedPercent !== null) parts.push(`${number(1).format(site.primary.unutilisedPercent)}% capacity unutilised`);
    facts.push({ label: "Primary substation", value: parts.join("; "), sourceUrl: primaries.url, sourceTitle: primaries.title });
    if (site.primary.heatmap?.demandAvailableMw !== null && site.primary.heatmap?.demandAvailableMw !== undefined) {
      facts.push({ label: "Primary demand headroom", value: `${formatMw(site.primary.heatmap.demandAvailableMw)} available at ${site.primary.heatmap.name}${site.primary.heatmap.demandConstraint ? ` (${site.primary.heatmap.demandConstraint.toLowerCase()})` : ""}`, sourceUrl: network.sources.heatmap.url, sourceTitle: network.sources.heatmap.title });
    }
  }
  for (const name of site.gsps) {
    const gsp = network.gsps.find(row => row.name === name);
    if (gsp?.overview?.importUtilisationPercent !== null && gsp?.overview?.importUtilisationPercent !== undefined) {
      const o = gsp.overview;
      facts.push({ label: `${name} import use`, value: `${number(1).format(o.importUtilisationPercent!)}% of import capacity${o.maxObservedMw !== null && o.assetImportLimitMw !== null ? `; peak ${formatMw(o.maxObservedMw)} against an asset limit of ${formatMw(o.assetImportLimitMw)}` : ""}`, sourceUrl: network.sources.gspOverview.url, sourceTitle: network.sources.gspOverview.title });
    }
    if (gsp?.carbon?.blendedMean !== null && gsp?.carbon?.blendedMean !== undefined) {
      facts.push({ label: `${name} carbon intensity`, value: `${formatCarbon(gsp.carbon.blendedMean)} blended mean, ${windowLabel(network.carbonWindow)} (${formatCount(gsp.carbon.blendedHalfHours)} of ${formatCount(gsp.carbon.halfHours)} half-hours)`, sourceUrl: network.sources.carbon.url, sourceTitle: network.sources.carbon.title });
    }
  }
  return facts;
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const windowLabel = (window: { first: string; last: string }) => `${day(window.first)} to ${day(window.last)}`;

export function certificateFacts(siteId: string, snapshot: CertificateSnapshot): { basis: string; note?: string; facts: EnergyFact[] } | null {
  const site = snapshot.sites[siteId];
  if (!site) return null;
  const facts = site.certificates.map(cert => {
    const parts = cert.kind === "DEC"
      ? [cert.operationalRating !== null && cert.operationalRating !== undefined ? `operational rating ${cert.operationalRating}` : null, cert.band ? `band ${cert.band}` : null,
        cert.electricityKwhPerM2 !== null && cert.electricityKwhPerM2 !== undefined ? `${formatCount(cert.electricityKwhPerM2)} kWh/m² electricity a year` : null,
        cert.heatingKwhPerM2 ? `${formatCount(cert.heatingKwhPerM2)} kWh/m² heating fuel` : null,
        cert.electricityKwh ? `${formatCount(cert.electricityKwh)} kWh electricity in the assessment year` : null]
      : [cert.band ? `band ${cert.band}` : null, cert.assetRating !== null && cert.assetRating !== undefined ? `asset rating ${cert.assetRating}` : null];
    parts.push(cert.floorAreaM2 !== null ? `${formatCount(cert.floorAreaM2)} m²` : null, `registered ${day(cert.registered)}`);
    if (cert.validUntil && cert.validUntil < snapshot.retrieved) parts.push(`expired ${day(cert.validUntil)}`);
    return {
      label: `${cert.kind === "DEC" ? "Display energy certificate" : "Energy performance certificate"}: ${cert.address}`,
      value: parts.filter(Boolean).join("; "),
      sourceUrl: cert.url, sourceTitle: `Certificate ${cert.number}`,
    };
  });
  return { basis: site.basis === "named" ? "The certificate address names this data centre or its operator." : "The certificate covers the whole building at this site's published address.", ...(site.note ? { note: site.note } : {}), facts };
}

/** EPC bands across matched sites, one certificate per site (the latest non-domestic EPC). */
export function epcBandRows(snapshot: CertificateSnapshot, visibleIds: ReadonlySet<string>): ChartRow[] {
  const counts = new Map<string, number>();
  for (const [id, site] of Object.entries(snapshot.sites)) {
    if (!visibleIds.has(id)) continue;
    const latest = site.certificates.find(cert => cert.kind === "CEPC" && cert.band);
    if (latest) counts.set(latest.band!, (counts.get(latest.band!) ?? 0) + 1);
  }
  const order = ["A+", "A", "B", "C", "D", "E", "F", "G"];
  return withShare(order.filter(band => counts.has(band)).map(band => ({ label: `Band ${band}`, value: counts.get(band)!, valueLabel: formatCount(counts.get(band)!) })));
}

export interface EnergyCoverage { visible: number; ukpn: number; primary: number; carbon: number; certificates: number; decs: number; certificateCount: number }

/** How many of the currently visible sites gain each kind of energy fact. */
export function energyCoverage(visibleIds: readonly string[], grid: SiteGridSnapshot, network: NetworkSnapshot, certificates: CertificateSnapshot): EnergyCoverage {
  const withCarbon = new Set(network.gsps.filter(gsp => gsp.carbon?.blendedMean !== null && gsp.carbon?.blendedMean !== undefined).map(gsp => gsp.name));
  let ukpn = 0, primary = 0, carbon = 0, certified = 0, decs = 0, certificateCount = 0;
  for (const id of visibleIds) {
    const site = grid.sites[id];
    if (site) {
      ukpn++;
      if (site.primary) primary++;
      if (site.gsps.some(name => withCarbon.has(name))) carbon++;
    }
    const certs = certificates.sites[id];
    if (certs) {
      certified++;
      certificateCount += certs.certificates.length;
      if (certs.certificates.some(cert => cert.kind === "DEC")) decs++;
    }
  }
  return { visible: visibleIds.length, ukpn, primary, carbon, certificates: certified, decs, certificateCount };
}
