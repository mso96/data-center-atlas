// Builds the UK Power Networks snapshots from the UKPN Open Data Portal (Opendatasoft API v2.1).
// Shared by fetch-energy-snapshots.mjs (full fetch, needs SQLite and the EPC key) and
// refresh-ukpn-queue.mjs (UKPN only, runs in CI). See src/data/insights/snapshots/NOTES.md for what each number means.

const ukpnBase = "https://ukpowernetworks.opendatasoft.com/api/explore/v2.1/catalog/datasets";
const ukpnPage = id => `https://ukpowernetworks.opendatasoft.com/explore/dataset/${id}/`;

export const round = (value, digits = 4) => value === null || value === undefined ? null : Number(value.toFixed(digits));
/** The on-disk format of every snapshot. */
export const serialise = value => `${JSON.stringify(value, null, 1)}\n`;

const retryableCodes = new Set(["ECONNRESET", "ETIMEDOUT", "ECONNREFUSED", "EAI_AGAIN"]);
const requestPath = suffix => suffix || "/";
const retryDelay = attempt => 1000 * 2 ** attempt + Math.floor(Math.random() * 250);

function errorChain(error) {
  const chain = [];
  for (let current = error, seen = new Set(); current && typeof current === "object" && !seen.has(current); current = current.cause) {
    seen.add(current);
    chain.push(current);
  }
  return chain;
}

function causeCode(error) {
  for (const item of errorChain(error)) {
    if (typeof item.code === "string" && item.code) return item.code;
    if (item.name === "TimeoutError" || item.name === "AbortError") return item.name;
  }
  if (error instanceof TypeError && String(error.message).includes("fetch failed")) return "fetch failed";
  return error?.code ?? error?.name ?? "unknown";
}

function isRetryableNetworkError(error) {
  return errorChain(error).some(item =>
    (typeof item.code === "string" && (retryableCodes.has(item.code) || item.code.startsWith("UND_ERR_")))
    || item.name === "TimeoutError" || item.name === "AbortError"
    || (item instanceof TypeError && String(item.message).includes("fetch failed")));
}

function createLimiter(max) {
  let active = 0;
  const waiting = [];
  return async function limit(task) {
    if (active >= max) await new Promise(resolve => waiting.push(resolve));
    else active++;
    try { return await task(); }
    finally {
      const next = waiting.shift();
      if (next) next();
      else active--;
    }
  };
}

function requestFailure(id, suffix, detail) {
  return new Error(`${id} ${requestPath(suffix)}: ${detail}`);
}

/** The key is only ever sent in the Authorization header, so it cannot appear in a URL, an error or a file. */
export function createUkpnClient({ apiKey, fetch: fetchImpl = globalThis.fetch, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)) }) {
  if (!apiKey) throw new Error("UKPN_API_KEY must be set");
  const limit = createLimiter(3);
  async function get(id, suffix) {
    return limit(async () => {
      for (let attempt = 0; ; attempt++) {
        try {
          const res = await fetchImpl(`${ukpnBase}/${id}${suffix}`, { headers: { Authorization: `Apikey ${apiKey}` }, signal: AbortSignal.timeout(30_000) });
          if (res.ok) return res.json();
          if ((res.status === 429 || res.status >= 500) && attempt < 5) { await sleep(retryDelay(attempt)); continue; }
          if (res.status === 429 || res.status >= 500) throw requestFailure(id, suffix, `HTTP ${res.status}`);
          throw new Error(`${id}: HTTP ${res.status} ${await res.text()}`);
        } catch (error) {
          if (error instanceof Error && (error.message.startsWith(`${id}: HTTP `) || error.message.startsWith(`${id} ${requestPath(suffix)}:`))) throw error;
          if (isRetryableNetworkError(error) && attempt < 5) { await sleep(retryDelay(attempt)); continue; }
          throw requestFailure(id, suffix, causeCode(error));
        }
      }
    });
  }
  return {
    /** Up to 100 rows, or grouped rows. */
    records: async (id, params = {}) => (await get(id, `/records?${new URLSearchParams({ limit: "100", ...params })}`)).results,
    /** Every row. */
    all: (id, params = {}) => get(id, `/exports/json?${new URLSearchParams(params)}`),
    async meta(id) {
      const { default: meta } = (await get(id, "")).metas;
      return { dataset: id, title: meta.title, url: ukpnPage(id), modified: meta.modified.slice(0, 10), licence: meta.license };
    },
  };
}

/** ukpn-data-centre-demand.json */
export async function buildDemandProfile(client, retrieved) {
  const profileId = "ukpn-data-centre-demand-profiles";
  const london = { timezone: "Europe/London" };
  const [profileTotals] = await client.records(profileId, { select: "count(*) as records, avg(hh_utilisation_ratio) as mean, min(local_timestamp) as first, max(local_timestamp) as last", limit: "1" });
  const [aboveOne] = await client.records(profileId, { select: "count(*) as records", where: "hh_utilisation_ratio > 1", limit: "1" });
  const aboveOneSites = await client.records(profileId, { select: "anonymised_data_centre_name", where: "hh_utilisation_ratio > 1", group_by: "anonymised_data_centre_name" });
  const siteTypes = await client.records(profileId, { select: "dc_type, cleansed_voltage_level", group_by: "anonymised_data_centre_name, dc_type, cleansed_voltage_level", limit: "200" });
  const hourAll = await client.records(profileId, { select: "avg(hh_utilisation_ratio) as mean", group_by: "hour(local_timestamp) as hour", ...london });
  const hourType = await client.records(profileId, { select: "avg(hh_utilisation_ratio) as mean", group_by: "hour(local_timestamp) as hour, dc_type", ...london });
  const yearAll = await client.records(profileId, { select: "avg(hh_utilisation_ratio) as mean, count(*) as records", group_by: "year(local_timestamp) as year", ...london });
  const yearType = await client.records(profileId, { select: "avg(hh_utilisation_ratio) as mean", group_by: "year(local_timestamp) as year, dc_type", ...london });
  const typeMean = (rows, key, value, type) => round(rows.find(row => row[key] === value && row.dc_type === type)?.mean ?? null);
  const countBy = (rows, key) => Object.fromEntries([...new Set(rows.map(row => row[key]))].sort().map(value => [value, rows.filter(row => row[key] === value).length]));
  return {
    source: { ...(await client.meta(profileId)), retrieved, attribution: "UK Power Networks" },
    period: { first: profileTotals.first.slice(0, 10), last: profileTotals.last.slice(0, 10), timezone: "Europe/London" },
    records: profileTotals.records,
    sites: siteTypes.length,
    sitesByType: countBy(siteTypes, "dc_type"),
    sitesByVoltage: countBy(siteTypes, "cleansed_voltage_level"),
    meanUtilisation: round(profileTotals.mean),
    aboveOne: { records: aboveOne.records, sites: aboveOneSites.length },
    byHour: hourAll.sort((a, b) => a.hour - b.hour).map(row => ({
      hour: row.hour, mean: round(row.mean),
      colocated: typeMean(hourType, "hour", row.hour, "Co-located"), enterprise: typeMean(hourType, "hour", row.hour, "Enterprise"),
    })),
    byYear: yearAll.sort((a, b) => a.year - b.year).map(row => ({
      year: row.year, records: row.records, mean: round(row.mean),
      colocated: typeMean(yearType, "year", row.year, "Co-located"), enterprise: typeMean(yearType, "year", row.year, "Enterprise"),
    })),
  };
}

/** Finds the GSPs and primary substation whose published areas contain each site's map pin. */
export async function locateSites(client, sites) {
  const siteGrid = {};
  for (const site of sites) {
    const point = `geom'POINT(${site.longitude} ${site.latitude})'`;
    const gsps = await client.records("ukpn-grid-supply-points", { select: "grid_supply_point, grid_supply_point_floc, dno", where: `intersects(geo_shape, ${point})` });
    if (gsps.length === 0) continue;
    const primaries = await client.records("ukpn_primary_postcode_area", {
      select: "primary, primary_floc, grid_supply_point, demandrag, demand",
      where: `intersects(geo_shape, ${point})`,
    });
    const primary = [...new Map(primaries.map(row => [row.primary_floc ?? row.primary, row])).values()];
    siteGrid[site.id] = {
      gsps: [...new Set(gsps.map(row => row.grid_supply_point))].sort(),
      licenceArea: gsps[0].dno,
      primary: primary.length === 1 ? {
        name: primary[0].primary, gsp: primary[0].grid_supply_point, demandRag: primary[0].demandrag,
        unutilisedPercent: round(primary[0].demand, 2),
      } : null,
    };
  }
  return siteGrid;
}

/** Refreshes the primary headroom of sites that are already mapped, without their coordinates: the site's GSPs and primary
 * stay as they are and the primary's row is found by name and GSP. A primary with no single answer keeps its old values
 * and is reported in `unmatched`. */
export async function refreshMappedSites(client, existing) {
  const rows = await client.all("ukpn_primary_postcode_area", { select: "primary, grid_supply_point, demandrag, demand" });
  const unmatched = new Set();
  const sites = {};
  for (const [id, site] of Object.entries(existing)) {
    if (!site.primary) { sites[id] = { ...site }; continue; }
    const { name, gsp, demandRag, unutilisedPercent } = site.primary;
    const found = new Map(rows.filter(row => row.primary === name && row.grid_supply_point === gsp).map(row => {
      const values = { demandRag: row.demandrag, unutilisedPercent: round(row.demand, 2) };
      return [JSON.stringify(values), values];
    }));
    if (found.size !== 1) unmatched.add(name);
    sites[id] = { ...site, primary: { name, gsp, ...(found.size === 1 ? [...found.values()][0] : { demandRag, unutilisedPercent }) } };
  }
  return { sites, unmatched: [...unmatched].sort() };
}

const primaryKey = name => name.toUpperCase().replace(/&/g, " AND ").replace(/\b\d+(\.\d+)?(\/\d+(\.\d+)?)?\s*KV\b/g, " ").replace(/[^A-Z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

/** ukpn-network.json, and ukpn-site-grid.json with each primary's heatmap and application counts filled in. */
export async function buildNetwork(client, locatedSites, retrieved) {
  const gspFlocs = new Map();
  for (const row of await client.all("ukpn-grid-supply-points", { select: "grid_supply_point, grid_supply_point_floc" })) gspFlocs.set(row.grid_supply_point, row.grid_supply_point_floc);

  // Primary headroom in megawatts, from the LTDS capacity heatmap, when the primary name matches exactly one heatmap row.
  const heatmap = await client.all("ukpn-capacity-heatmap", { select: "name, gsp, demandavailablecapacity, demandconstraint, demandfirmcapacity, demandmaximum" });
  const heatmapByKey = new Map();
  for (const row of heatmap) heatmapByKey.set(primaryKey(row.name), [...(heatmapByKey.get(primaryKey(row.name)) ?? []), row]);
  const ltds6 = await client.all("ukpn-ltds-table-6-interest-connections", { select: "gridsupplypoint, substation, status_of_connection, demand_numbers_received_total_number, demand_numbers_received_total_capacity" });
  const ltdsByKey = new Map();
  for (const row of ltds6) ltdsByKey.set(primaryKey(row.substation), [...(ltdsByKey.get(primaryKey(row.substation)) ?? []), row]);
  const siteGrid = Object.fromEntries(Object.entries(locatedSites).map(([id, grid]) => {
    if (!grid.primary) return [id, grid];
    const key = primaryKey(grid.primary.name);
    const hits = heatmapByKey.get(key) ?? [];
    const interest = ltdsByKey.get(key) ?? [];
    return [id, { ...grid, primary: {
      ...grid.primary,
      heatmap: hits.length === 1 ? { name: hits[0].name, demandAvailableMw: hits[0].demandavailablecapacity, demandConstraint: hits[0].demandconstraint } : null,
      newDemandApplications: interest.length ? interest.reduce((sum, row) => sum + (row.demand_numbers_received_total_number ?? 0), 0) : null,
    } }];
  }));

  // GSP-level facts for the GSPs that serve atlas sites.
  const atlasGsps = [...new Set(Object.values(siteGrid).flatMap(grid => grid.gsps))].sort();
  const overview = await client.all("ukpn-grid-supply-points-overview");
  const largeDemand = await client.all("ukpn-large-demand-list");
  const carbonWindow = await client.records("ukpn-carbon-intensity", { select: "min(half_hour_period) as first, max(half_hour_period) as last", limit: "1" });
  const carbon = await client.records("ukpn-carbon-intensity", {
    select: "gsp_fl, count(*) as halfHours, count(blended_carbon_intensity) as blendedHalfHours, avg(blended_carbon_intensity) as blended, avg(neso_intensity_forecast) as neso",
    group_by: "gsp_fl", where: "gsp_fl is not null",
  });
  const carbonNames = await client.records("ukpn-carbon-intensity", { select: "gsp_name, gsp_fl", group_by: "gsp_name, gsp_fl", where: "gsp_fl is not null" });
  const licenceCarbon = await client.records("ukpn-carbon-intensity", { select: "avg(licence_area_average_carbon_intensity) as mean", group_by: "licence_area" });
  // The list rounds each request; summing adds float noise, so totals are rounded to whole kVA.
  const sumKva = rows => Math.round(rows.reduce((sum, row) => sum + row.required_import_capacity_kva, 0));
  const gbPeak = await client.all("ukpn-gsp-insights", { select: "gsp, regulatory_year, value", where: "dataset='GB Peak' and units='Active (MW)' and regulatory_year is not null" });
  const peakYears = [...new Set(gbPeak.map(row => row.regulatory_year))].sort();
  const peakFor = (name, year) => gbPeak.find(row => row.gsp === name && row.regulatory_year === year)?.value ?? null;
  const gsps = atlasGsps.map(name => {
    const floc = gspFlocs.get(name) ?? null;
    const over = overview.find(row => row.gsp === name) ?? overview.find(row => floc && row.floc === floc) ?? null;
    const demand = largeDemand.filter(row => row.grid_supply_point === name);
    const ci = carbon.find(row => row.gsp_fl === floc && row.blendedHalfHours > 0) ?? null;
    const byType = type => {
      const rows = demand.filter(row => row.demand_technology_type === type);
      return { projects: rows.length, kva: sumKva(rows) };
    };
    return {
      name, floc, atlasSites: Object.values(siteGrid).filter(grid => grid.gsps.includes(name)).length,
      overview: over ? {
        name: over.gsp, maxObservedMw: over.maximum_observed_power_flow, assetImportLimitMw: over.asset_import_limit === "N/A" ? null : Number(over.asset_import_limit),
        importUtilisationPercent: round(over.import_capacity_utilisation, 2), technicalLimitsAvailable: over.technical_limits_available,
      } : null,
      largeDemand: { largeDemand: byType("Large Demand"), distributedEnergy: byType("Distributed Energy Resource") },
      gbPeakForecastMw: over ? { first: { year: peakYears[0], mw: peakFor(over.gsp, peakYears[0]) }, last: { year: peakYears.at(-1), mw: peakFor(over.gsp, peakYears.at(-1)) } } : null,
      carbon: ci ? {
        name: carbonNames.filter(row => row.gsp_fl === floc).map(row => row.gsp_name).sort()[0],
        blendedMean: round(ci.blended, 1), blendedHalfHours: ci.blendedHalfHours, halfHours: ci.halfHours, nesoForecastMean: round(ci.neso, 1),
      } : null,
    };
  });
  const ltdsTotals = [...new Set(ltds6.map(row => row.status_of_connection))].sort().map(status => {
    const rows = ltds6.filter(row => row.status_of_connection === status);
    return { status, substations: rows.length, applications: rows.reduce((sum, row) => sum + (row.demand_numbers_received_total_number ?? 0), 0) };
  });
  const network = {
    retrieved, licence: "CC BY 4.0", attribution: "UK Power Networks",
    sources: Object.fromEntries(await Promise.all([
      ["gspAreas", "ukpn-grid-supply-points"], ["primaryAreas", "ukpn_primary_postcode_area"], ["gspOverview", "ukpn-grid-supply-points-overview"],
      ["gspInsights", "ukpn-gsp-insights"], ["largeDemand", "ukpn-large-demand-list"], ["ltds6", "ukpn-ltds-table-6-interest-connections"],
      ["heatmap", "ukpn-capacity-heatmap"], ["carbon", "ukpn-carbon-intensity"], ["queue", "ukpn-overall-queue-insights"],
      ["dataCentresByLocalAuthority", "ukpn-data-centres-by-local-authority"],
    ].map(async ([key, id]) => [key, await client.meta(id)]))),
    carbonWindow: { first: carbonWindow[0].first, last: carbonWindow[0].last },
    licenceAreaCarbon: Object.fromEntries(licenceCarbon.map(row => [row.licence_area, round(row.mean, 1)])),
    gsps,
    largeDemandTotals: {
      projects: largeDemand.length,
      byType: ["Large Demand", "Distributed Energy Resource"].map(type => ({ type, projects: largeDemand.filter(row => row.demand_technology_type === type).length, kva: sumKva(largeDemand.filter(row => row.demand_technology_type === type)) })),
      byLicenceArea: ["EPN", "LPN", "SPN"].map(area => ({ area, projects: largeDemand.filter(row => row.licence_area === area && row.demand_technology_type === "Large Demand").length, kva: sumKva(largeDemand.filter(row => row.licence_area === area && row.demand_technology_type === "Large Demand")) })),
    },
    ltds6Totals: ltdsTotals,
    queue: (await client.all("ukpn-overall-queue-insights")).map(row => ({ technology: row.technology, status: row.status.replace(/\s+/g, " "), mw: row.contracted_ders_mw })),
    dataCentresByLocalAuthority: (await client.all("ukpn-data-centres-by-local-authority")).map(row => ({
      localAuthority: row.local_authority_district_name, county: row.county_and_unitary_authority_name,
      operationalMva: row.operational_data_centre_capacity_mva, pipelineMva: row.pipeline_data_centre_capacity_mva,
    })).sort((a, b) => a.localAuthority.localeCompare(b.localAuthority)),
  };
  return { network, siteGrid: { retrieved, sites: siteGrid } };
}
