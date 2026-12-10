/** Rows and columns for every AG Grid table on the insights pages. Pure and serializable: the server pages build
 * them, the client grid (and its server-rendered fallback table) shows them. No new figures are computed here;
 * each row is the published value the chart beside it already uses. */
import type { ChartRow } from "../../domain/insights";
import type { NetworkSnapshot } from "../../domain/energy";
import type { OwnershipSiteRow, OwnershipSummary } from "../../domain/ownership";
import type { DesnzArea, DesnzYear } from "../../domain/official-figures";
import type { GridColumn, GridRow } from "./grid-types";

/** Where a row of the ownership table points: the owner tree on the site's own page. */
export const ownershipHref = (path: string | null | undefined) => path ? `${path}#ownership` : null;

/** The ownership table: one row per traced site, linking to its `#ownership` section, with how many traced
 * sites its ultimate owner has, so the table can be sorted by owner size. The counts are the summary's owner
 * counts (the "By owner" bars): individuals are not an owner company, so a site owned only by individuals has
 * no count, and a shared-control site shows its largest owner. */
export function ownershipTableRows(sites: readonly OwnershipSiteRow[], owners: OwnershipSummary["owners"]): GridRow[] {
  const counts = new Map<string, number>();
  for (const owner of owners) {
    const key = owner.name.toLowerCase();
    counts.set(key, Math.max(counts.get(key) ?? 0, owner.sites));
  }
  return sites.map(site => ({
    name: site.name, path: ownershipHref(site.path), operatingCompany: site.operatingCompany,
    owner: site.owner, country: site.country,
    ownerSites: Math.max(0, ...site.owner.split(" · ").map(owner => counts.get(owner.toLowerCase()) ?? 0)) || null,
    mw: site.mw,
  }));
}

/** Every owner company (individuals excluded) with its traced sites: the full list behind the top-owners bars. */
export function ownerTableRows(owners: OwnershipSummary["owners"]): GridRow[] {
  return owners.map(owner => ({ owner: owner.name, country: owner.country, sites: owner.sites }));
}

/** UKPN's data-centre capacity by council area, as published (MVA). */
export function areaTableRows(network: Pick<NetworkSnapshot, "dataCentresByLocalAuthority">): GridRow[] {
  return network.dataCentresByLocalAuthority.map(row => ({
    area: row.localAuthority, county: row.county, operational: row.operationalMva, pipeline: row.pipelineMva,
  }));
}

export interface OperatorPower { operator: string; sites: number; powerSites: number; mw: number }

/** Every operator on the map with a published IT-power figure: the full list behind the top-eight power bars. */
export function operatorPowerTableRows(operators: readonly OperatorPower[]): GridRow[] {
  return operators.filter(row => row.powerSites > 0)
    .sort((a, b) => b.mw - a.mw || a.operator.localeCompare(b.operator, "en-GB"))
    .map(row => ({ operator: row.operator, mw: row.mw, powerSites: row.powerSites, sites: row.sites }));
}

/** UKPN's connections-reform generation queue, one row per status, a column per technology as published. */
export const queueTechnologies = [
  { technology: "UKPN", field: "total" },
  { technology: "Solar", field: "solar" },
  { technology: "Battery", field: "battery" },
  { technology: "Onshore Wind", field: "wind" },
] as const;

export function queueTableRows(queue: NetworkSnapshot["queue"]): GridRow[] {
  const statuses = [...new Set(queue.map(row => row.status))];
  return statuses.map(status => {
    const row: GridRow = { status };
    for (const { technology, field } of queueTechnologies) row[field] = queue.find(entry => entry.status === status && entry.technology === technology)?.mw ?? null;
    return row;
  }).sort((a, b) => (Number(b.total) || 0) - (Number(a.total) || 0));
}

export function ltdsTableRows(totals: NetworkSnapshot["ltds6Totals"]): GridRow[] {
  return [...totals].sort((a, b) => b.applications - a.applications).map(row => ({ status: row.status, applications: row.applications, substations: row.substations }));
}

export function desnzYearTableRows(years: readonly DesnzYear[]): GridRow[] {
  return years.map(year => ({ year: String(year.year), twh: year.twh, gridShare: year.gridShare, sites: year.sites }));
}

export function desnzAreaTableRows(areas: readonly DesnzArea[]): GridRow[] {
  return areas.map(area => ({ area: area.area, twh: area.twh2024, gridShare: area.gridShare2024, sites: area.sites2024 }));
}

export function nesoTableRows(points: readonly { financialYear: number; twh: number }[]): GridRow[] {
  return points.map(point => ({ year: String(point.financialYear), twh: point.twh }));
}

/** The AI power queue chart as a table. Rows mix MVA (connections) and MW (generation, published power): the unit is
 * its own column. MVA is shown in whole units, as the chart labels it; MW keeps the chart's one decimal. */
export function powerQueueTableRows(rows: readonly ChartRow[]): GridRow[] {
  return rows.map(row => {
    const mva = row.valueLabel.endsWith(" MVA");
    return { label: row.label, value: mva ? Math.round(row.value) : row.value, unit: mva ? "MVA" : "MW", note: row.note ?? null };
  });
}

export const tableColumns = {
  homes: [
    { field: "rank", header: "#", format: "count", flex: 0.5, minWidth: 64 },
    { field: "name", header: "Data centre", linkField: "path", flex: 2.4, minWidth: 190 },
    { field: "operator", header: "Operator", minWidth: 140 },
    { field: "homes", header: "Homes", format: "count", prefixField: "homesPrefix", minWidth: 130 },
    { field: "mw", header: "MW", format: "decimal", minWidth: 90 },
    { field: "basis", header: "Based on", minWidth: 140 },
    { field: "published", header: "Published figure", minWidth: 150 },
  ],
  ownership: [
    { field: "name", header: "Data centre", linkField: "path", flex: 2.4, minWidth: 190 },
    { field: "operatingCompany", header: "Operating company", minWidth: 180 },
    { field: "owner", header: "Ultimate owner", minWidth: 180 },
    { field: "country", header: "Owner’s country", minWidth: 150 },
    { field: "ownerSites", header: "Owner’s sites", format: "count", minWidth: 145 },
    { field: "mw", header: "MW", format: "decimal", minWidth: 90 },
  ],
  owners: [
    { field: "owner", header: "Ultimate owner", flex: 2.4, minWidth: 190 },
    { field: "country", header: "Owner’s country", minWidth: 150 },
    { field: "sites", header: "Traced sites", format: "count", minWidth: 110 },
  ],
  areas: [
    { field: "area", header: "Council area", flex: 2, minWidth: 170 },
    { field: "county", header: "County", minWidth: 140 },
    { field: "operational", header: "Connected today (MVA)", format: "count", minWidth: 150 },
    { field: "pipeline", header: "Waiting to connect (MVA)", format: "count", minWidth: 160 },
  ],
  operatorPower: [
    { field: "operator", header: "Operator", flex: 2.2, minWidth: 150 },
    { field: "mw", header: "IT power (MW)", format: "megawatts", minWidth: 125 },
    { field: "powerSites", header: "Sites with a figure", format: "count", minWidth: 140 },
    { field: "sites", header: "Sites on the map", format: "count", minWidth: 130 },
  ],
  queue: [
    { field: "status", header: "Status", flex: 3, minWidth: 180 },
    { field: "total", header: "UKPN row (MW)", format: "count", minWidth: 125 },
    { field: "solar", header: "Solar (MW)", format: "count", minWidth: 110 },
    { field: "battery", header: "Battery (MW)", format: "count", minWidth: 115 },
    { field: "wind", header: "Onshore wind (MW)", format: "count", minWidth: 145 },
  ],
  ltds: [
    { field: "status", header: "Status", flex: 3, minWidth: 180 },
    { field: "applications", header: "Applications", format: "count", minWidth: 120 },
    { field: "substations", header: "Substation rows", format: "count", minWidth: 130 },
  ],
  desnzYears: [
    { field: "year", header: "Year", flex: 0.8, minWidth: 80 },
    { field: "twh", header: "TWh", format: "decimal2", minWidth: 90 },
    { field: "gridShare", header: "Share of GB grid", format: "percent1", minWidth: 130 },
    { field: "sites", header: "Sites metered", format: "count", minWidth: 120 },
  ],
  desnzAreas: [
    { field: "area", header: "Area", flex: 2, minWidth: 160 },
    { field: "twh", header: "TWh", format: "decimal2", minWidth: 90 },
    { field: "gridShare", header: "Share of area’s grid", format: "percent1", minWidth: 150 },
    { field: "sites", header: "Sites", format: "count", minWidth: 80 },
  ],
  neso: [
    { field: "year", header: "Financial year", flex: 1, minWidth: 120 },
    { field: "twh", header: "Forecast (TWh)", format: "decimal2", minWidth: 130 },
  ],
  powerQueue: [
    { field: "label", header: "Capacity", flex: 3, minWidth: 180 },
    { field: "value", header: "Amount", format: "decimal", minWidth: 100 },
    { field: "unit", header: "Unit", flex: 0.6, minWidth: 70 },
    { field: "note", header: "Note", flex: 2.4, minWidth: 220 },
  ],
} satisfies Record<string, GridColumn[]>;
