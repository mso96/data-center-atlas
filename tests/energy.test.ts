import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { certificateSnapshot, demandProfile, networkSnapshot, siteGridSnapshot } from "../src/data/energy";
import {
  carbonRows, certificateFacts, demandHourRows, demandSwing, demandYearRows, energyCoverage, epcBandRows, formatCarbon, formatMva,
  gspUtilisationRows, largeDemandRows, largeDemandSummary, localAuthorityRows, localAuthorityTotals, queueRows, siteGridFacts,
  type CertificateSnapshot, type GspSnapshot, type NetworkSnapshot, type SiteGridSnapshot,
} from "../src/domain/energy";

const source = (dataset: string) => ({ dataset, title: dataset, url: `https://ukpowernetworks.opendatasoft.com/explore/dataset/${dataset}/`, modified: "2026-12-01", licence: "CC BY 4.0" });
const gsp = (name: string, extra: Partial<GspSnapshot> = {}): GspSnapshot => ({
  name, floc: null, atlasSites: 1, overview: null, gbPeakForecastMw: null, carbon: null,
  largeDemand: { largeDemand: { projects: 0, kva: 0 }, distributedEnergy: { projects: 0, kva: 0 } }, ...extra,
});
const network = (gsps: GspSnapshot[]): NetworkSnapshot => ({
  retrieved: "2026-12-06", licence: "CC BY 4.0", attribution: "UK Power Networks",
  sources: Object.fromEntries(["gspAreas", "primaryAreas", "gspOverview", "gspInsights", "largeDemand", "ltds6", "heatmap", "carbon", "queue", "dataCentresByLocalAuthority"].map(key => [key, source(key)])),
  carbonWindow: { first: "2026-11-06T00:00:00+00:00", last: "2026-12-06T01:00:00+00:00" },
  licenceAreaCarbon: { EPN: 200, SPN: 300 },
  gsps,
  largeDemandTotals: { projects: 3, byType: [{ type: "Large Demand", projects: 2, kva: 15_000 }, { type: "Distributed Energy Resource", projects: 1, kva: 9_000 }], byLicenceArea: [] },
  ltds6Totals: [],
  queue: [{ technology: "Solar", status: "Gate 2", mw: 9_999 }, { technology: "UKPN", status: "Gate 2", mw: 10 }, { technology: "UKPN", status: "Gate 1", mw: 30 }],
  dataCentresByLocalAuthority: [
    { localAuthority: "Brent", county: "Brent", operationalMva: 17.5, pipelineMva: 460 },
    { localAuthority: "Camden", county: "Camden", operationalMva: 6.4, pipelineMva: null },
    { localAuthority: "Enfield", county: "Enfield", operationalMva: 33, pipelineMva: 510 },
  ],
});

test("the hourly profile keeps every hour and measures the swing in percentage points", () => {
  const rows = demandHourRows(demandProfile);
  assert.equal(rows.length, 24);
  assert.equal(rows[0].label, "00");
  assert.equal(Math.max(...rows.map(row => row.share)), 1);
  const swing = demandSwing(demandProfile);
  assert.ok(swing.high.mean >= swing.low.mean);
  assert.ok(Math.abs(swing.points - (swing.high.mean - swing.low.mean) * 100) < 1e-9);
  const years = demandYearRows(demandProfile);
  assert.equal(years.length, demandProfile.byYear.length);
  assert.match(years[0].note ?? "", /Co-located \d+\.\d%/);
});

test("GSP charts leave out GSPs with no published value and sort the rest", () => {
  const data = network([
    gsp("A", { overview: { name: "A", maxObservedMw: 50, assetImportLimitMw: 100, importUtilisationPercent: 50, technicalLimitsAvailable: "RED" }, atlasSites: 2 }),
    gsp("B", { overview: { name: "B", maxObservedMw: null, assetImportLimitMw: null, importUtilisationPercent: null, technicalLimitsAvailable: null } }),
    gsp("C", { overview: { name: "C", maxObservedMw: 90, assetImportLimitMw: 100, importUtilisationPercent: 90, technicalLimitsAvailable: "GREEN" },
      largeDemand: { largeDemand: { projects: 2, kva: 15_000 }, distributedEnergy: { projects: 0, kva: 0 } },
      carbon: { name: "C", blendedMean: 150.4, blendedHalfHours: 10, halfHours: 20, nesoForecastMean: 200 } }),
  ]);
  const utilisation = gspUtilisationRows(data);
  assert.deepEqual(utilisation.map(row => row.label), ["C", "A"]);
  assert.equal(utilisation[1].share, 50 / 90);
  assert.match(utilisation[1].note ?? "", /2 atlas sites · peak 50 MW of 100 MW · technical limits red/);
  assert.deepEqual(largeDemandRows(data).map(row => [row.label, row.valueLabel]), [["C", "15 MVA"]]);
  assert.deepEqual(largeDemandSummary(data), { atlasProjects: 2, atlasKva: 15_000, allProjects: 2, allKva: 15_000, gsps: 3 });
  const carbon = carbonRows(data);
  assert.equal(carbon.length, 1);
  assert.equal(carbon[0].valueLabel, formatCarbon(150.4));
  assert.match(carbon[0].note ?? "", /10 of 20 half-hours/);
  assert.deepEqual(queueRows(data).map(row => row.valueLabel), ["30 MW", "10 MW"]);
});

test("local authority rows drop blanks and fold the tail into one row", () => {
  const data = network([]);
  const pipeline = localAuthorityRows(data, "pipelineMva", 1);
  assert.deepEqual(pipeline.map(row => row.label), ["Enfield", "All other areas"]);
  assert.equal(pipeline[1].value, 460);
  assert.equal(pipeline[1].note, "1 local authority");
  assert.deepEqual(localAuthorityTotals(data), { operationalMva: 56.9, pipelineMva: 970, areas: 3 });
  assert.equal(formatMva(1_234_500), "1,234.5 MVA");
});

const grid: SiteGridSnapshot = { retrieved: "2026-12-06", sites: {
  "dc-a": { gsps: ["C"], licenceArea: "LPN", primary: { name: "BOW 11KV", gsp: "West Ham", demandRag: "Red (More than 5% overloaded)", unutilisedPercent: -7.5, heatmap: { name: "Bow 11kV", demandAvailableMw: 0, demandConstraint: "RED" }, newDemandApplications: 2 } },
  "dc-b": { gsps: ["A"], licenceArea: "EPN", primary: null },
} };
const certs: CertificateSnapshot = {
  retrieved: "2026-12-06", reviewedAt: "2026-12-06",
  source: { name: "register", url: "https://get-energy-performance-data.communities.gov.uk", licence: "OGL", attribution: "MHCLG" },
  coverage: { visibleSites: 3, searched: 3, withCandidates: 2, matched: 2 },
  sites: {
    "dc-a": { basis: "named", certificates: [
      { number: "1", url: "https://find-energy-certificate.service.gov.uk/energy-certificate/1", kind: "DEC", address: "Unit 2", band: "G", registered: "2019-11-25", validUntil: "2020-11-24", floorAreaM2: 1000, propertyType: null, operationalRating: 160, electricityKwhPerM2: 900, heatingKwhPerM2: 0, electricityKwh: 900_000 },
      { number: "2", url: "https://find-energy-certificate.service.gov.uk/energy-certificate/2", kind: "CEPC", address: "Unit 2", band: "C", registered: "2017-06-13", validUntil: "2027-06-12", floorAreaM2: 1000, propertyType: null, assetRating: 60 },
    ] },
    "dc-hidden": { basis: "address", certificates: [{ number: "3", url: "u", kind: "CEPC", address: "x", band: "A", registered: "2020-01-01", validUntil: null, floorAreaM2: null, propertyType: null, assetRating: 20 }] },
  },
};

test("facility facts carry a source link for every line and flag expired certificates", () => {
  const data = network([gsp("C", { overview: { name: "C", maxObservedMw: 90, assetImportLimitMw: 100, importUtilisationPercent: 90, technicalLimitsAvailable: "GREEN" }, carbon: { name: "C", blendedMean: 150, blendedHalfHours: 10, halfHours: 20, nesoForecastMean: 200 } })]);
  const facts = siteGridFacts("dc-a", grid, data);
  assert.deepEqual(facts.map(fact => fact.label), ["Grid supply point", "Primary substation", "Primary demand headroom", "C import use", "C carbon intensity"]);
  assert.ok(facts.every(fact => fact.sourceUrl.startsWith("https://")));
  assert.match(facts[1].value, /BOW 11KV, fed from West Ham; demand red \(More than 5% overloaded\); -7\.5% capacity unutilised/);
  assert.equal(facts[2].value, "0 MW available at Bow 11kV (red)");
  assert.deepEqual(siteGridFacts("dc-missing", grid, data), []);
  const certificate = certificateFacts("dc-a", certs)!;
  assert.match(certificate.facts[0].value, /operational rating 160; band G; 900 kWh\/m² electricity a year; 900,000 kWh electricity in the assessment year; 1,000 m²; registered 25 Nov 2019; expired 24 Nov 2020/);
  assert.match(certificate.facts[1].value, /^band C; asset rating 60; 1,000 m²; registered 13 Jun 2017$/);
  assert.equal(certificateFacts("dc-b", certs), null);
});

test("coverage and EPC bands only count sites that are visible now", () => {
  const data = network([gsp("C", { carbon: { name: "C", blendedMean: 150, blendedHalfHours: 10, halfHours: 20, nesoForecastMean: 200 } }), gsp("A")]);
  assert.deepEqual(energyCoverage(["dc-a", "dc-b", "dc-c"], grid, data, certs), { visible: 3, ukpn: 2, primary: 1, carbon: 1, certificates: 1, decs: 1, certificateCount: 2 });
  assert.deepEqual(epcBandRows(certs, new Set(["dc-a", "dc-b"])).map(row => [row.label, row.value]), [["Band C", 1]]);
});

test("every stored certificate comes from the hand-reviewed list, and nothing reviewed is missing", () => {
  const review = JSON.parse(readFileSync(new URL("../scripts/insights/epc-dec-review.json", import.meta.url), "utf8")) as { matches: { site: string; basis: string; certificates: string[] }[] };
  assert.equal(review.matches.length, certificateSnapshot.coverage.matched);
  const reviewed = review.matches.flatMap(match => match.certificates.map(number => `${match.basis}:${number}`)).sort();
  const stored = Object.values(certificateSnapshot.sites).flatMap(site => site.certificates.map(cert => `${site.basis}:${cert.number}`)).sort();
  assert.deepEqual(stored, reviewed);
  assert.ok(certificateSnapshot.coverage.matched <= certificateSnapshot.coverage.withCandidates);
  assert.ok(certificateSnapshot.coverage.withCandidates <= certificateSnapshot.coverage.searched);
});

test("the stored snapshots are consistent with each other", () => {
  assert.equal(demandProfile.source.licence, "CC BY 4.0");
  assert.equal(Object.values(demandProfile.sitesByType).reduce((a, b) => a + b, 0), demandProfile.sites);
  const gspNames = new Set(networkSnapshot.gsps.map(row => row.name));
  for (const site of Object.values(siteGridSnapshot.sites)) for (const name of site.gsps) assert.ok(gspNames.has(name), name);
  assert.equal(networkSnapshot.gsps.reduce((sum, row) => sum + row.atlasSites, 0) >= Object.keys(siteGridSnapshot.sites).length, true);
  assert.equal(Object.keys(certificateSnapshot.sites).length, certificateSnapshot.coverage.matched);
  for (const site of Object.values(certificateSnapshot.sites)) {
    for (const cert of site.certificates) {
      assert.match(cert.number, /^\d{4}(-\d{4}){4}$/);
      assert.equal(cert.url, `https://find-energy-certificate.service.gov.uk/energy-certificate/${cert.number}`);
      assert.ok(["CEPC", "DEC"].includes(cert.kind), cert.kind);
    }
  }
});
