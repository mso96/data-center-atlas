// Fetches UK Power Networks and EPC/DEC register data and writes the compact energy snapshots
// in src/data/insights/snapshots/. See NOTES.md there for what each number means.
//
//   node --env-file=<file with UKPN_API_KEY and EPC_API_BEARER_TOKEN> scripts/insights/fetch-energy-snapshots.mjs
//
// The visible UK sites are read from the local SQLite database (data/atlas.sqlite or ATLAS_DB_PATH),
// built as described in docs/sources/RINGMAST4R.md. Keys are read from the environment and never written.
import { DatabaseSync } from "node:sqlite";
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const retrieved = new Date().toISOString().slice(0, 10);
const root = path.resolve(import.meta.dirname, "../..");
const snapshots = path.join(root, "src/data/insights/snapshots");
const ukpnKey = process.env.UKPN_API_KEY;
const epcToken = process.env.EPC_API_BEARER_TOKEN;
if (!ukpnKey || !epcToken) throw new Error("UKPN_API_KEY and EPC_API_BEARER_TOKEN must be set");

const ukpnBase = "https://ukpowernetworks.opendatasoft.com/api/explore/v2.1/catalog/datasets";
const ukpnPage = id => `https://ukpowernetworks.opendatasoft.com/explore/dataset/${id}/`;
const epcBase = "https://api.get-energy-performance-data.communities.gov.uk";
const certificateUrl = number => `https://find-energy-certificate.service.gov.uk/energy-certificate/${number}`;

async function ukpn(id, params = {}) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${ukpnBase}/${id}/records?${new URLSearchParams({ limit: "100", ...params })}`, { headers: { Authorization: `Apikey ${ukpnKey}` } });
    if (res.ok) return (await res.json()).results;
    if (res.status === 429 && attempt < 5) { await new Promise(r => setTimeout(r, 10_000)); continue; }
    throw new Error(`${id}: HTTP ${res.status} ${await res.text()}`);
  }
}
async function ukpnAll(id, params = {}) {
  const res = await fetch(`${ukpnBase}/${id}/exports/json?${new URLSearchParams(params)}`, { headers: { Authorization: `Apikey ${ukpnKey}` } });
  if (!res.ok) throw new Error(`${id}: HTTP ${res.status} ${await res.text()}`);
  return res.json();
}
async function ukpnMeta(id) {
  const res = await fetch(`${ukpnBase}/${id}`, { headers: { Authorization: `Apikey ${ukpnKey}` } });
  if (!res.ok) throw new Error(`${id}: HTTP ${res.status}`);
  const meta = await res.json();
  return { dataset: id, title: meta.metas.default.title, url: ukpnPage(id), modified: meta.metas.default.modified.slice(0, 10), licence: meta.metas.default.license };
}
async function epc(pathname, params) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${epcBase}${pathname}?${new URLSearchParams(params)}`, { headers: { Authorization: `Bearer ${epcToken}`, Accept: "application/json" } });
    if (res.status === 404) return null;
    if (res.ok) return (await res.json()).data;
    if (res.status === 429 && attempt < 5) { await new Promise(r => setTimeout(r, 30_000)); continue; }
    throw new Error(`${pathname}: HTTP ${res.status} ${await res.text()}`);
  }
}
const round = (value, digits = 4) => value === null || value === undefined ? null : Number(value.toFixed(digits));
const write = (file, value) => writeFileSync(path.join(snapshots, file), `${JSON.stringify(value, null, 1)}\n`);

// ---- Visible UK sites -------------------------------------------------------
const db = new DatabaseSync(process.env.ATLAS_DB_PATH ?? path.join(root, "data/atlas.sqlite"), { readOnly: true });
const sites = db.prepare(`SELECT f.id, f.record FROM facilities f WHERE f.country_code='gb' AND f.is_demo=0 AND f.latitude IS NOT NULL
  AND f.id NOT IN (SELECT facility_id FROM facility_hidden) ORDER BY f.id`).all().map(row => {
  const record = JSON.parse(String(row.record));
  const postcodes = [...(record.address ?? "").toUpperCase().matchAll(/\b([A-Z]{1,2}\d[A-Z\d]?)\s*(\d[A-Z]{2})\b/g)];
  const last = postcodes.at(-1);
  return { id: String(row.id), name: record.name, address: record.address ?? null, latitude: record.latitude, longitude: record.longitude, postcode: last ? `${last[1]} ${last[2]}` : null };
});
db.close();
console.log(`${sites.length} visible UK sites`);

// ---- Data centre demand profiles -------------------------------------------
const profileId = "ukpn-data-centre-demand-profiles";
const london = { timezone: "Europe/London" };
const [profileTotals] = await ukpn(profileId, { select: "count(*) as records, avg(hh_utilisation_ratio) as mean, min(local_timestamp) as first, max(local_timestamp) as last", limit: "1" });
const [aboveOne] = await ukpn(profileId, { select: "count(*) as records", where: "hh_utilisation_ratio > 1", limit: "1" });
const aboveOneSites = await ukpn(profileId, { select: "anonymised_data_centre_name", where: "hh_utilisation_ratio > 1", group_by: "anonymised_data_centre_name" });
const siteTypes = await ukpn(profileId, { select: "dc_type, cleansed_voltage_level", group_by: "anonymised_data_centre_name, dc_type, cleansed_voltage_level", limit: "200" });
const hourAll = await ukpn(profileId, { select: "avg(hh_utilisation_ratio) as mean", group_by: "hour(local_timestamp) as hour", ...london });
const hourType = await ukpn(profileId, { select: "avg(hh_utilisation_ratio) as mean", group_by: "hour(local_timestamp) as hour, dc_type", ...london });
const yearAll = await ukpn(profileId, { select: "avg(hh_utilisation_ratio) as mean, count(*) as records", group_by: "year(local_timestamp) as year", ...london });
const yearType = await ukpn(profileId, { select: "avg(hh_utilisation_ratio) as mean", group_by: "year(local_timestamp) as year, dc_type", ...london });
const typeMean = (rows, key, value, type) => round(rows.find(row => row[key] === value && row.dc_type === type)?.mean ?? null);
const countBy = (rows, key) => Object.fromEntries([...new Set(rows.map(row => row[key]))].sort().map(value => [value, rows.filter(row => row[key] === value).length]));
write("ukpn-data-centre-demand.json", {
  source: { ...(await ukpnMeta(profileId)), retrieved, attribution: "UK Power Networks" },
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
});
console.log("wrote ukpn-data-centre-demand.json");

// ---- Where each site sits on the UKPN network --------------------------------
const siteGrid = {};
for (const site of sites) {
  const point = `geom'POINT(${site.longitude} ${site.latitude})'`;
  const gsps = await ukpn("ukpn-grid-supply-points", { select: "grid_supply_point, grid_supply_point_floc, dno", where: `intersects(geo_shape, ${point})` });
  if (gsps.length === 0) continue;
  const primaries = await ukpn("ukpn_primary_postcode_area", {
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
const gspFlocs = new Map();
for (const row of await ukpnAll("ukpn-grid-supply-points", { select: "grid_supply_point, grid_supply_point_floc" })) gspFlocs.set(row.grid_supply_point, row.grid_supply_point_floc);
console.log(`${Object.keys(siteGrid).length} sites inside a UKPN grid supply point area`);

// Primary headroom in megawatts, from the LTDS capacity heatmap, when the primary name matches exactly one heatmap row.
const primaryKey = name => name.toUpperCase().replace(/&/g, " AND ").replace(/\b\d+(\.\d+)?(\/\d+(\.\d+)?)?\s*KV\b/g, " ").replace(/[^A-Z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const heatmap = await ukpnAll("ukpn-capacity-heatmap", { select: "name, gsp, demandavailablecapacity, demandconstraint, demandfirmcapacity, demandmaximum" });
const heatmapByKey = new Map();
for (const row of heatmap) heatmapByKey.set(primaryKey(row.name), [...(heatmapByKey.get(primaryKey(row.name)) ?? []), row]);
const ltds6 = await ukpnAll("ukpn-ltds-table-6-interest-connections", { select: "gridsupplypoint, substation, status_of_connection, demand_numbers_received_total_number, demand_numbers_received_total_capacity" });
const ltdsByKey = new Map();
for (const row of ltds6) ltdsByKey.set(primaryKey(row.substation), [...(ltdsByKey.get(primaryKey(row.substation)) ?? []), row]);
for (const grid of Object.values(siteGrid)) {
  if (!grid.primary) continue;
  const key = primaryKey(grid.primary.name);
  const hits = heatmapByKey.get(key) ?? [];
  grid.primary.heatmap = hits.length === 1 ? { name: hits[0].name, demandAvailableMw: hits[0].demandavailablecapacity, demandConstraint: hits[0].demandconstraint } : null;
  const interest = ltdsByKey.get(key) ?? [];
  grid.primary.newDemandApplications = interest.length ? interest.reduce((sum, row) => sum + (row.demand_numbers_received_total_number ?? 0), 0) : null;
}

// ---- GSP-level facts for the GSPs that serve atlas sites --------------------------
const atlasGsps = [...new Set(Object.values(siteGrid).flatMap(grid => grid.gsps))].sort();
const overview = await ukpnAll("ukpn-grid-supply-points-overview", {});
const largeDemand = await ukpnAll("ukpn-large-demand-list", {});
const carbonWindow = await ukpn("ukpn-carbon-intensity", { select: "min(half_hour_period) as first, max(half_hour_period) as last", limit: "1" });
const carbon = await ukpn("ukpn-carbon-intensity", {
  select: "gsp_fl, count(*) as halfHours, count(blended_carbon_intensity) as blendedHalfHours, avg(blended_carbon_intensity) as blended, avg(neso_intensity_forecast) as neso",
  group_by: "gsp_fl", where: "gsp_fl is not null",
});
const carbonNames = await ukpn("ukpn-carbon-intensity", { select: "gsp_name, gsp_fl", group_by: "gsp_name, gsp_fl", where: "gsp_fl is not null" });
const licenceCarbon = await ukpn("ukpn-carbon-intensity", { select: "avg(licence_area_average_carbon_intensity) as mean", group_by: "licence_area" });
// The list rounds each request; summing adds float noise, so totals are rounded to whole kVA.
const sumKva = rows => Math.round(rows.reduce((sum, row) => sum + row.required_import_capacity_kva, 0));
const gbPeak = await ukpnAll("ukpn-gsp-insights", { select: "gsp, regulatory_year, value", where: "dataset='GB Peak' and units='Active (MW)' and regulatory_year is not null" });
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
write("ukpn-network.json", {
  retrieved, licence: "CC BY 4.0", attribution: "UK Power Networks",
  sources: Object.fromEntries(await Promise.all([
    ["gspAreas", "ukpn-grid-supply-points"], ["primaryAreas", "ukpn_primary_postcode_area"], ["gspOverview", "ukpn-grid-supply-points-overview"],
    ["gspInsights", "ukpn-gsp-insights"], ["largeDemand", "ukpn-large-demand-list"], ["ltds6", "ukpn-ltds-table-6-interest-connections"],
    ["heatmap", "ukpn-capacity-heatmap"], ["carbon", "ukpn-carbon-intensity"], ["queue", "ukpn-overall-queue-insights"],
    ["dataCentresByLocalAuthority", "ukpn-data-centres-by-local-authority"],
  ].map(async ([key, id]) => [key, await ukpnMeta(id)]))),
  carbonWindow: { first: carbonWindow[0].first, last: carbonWindow[0].last },
  licenceAreaCarbon: Object.fromEntries(licenceCarbon.map(row => [row.licence_area, round(row.mean, 1)])),
  gsps,
  largeDemandTotals: {
    projects: largeDemand.length,
    byType: ["Large Demand", "Distributed Energy Resource"].map(type => ({ type, projects: largeDemand.filter(row => row.demand_technology_type === type).length, kva: sumKva(largeDemand.filter(row => row.demand_technology_type === type)) })),
    byLicenceArea: ["EPN", "LPN", "SPN"].map(area => ({ area, projects: largeDemand.filter(row => row.licence_area === area && row.demand_technology_type === "Large Demand").length, kva: sumKva(largeDemand.filter(row => row.licence_area === area && row.demand_technology_type === "Large Demand")) })),
  },
  ltds6Totals: ltdsTotals,
  queue: (await ukpnAll("ukpn-overall-queue-insights", {})).map(row => ({ technology: row.technology, status: row.status.replace(/\s+/g, " "), mw: row.contracted_ders_mw })),
  dataCentresByLocalAuthority: (await ukpnAll("ukpn-data-centres-by-local-authority", {})).map(row => ({
    localAuthority: row.local_authority_district_name, county: row.county_and_unitary_authority_name,
    operationalMva: row.operational_data_centre_capacity_mva, pipelineMva: row.pipeline_data_centre_capacity_mva,
  })).sort((a, b) => a.localAuthority.localeCompare(b.localAuthority)),
});
write("ukpn-site-grid.json", { retrieved, sites: siteGrid });
console.log("wrote ukpn-network.json and ukpn-site-grid.json");

// ---- EPC and DEC certificates ----------------------------------------------------
const review = JSON.parse(readFileSync(path.join(import.meta.dirname, "epc-dec-review.json"), "utf8"));
const byName = new Map(sites.map(site => [site.name, site]));
if (byName.size !== sites.length) throw new Error("Visible UK site names are not unique; the review file matches by name");
let searched = 0, withCandidates = 0;
const candidates = [];
for (const site of sites) {
  if (!site.postcode) continue;
  searched++;
  const [nonDomestic, display] = [await epc("/api/non-domestic/search", { postcode: site.postcode, page_size: "5000" }), await epc("/api/display/search", { postcode: site.postcode, page_size: "5000" })];
  const found = [...(nonDomestic ?? []), ...(display ?? [])];
  if (found.length > 0) withCandidates++;
  candidates.push({ site: site.name, address: site.address, postcode: site.postcode, reviewed: review.matches.some(match => match.site === site.name), certificates: found });
}
// Every candidate goes to a file outside the repository, for the hand review in epc-dec-review.json.
const candidatesFile = process.env.EPC_CANDIDATES_OUT ?? path.join(tmpdir(), "epc-dec-candidates.json");
writeFileSync(candidatesFile, JSON.stringify(candidates, null, 1));
console.log(`EPC/DEC candidates for review: ${candidatesFile}`);
const certificates = {};
for (const match of review.matches) {
  const site = byName.get(match.site);
  if (!site) throw new Error(`Reviewed site is not visible: ${match.site}`);
  const list = [];
  for (const number of match.certificates) {
    const cert = await epc("/api/certificate", { certificate_number: number });
    if (!cert) throw new Error(`Certificate not found: ${number}`);
    const address = [cert.address_line_1, cert.address_line_2, cert.address_line_3, cert.address_line_4].filter(Boolean).join(", ");
    const common = {
      number, url: certificateUrl(number), kind: cert.assessment_type, address,
      band: cert.current_energy_efficiency_band ?? null, registered: cert.registration_date, validUntil: cert.valid_until ?? null,
      floorAreaM2: cert.technical_information?.floor_area ?? null, propertyType: cert.property_type ?? null,
    };
    if (cert.assessment_type === "DEC") {
      const summary = cert.dec_annual_energy_summary ?? {};
      list.push({
        ...common, operationalRating: cert.this_assessment?.energy_rating ?? null,
        electricityKwhPerM2: summary.annual_energy_use_electrical ?? null, heatingKwhPerM2: summary.annual_energy_use_fuel_thermal ?? null,
        electricityKwh: cert.or_energy_consumption?.electricity?.consumption ?? null,
      });
    } else {
      list.push({ ...common, assetRating: cert.asset_rating ?? null });
    }
  }
  certificates[site.id] = { basis: match.basis, ...(match.note ? { note: match.note } : {}), certificates: list.sort((a, b) => b.registered.localeCompare(a.registered)) };
}
write("epc-dec-certificates.json", {
  retrieved, reviewedAt: review.reviewedAt,
  source: { name: "Energy Performance of Buildings Register (non-domestic EPC and DEC)", url: "https://get-energy-performance-data.communities.gov.uk", licence: "Open Government Licence v3.0", attribution: "Ministry of Housing, Communities and Local Government" },
  coverage: { visibleSites: sites.length, searched, withCandidates, matched: Object.keys(certificates).length },
  sites: certificates,
});
console.log(`EPC/DEC: searched ${searched}, ${withCandidates} with any certificate at the postcode, ${Object.keys(certificates).length} matched`);
