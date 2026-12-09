/** The datasets behind the stories, as flat tables for /data and its CSV and JSON downloads.
 * Everything except the facilities list comes from the snapshots bundled into the build; the facilities list is the same
 * visible set as the map (mapped, in the open country), read from the repository. Nothing is written anywhere. */
import type { DataCenterRepository } from "./repository";
import { coverage } from "../domain/countries";
import type { DataCenterFilters } from "../domain/data-center";
import { siteOwnership, type OwnershipSnapshot } from "../domain/ownership";
import { certificateSnapshot, demandProfile, networkSnapshot, siteGridSnapshot } from "./energy";
import { comparisonFactors } from "./comparison-factors";
import ownershipJson from "./insights/snapshots/ownership.json";
import cca from "./insights/snapshots/cca-data-centres.json";
import desnz from "./insights/snapshots/desnz-gb-electricity.json";
import neso from "./insights/snapshots/neso-data-centre-demand.json";

export type Cell = string | number | boolean | null;
export type Row = Record<string, Cell>;
export type DatasetId = "facilities" | "ownership" | "ukpn-local-authorities" | "ukpn-grid-supply-points" | "ukpn-demand-profile" | "ukpn-site-grid"
  | "energy-certificates" | "desnz-electricity" | "neso-forecast" | "climate-change-agreements" | "comparison-factors";
export const formats = ["csv", "json"] as const;
export type DownloadFormat = (typeof formats)[number];

export interface DatasetInfo {
  id: DatasetId;
  title: string;
  /** One plain sentence: what it is and where it comes from. */
  description: string;
  source: { name: string; url: string };
  licence: string;
  /** When the source was read (ISO date), or null for the live facilities list. */
  retrieved: string | null;
  /** Which story or chart uses it. */
  usedIn: string;
}
export interface Dataset extends DatasetInfo { rows: Row[] }

const ownership = ownershipJson as unknown as OwnershipSnapshot;
const ukpnLicence = "CC BY 4.0. Contains data from UK Power Networks.";
const ogl = "Open Government Licence v3.0";
const sources = networkSnapshot.sources;
/** Facility pages by ID: a permanent redirect to the current page, so IDs in a download stay valid after renames. */
export const facilityLink = (id: string) => `/data-centers/${id}`;

const snapshotInfo: DatasetInfo[] = [
  { id: "ownership", title: "Who owns each data centre", usedIn: "Who owns the UK’s internet?",
    description: "Each traced data centre’s operating company and the owner at the top of its chain, followed through the Companies House register of people with significant control, with parent companies from the Global LEI Index.",
    source: { name: ownership.sources.companiesHouse.name, url: ownership.sources.companiesHouse.url }, licence: `${ogl} (Companies House); GLEIF data ${ownership.sources.gleif.licence}. Names of individuals are not included.`, retrieved: ownership.retrieved },
  { id: "ukpn-local-authorities", title: "Data-centre grid capacity by council area", usedIn: "The AI power queue",
    description: "How much grid capacity UK Power Networks has connected, and has promised but not yet connected, to data centres in each council area of London, the South East and the East of England.",
    source: { name: `UK Power Networks, ${sources.dataCentresByLocalAuthority.title}`, url: sources.dataCentresByLocalAuthority.url }, licence: ukpnLicence, retrieved: networkSnapshot.retrieved },
  { id: "ukpn-grid-supply-points", title: "Substations serving sites on the map", usedIn: "Insights: the grid in London and the South East",
    description: "Each UK Power Networks grid supply point (a big substation) that feeds a site on the map: how busy it is, big projects waiting to connect, its demand forecast and how clean its electricity is.",
    source: { name: "UK Power Networks Open Data Portal", url: "https://ukpowernetworks.opendatasoft.com/" }, licence: ukpnLicence, retrieved: networkSnapshot.retrieved },
  { id: "ukpn-demand-profile", title: "How hard data centres use their grid connection", usedIn: "Insights: how hard data centres use their grid connection",
    description: "The average share of their grid connection that metered data centres in UK Power Networks’ area actually use, by hour of the day and by year.",
    source: { name: `UK Power Networks, ${demandProfile.source.title}`, url: demandProfile.source.url }, licence: ukpnLicence, retrieved: demandProfile.source.retrieved },
  { id: "ukpn-site-grid", title: "Local grid for each site", usedIn: "Facility pages: grid connection",
    description: "For each site on the map inside UK Power Networks’ area, the substations whose published areas contain it and how much spare capacity they report.",
    source: { name: "UK Power Networks Open Data Portal", url: "https://ukpowernetworks.opendatasoft.com/" }, licence: ukpnLicence, retrieved: siteGridSnapshot.retrieved },
  { id: "energy-certificates", title: "Energy certificates matched to sites", usedIn: "Insights: energy certificates, and How many homes?",
    description: "Non-domestic energy performance certificates and display energy certificates from the official register for England and Wales, attached to a site only when the certificate clearly belongs to its building.",
    source: { name: certificateSnapshot.source.name, url: certificateSnapshot.source.url }, licence: `${ogl}. ${certificateSnapshot.source.attribution}.`, retrieved: certificateSnapshot.retrieved },
  { id: "desnz-electricity", title: "Data-centre electricity use in Great Britain", usedIn: "Insights: official figures",
    description: "The government’s measured electricity use by data centres in Great Britain, 2020 to 2024, in total and by region.",
    source: { name: `DESNZ, ${desnz.source.title}`, url: desnz.source.publicationUrl }, licence: ogl, retrieved: desnz.source.retrieved },
  { id: "neso-forecast", title: "NESO ten-year data-centre demand forecast", usedIn: "Insights: official figures",
    description: "The electricity system operator’s modelled yearly electricity demand from data centres, by financial year.",
    source: { name: `NESO, ${neso.source.title}`, url: neso.source.workbookUrl }, licence: "NESO’s own publication; reuse under NESO’s terms.", retrieved: neso.source.retrieved },
  { id: "climate-change-agreements", title: "Climate Change Agreement targets for data centres", usedIn: "Insights: official figures",
    description: "The energy-efficiency targets data centres agreed with the Environment Agency in return for a tax discount, by target period.",
    source: { name: "Environment Agency, Climate Change Agreements", url: cca.source.datasetUrl }, licence: ogl, retrieved: cca.source.retrieved },
  { id: "comparison-factors", title: "Comparison factors", usedIn: "The AI power queue and How many homes?",
    description: "The three official numbers used to turn megawatts into everyday terms: a typical home’s yearly electricity (Ofgem), the UK’s winter peak demand (DUKES) and Hinkley Point C’s output (GOV.UK).",
    source: { name: comparisonFactors.home.source, url: comparisonFactors.home.url }, licence: ogl, retrieved: comparisonFactors.retrieved },
];

export const facilitiesInfo: DatasetInfo = {
  id: "facilities", title: "Data centres on the map", usedIn: "The map and every story",
  description: "Every data centre on the map, with its operator, status, town, address and map position, each checked against the operator’s own website or a UK government record.",
  source: { name: "Data Center Atlas (starting list from Ringmast4r’s Global-Data-Center-Map, reviewed)", url: "https://github.com/Ringmast4r/Global-Data-Center-Map" },
  licence: `Atlas data. The starting list is © Ringmast4r, used under its licence; permit records contain public sector information licensed under the ${ogl}.`, retrieved: null,
};

/** Every dataset described on /data, facilities first. */
export const datasetInfo: DatasetInfo[] = [facilitiesInfo, ...snapshotInfo];

function snapshotRows(id: Exclude<DatasetId, "facilities">): Row[] {
  switch (id) {
    case "ownership":
      return Object.entries(ownership.sites).flatMap(([siteId, site]) => {
        const resolved = siteOwnership(siteId, ownership);
        if (!resolved) return [];
        return [{
          site_id: siteId, facility_page: facilityLink(siteId), operating_company: resolved.operatingCompany, company_number: site.companyNumber,
          match: site.basis === "named" ? "named by operator or permit" : "register name",
          owner: resolved.owners.map(owner => owner.name).join(" · "), owner_country: resolved.country,
          owner_found_via: [...new Set(resolved.owners.map(owner => owner.source))].join(" · "), owner_record: resolved.owners.map(owner => owner.url).join(" "),
        }];
      });
    case "ukpn-local-authorities":
      return networkSnapshot.dataCentresByLocalAuthority.map(row => ({ local_authority: row.localAuthority, county: row.county, connected_mva: row.operationalMva, pipeline_mva: row.pipelineMva }));
    case "ukpn-grid-supply-points":
      return networkSnapshot.gsps.map(gsp => ({
        grid_supply_point: gsp.name, floc: gsp.floc, atlas_sites: gsp.atlasSites,
        import_used_percent: gsp.overview?.importUtilisationPercent ?? null, max_observed_mw: gsp.overview?.maxObservedMw ?? null,
        asset_import_limit_mw: gsp.overview?.assetImportLimitMw ?? null, technical_limits: gsp.overview?.technicalLimitsAvailable ?? null,
        large_demand_projects: gsp.largeDemand.largeDemand.projects, large_demand_kva: gsp.largeDemand.largeDemand.kva,
        gb_peak_forecast_first_year: gsp.gbPeakForecastMw?.first.year ?? null, gb_peak_forecast_first_mw: gsp.gbPeakForecastMw?.first.mw ?? null,
        gb_peak_forecast_last_year: gsp.gbPeakForecastMw?.last.year ?? null, gb_peak_forecast_last_mw: gsp.gbPeakForecastMw?.last.mw ?? null,
        carbon_g_per_kwh: gsp.carbon?.blendedMean ?? null,
      }));
    case "ukpn-demand-profile":
      return [
        ...demandProfile.byHour.map(row => ({ period: "hour of day", value: row.hour, mean_utilisation: row.mean, colocated: row.colocated, enterprise: row.enterprise, half_hours: null })),
        ...demandProfile.byYear.map(row => ({ period: "year", value: row.year, mean_utilisation: row.mean, colocated: row.colocated, enterprise: row.enterprise, half_hours: row.records })),
      ];
    case "ukpn-site-grid":
      return Object.entries(siteGridSnapshot.sites).map(([siteId, site]) => ({
        site_id: siteId, facility_page: facilityLink(siteId), licence_area: site.licenceArea, grid_supply_points: site.gsps.join(" · "),
        primary_substation: site.primary?.name ?? null, primary_gsp: site.primary?.gsp ?? null, demand_rag: site.primary?.demandRag ?? null,
        unutilised_percent: site.primary?.unutilisedPercent ?? null, headroom_mw: site.primary?.heatmap?.demandAvailableMw ?? null,
        new_demand_applications: site.primary?.newDemandApplications ?? null,
      }));
    case "energy-certificates":
      return Object.entries(certificateSnapshot.sites).flatMap(([siteId, site]) => site.certificates.map(certificate => ({
        site_id: siteId, facility_page: facilityLink(siteId), match: site.basis, certificate: certificate.number, kind: certificate.kind,
        address: certificate.address, band: certificate.band ?? null, asset_rating: certificate.assetRating ?? null,
        operational_rating: certificate.operationalRating ?? null, electricity_kwh: certificate.electricityKwh ?? null,
        registered: certificate.registered ?? null, valid_until: certificate.validUntil ?? null, floor_area_m2: certificate.floorAreaM2 ?? null,
        property_type: certificate.propertyType ?? null, url: certificate.url,
      })));
    case "desnz-electricity":
      return [
        ...desnz.greatBritain.map(row => ({ area: "Great Britain", year: row.year, sites: row.sites, twh: row.twh, share_of_grid: row.gridShare })),
        ...desnz.areas2024.map(row => ({ area: row.area, year: 2024, sites: row.sites2024, twh: row.twh2024, share_of_grid: row.gridShare2024 })),
      ];
    case "neso-forecast":
      return neso.demand.map(row => ({ financial_year: row.financialYear, gwh: row.gwh, twh: row.twh }));
    case "climate-change-agreements":
      return cca.target.improvement.map(row => ({ target_period: row.period, improvement: row.proportion, unit: cca.target.unit, facilities_in_scheme: cca.facilities.currentlyInScheme }));
    case "comparison-factors": {
      const f = comparisonFactors;
      return [
        { factor: "typical home", value: f.home.kwhPerYear, unit: "kWh a year", label: f.home.label, quote: f.home.quote, source: f.home.source, url: f.home.url, published: f.home.published },
        { factor: "UK winter peak demand", value: f.ukPeak.mw, unit: "MW", label: f.ukPeak.label, quote: f.ukPeak.quote, source: f.ukPeak.source, url: f.ukPeak.url, published: f.ukPeak.published },
        { factor: f.powerStation.name, value: f.powerStation.mw, unit: "MW", label: f.powerStation.label, quote: f.powerStation.quote, source: f.powerStation.source, url: f.powerStation.url, published: f.powerStation.published },
        { factor: "hours in a year", value: f.hoursPerYear, unit: "hours", label: "365 × 24", quote: null, source: null, url: null, published: null },
      ];
    }
  }
}

export async function facilityRows(repository: DataCenterRepository): Promise<Row[]> {
  const filters: DataCenterFilters = { mappedOnly: true, ...(coverage ? { countryCode: coverage.code } : {}) };
  const [features, metrics] = await Promise.all([repository.getMapFeatures(filters), repository.listFacilityMetrics(filters)]);
  const byId = new Map(metrics.map(site => [site.id, site]));
  return features.features.map(feature => {
    const site = byId.get(feature.id);
    return {
      id: feature.id, name: feature.properties.name, operator: site?.operator ?? feature.properties.operator ?? null,
      status: site?.status ?? feature.properties.status ?? null, town: site?.city ?? null, address: site?.address ?? null,
      latitude: feature.geometry.coordinates[1], longitude: feature.geometry.coordinates[0],
      page: feature.properties.detailPath ?? facilityLink(feature.id),
    };
  }).sort((a, b) => String(a.name).localeCompare(String(b.name), "en-GB"));
}

export function isDatasetId(value: string): value is DatasetId {
  return datasetInfo.some(info => info.id === value);
}

/** One dataset with its rows; the facilities list needs the repository. */
export async function loadDataset(id: DatasetId, repository: DataCenterRepository): Promise<Dataset> {
  const info = datasetInfo.find(entry => entry.id === id)!;
  return { ...info, rows: id === "facilities" ? await facilityRows(repository) : snapshotRows(id) };
}

export async function loadAllDatasets(repository: DataCenterRepository): Promise<Dataset[]> {
  return Promise.all(datasetInfo.map(info => loadDataset(info.id, repository)));
}

const columnsOf = (rows: readonly Row[]) => [...new Set(rows.flatMap(row => Object.keys(row)))];

/** RFC 4180 CSV with a header row. Text that a spreadsheet would run as a formula is prefixed with an apostrophe. */
export function toCsv(rows: readonly Row[]): string {
  const columns = columnsOf(rows);
  const cell = (value: Cell | undefined) => {
    if (value === null || value === undefined) return "";
    let text = String(value);
    if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return [columns.map(cell).join(","), ...rows.map(row => columns.map(column => cell(row[column])).join(","))].join("\r\n") + "\r\n";
}

/** The rows with what you need to cite them. */
export function toJson(dataset: Dataset): string {
  const { rows, ...info } = dataset;
  return JSON.stringify({ ...info, rowCount: rows.length, columns: columnsOf(rows), rows }, null, 2) + "\n";
}

export const contentTypes: Record<DownloadFormat, string> = { csv: "text/csv; charset=utf-8", json: "application/json; charset=utf-8" };
export const downloadPath = (id: DatasetId, format: DownloadFormat) => `/data/downloads/${id}.${format}`;
