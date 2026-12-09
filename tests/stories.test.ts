import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { comparisonFactors } from "../src/data/comparison-factors";
import { networkSnapshot } from "../src/data/energy";
import type { Certificate, NetworkSnapshot } from "../src/domain/energy";
import { buildHomesLeaderboard, homesSentence, publishedSupplyMva, roundHomes, sitePower, type ComparisonFactors, type HomesSite } from "../src/domain/homes";
import { buildPowerQueue, compare, pipelineMw } from "../src/domain/power-queue";
import { LISTED_UK_COMPANIES } from "../src/domain/listed-uk-companies";
import { atlasOwnershipCards, buildOwnership, isForeign, normaliseCountry, NO_CONTROLLER, resolveOwners, siteOwnership, type OwnershipCompany, type OwnershipPsc, type OwnershipSnapshot } from "../src/domain/ownership";

const factors: ComparisonFactors = {
  retrieved: "2026-12-06", hoursPerYear: 8760,
  home: { kwhPerYear: 2500, inForceFrom: "2026-07-01", label: "home", quote: "q", source: "Ofgem", url: "https://www.ofgem.gov.uk/x.pdf", published: "2026-05-27", licence: "OGL" },
  ukPeak: { mw: 51_500, year: 2025, page: "https://www.gov.uk/x", label: "peak", quote: "q", source: "DUKES", url: "https://assets.publishing.service.gov.uk/x.pdf", published: "2026-07-30", licence: "OGL" },
  powerStation: { name: "Hinkley Point C", mw: 3200, label: "HPC", quote: "q", source: "GOV.UK", url: "https://www.gov.uk/y", published: "2016-09-29", licence: "OGL" },
};

test("the bundled factors are the sourced Ofgem, DUKES and GOV.UK figures", () => {
  assert.equal(comparisonFactors.home.kwhPerYear, 2500);
  assert.equal(comparisonFactors.ukPeak.mw, 51_500);
  assert.equal(comparisonFactors.powerStation.mw, 3200);
  assert.equal(comparisonFactors.hoursPerYear, 365 * 24);
  for (const factor of [comparisonFactors.home, comparisonFactors.ukPeak, comparisonFactors.powerStation]) {
    assert.match(factor.url, /^https:\/\/(www\.ofgem\.gov\.uk|assets\.publishing\.service\.gov\.uk|www\.gov\.uk)\//);
    assert.match(factor.published, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(factor.quote.length > 10 && factor.licence.includes("Open Government Licence"));
  }
  // The quoted text contains the number used.
  assert.match(comparisonFactors.ukPeak.quote, /51\.5 GW/);
  assert.match(comparisonFactors.powerStation.quote, /3\.2GW/);
  assert.match(comparisonFactors.home.quote, /2,500/);
});

test("one MW running all year is 3,504 typical homes", () => {
  const power = sitePower([{ glance: "itPower", value: "1 MW", label: "IT load" }], [], factors)!;
  assert.equal(power.basis, "it-power");
  assert.equal(power.kwhPerYear, 8_760_000);
  assert.ok(Math.abs(power.homes - 3504) < 1e-9);
  assert.equal(power.ceiling, true);
  assert.equal(homesSentence(power, factors), "Up to 3,500 homes: 1 MW of IT power running all year, against a typical home's 2,500 kWh a year.");
});

test("each site gets one figure: IT power, then site power, then a single MVA supply, then a metered certificate", () => {
  const dec = (kwh: number, registered: string): Certificate => ({ number: `n-${registered}`, url: `https://find-energy-certificate.service.gov.uk/energy-certificate/n-${registered}`, kind: "DEC", address: "a", band: "C", registered, validUntil: null, floorAreaM2: 100, propertyType: null, electricityKwh: kwh });
  assert.equal(sitePower([{ glance: "totalPower", value: "18 MVA" }, { glance: "itPower", value: "11.4 MW at N+1" }], [], factors)?.mw, 11.4);
  // An IT power fact that is a range falls back to the site power fact.
  const fallback = sitePower([{ glance: "itPower", value: "32 MW (64 MW when fully built out)" }, { glance: "totalPower", value: "9,600 kW" }], [], factors)!;
  assert.equal(fallback.basis, "site-power");
  assert.equal(fallback.mw, 9.6);
  const supply = sitePower([{ glance: "totalPower", value: "1 MVA at 11,000 V", label: "Utility supply" }], [], factors)!;
  assert.equal(supply.basis, "grid-supply");
  assert.equal(supply.mw, 1);
  assert.match(homesSentence(supply, factors), /^Up to 3,500 homes: a 1 MVA supply, read as at most 1 MW/);
  const metered = sitePower([], [dec(1_000_000, "2019-01-01"), dec(5_000_000, "2021-01-01")], factors)!;
  assert.equal(metered.basis, "metered");
  assert.equal(metered.kwhPerYear, 5_000_000);
  assert.equal(metered.homes, 2000);
  assert.equal(metered.ceiling, false);
  assert.match(metered.sourceUrl!, /n-2021-01-01$/);
  assert.equal(sitePower([], [], factors), null);
});

test("campus totals, several figures and densities are not one site's figure", () => {
  assert.equal(sitePower([{ glance: "totalPower", value: "132 kV supply with 72 MVA available", label: "Campus power" }], [], factors), null);
  assert.equal(sitePower([{ glance: "itPower", value: "98 MW across the three buildings" }], [], factors), null);
  assert.equal(sitePower([{ glance: "totalPower", value: "Dual diverse 3.0 MVA grid supplies, designed to scale to 6.0 MVA" }], [], factors), null);
  assert.equal(sitePower([{ glance: "itPower", value: "Up to 15 kW per rack" }], [], factors), null);
  assert.equal(sitePower([{ glance: "totalPower", value: "148 MW+ of upgradeable power" }], [], factors), null);
  assert.equal(sitePower([{ glance: "totalPower", value: "More than 20 MW" }], [], factors), null);
  assert.equal(publishedSupplyMva("500 kVA"), 0.5);
  assert.equal(publishedSupplyMva("1 MVA 11 kV supply; 2 × 500 kVA UPS"), null);
  assert.equal(publishedSupplyMva("16 MW"), null);
});

test("homes round to readable steps and the leaderboard ranks the top 20 with coverage", () => {
  assert.equal(roundHomes(3504), 3500);
  assert.equal(roundHomes(46.2), 50);
  assert.equal(roundHomes(0.6), 1);
  const sites: HomesSite[] = Array.from({ length: 25 }, (_, i) => ({
    id: `s${i}`, name: `Site ${String(i).padStart(2, "0")}`, path: `/united-kingdom/s${i}`, operator: null,
    power: sitePower([{ glance: "itPower", value: `${i + 1} MW` }], [], factors)!,
  }));
  const board = buildHomesLeaderboard(sites, 239);
  assert.equal(board.covered, 25);
  assert.equal(board.visible, 239);
  assert.equal(board.top.length, 20);
  assert.equal(board.top[0].name, "Site 24");
  assert.equal(board.rows[0].share, 1);
  assert.equal(board.rows[0].valueLabel, "up to 87,600");
  assert.equal(board.byBasis["it-power"], 25);
  assert.equal(board.totalMw, (25 * 26) / 2);
  assert.ok(Math.abs(board.totalHomes - board.totalMw * 3504) < 1e-6);
});

const network = (): NetworkSnapshot => ({
  ...networkSnapshot,
  largeDemandTotals: { projects: 3, byType: [{ type: "Large Demand", projects: 2, kva: 15_000 }, { type: "Distributed Energy Resource", projects: 1, kva: 9_000 }], byLicenceArea: [] },
  dataCentresByLocalAuthority: [
    { localAuthority: "Brent", county: "Brent", operationalMva: 10, pipelineMva: 460 },
    { localAuthority: "Camden", county: "Camden", operationalMva: 6, pipelineMva: null },
    { localAuthority: "Enfield", county: "Enfield", operationalMva: 34, pipelineMva: 40 },
  ],
});

test("the power queue keeps known data centres apart from all large demand", () => {
  const queue = buildPowerQueue(network(), [
    { id: "a", name: "Colt London 4", path: "/united-kingdom/a", status: "under-construction", glances: [{ glance: "itPower", value: "31 MW across five floors" }] },
    { id: "b", name: "Colt 6-8", path: null, status: "planned", glances: [{ glance: "itPower", value: "98 MW across the three buildings" }, { glance: "totalPower", value: "160 MW across the London Hayes campus", label: "Campus IT power" }] },
    { id: "c", name: "Planned shed", path: null, status: "planned", glances: [] },
  ], factors);
  assert.deepEqual(queue.knownDataCentres, { pipelineMva: 500, operationalMva: 50, areas: 3, ratio: 10 });
  assert.deepEqual(queue.allLargeDemand, { projects: 2, mva: 15 });
  assert.equal(queue.atlas.sites, 3);
  assert.equal(queue.atlas.planned, 2);
  assert.equal(queue.atlas.building, 1);
  assert.deepEqual(queue.atlas.withFigure.map(site => site.mw), [31]);
  assert.ok(Math.abs(queue.headline.peakShare - 500 / 51_500) < 1e-12);
  assert.ok(Math.abs(queue.headline.stations - 500 / 3200) < 1e-12);
  assert.ok(Math.abs(queue.headline.homes - 500 * 3504) < 1e-6);
  assert.equal(queue.rows.find(row => row.label.startsWith("All committed"))?.valueLabel, "15 MVA");
  assert.equal(Math.max(...queue.rows.map(row => row.share)), 1);
  assert.equal(pipelineMw([{ glance: "itPower", value: "8 MW initially (being fitted out), planned to scale to 38 MW" }]), null);
  assert.deepEqual(compare(0, factors), { mw: 0, homes: 0, peakShare: 0, stations: 0 });
});

const psc = (extra: Partial<OwnershipPsc>): OwnershipPsc => ({
  kind: "corporate", name: null, active: true, countryRegistered: null, placeRegistered: null, legalAuthority: null, legalForm: null,
  registrationNumber: null, countryOfResidence: null, natureOfControl: [], ukCompanyNumber: null, ...extra,
});
const company = (name: string, pscs: OwnershipPsc[], extra: Partial<OwnershipCompany> = {}): OwnershipCompany => ({
  name, url: `https://find-and-update.company-information.service.gov.uk/company/${name}`, pscUrl: `https://find-and-update.company-information.service.gov.uk/company/${name}/persons-with-significant-control`,
  found: true, pscs, statements: [], gleif: { lei: null, ultimateParent: null, exception: null }, ...extra,
});
const ownership: OwnershipSnapshot = {
  retrieved: "2026-12-06",
  sources: { companiesHouse: { name: "CH", url: "https://find-and-update.company-information.service.gov.uk", licence: "OGL", attribution: "OGL" }, gleif: { name: "GLEIF", url: "https://search.gleif.org/", api: "https://api.gleif.org/api/v1", licence: "CC0 1.0" } },
  coverage: { visibleSites: 6, sitesWithCompany: 5, companies: 7 },
  sites: {
    us: { companyNumber: "00000001", basis: "named" },
    chain: { companyNumber: "00000002", basis: "named" },
    person: { companyNumber: "00000004", basis: "name" },
    none: { companyNumber: "00000005", basis: "named" },
    lei: { companyNumber: "00000006", basis: "named" },
  },
  companies: {
    "00000001": company("EQUINIX (UK) LIMITED", [psc({ name: "Equinix, Inc.", countryRegistered: "United States", legalAuthority: "United States (Delaware)" })]),
    "00000002": company("OPCO LIMITED", [psc({ name: "HOLDCO LIMITED", countryRegistered: "England", ukCompanyNumber: "00000003" }), psc({ name: "Old owner", active: false, countryRegistered: "France" })]),
    "00000003": company("HOLDCO LIMITED", [psc({ name: "Kddi Corporation", countryRegistered: "Japan" })]),
    "00000004": company("FAMILY LIMITED", [psc({ kind: "individual", countryOfResidence: "United Kingdom" })]),
    "00000005": company("WIDELY HELD PLC", [], { statements: [{ text: "The company knows or has reasonable cause to believe that there is no registrable person", active: true }] }),
    "00000006": company("LEI UK LIMITED", [], { gleif: { lei: "L1", exception: null, ultimateParent: { lei: "P1", name: "AE GROUP S.A R.L.", country: "LU", jurisdiction: "LU", url: "https://search.gleif.org/#/record/P1" } } }),
  },
};

test("ownership follows UK companies up the PSC register to the first foreign controller", () => {
  assert.deepEqual(resolveOwners("00000001", ownership).map(o => [o.name, o.country, o.source]), [["Equinix, Inc.", "United States", "psc-foreign"]]);
  const chain = resolveOwners("00000002", ownership);
  assert.deepEqual(chain.map(o => [o.name, o.country, o.chain.length]), [["Kddi Corporation", "Japan", 2]]);
  assert.deepEqual(resolveOwners("00000004", ownership).map(o => [o.name, o.country]), [["Individuals", "United Kingdom"]]);
  assert.deepEqual(resolveOwners("00000005", ownership).map(o => [o.name, o.country, o.source]), [["Widely Held plc", NO_CONTROLLER, "uk-top"]]);
  assert.deepEqual(resolveOwners("00000006", ownership).map(o => [o.country, o.source]), [["Luxembourg", "gleif"]]);
  // Two controllers in different places are shared control.
  const shared: OwnershipSnapshot = { ...ownership, sites: { s: { companyNumber: "x", basis: "named" } }, companies: { ...ownership.companies, x: company("JV LIMITED", [psc({ name: "A", countryRegistered: "Spain" }), psc({ name: "B", countryRegistered: "Bermuda" })]) } };
  assert.equal(siteOwnership("s", shared)?.country, "Shared control");
});

test("a company reached by two routes is followed on both, and a loop stops without naming a false owner", () => {
  // A → B → D and A → D directly (as Virgin Media Operations → General Cable → VMSI, and → VMSI): D leads to Japan both times.
  const diamond: OwnershipSnapshot = { ...ownership, companies: {
    A: company("A LIMITED", [psc({ name: "B LIMITED", countryRegistered: "England", ukCompanyNumber: "B" }), psc({ name: "D LIMITED", countryRegistered: "England", ukCompanyNumber: "D" })]),
    B: company("B LIMITED", [psc({ name: "D LIMITED", countryRegistered: "England", ukCompanyNumber: "D" })]),
    D: company("D LIMITED", [psc({ name: "Kddi Corporation", countryRegistered: "Japan" })]),
    L1: company("LOOP ONE LIMITED", [psc({ name: "LOOP TWO LIMITED", countryRegistered: "England", ukCompanyNumber: "L2" })]),
    L2: company("LOOP TWO LIMITED", [psc({ name: "LOOP ONE LIMITED", countryRegistered: "England", ukCompanyNumber: "L1" })]),
  } };
  assert.deepEqual(resolveOwners("A", diamond).map(o => [o.name, o.country]), [["Kddi Corporation", "Japan"]]);
  assert.deepEqual(resolveOwners("L1", diamond).map(o => [o.name, o.country]), [["Loop One Limited", NO_CONTROLLER]]);
});

test("a chain that stops at a UK company listed on a regulated market counts as UK-owned by that company", () => {
  const listed = { "00000005": { ...LISTED_UK_COMPANIES.SC045551, name: "Widely Held plc" } };
  // Listed, no PSC: the plc is the owner, in the United Kingdom.
  assert.deepEqual(resolveOwners("00000005", ownership, [], listed).map(o => [o.name, o.country, o.source]), [["Widely Held plc", "United Kingdom", "listed"]]);
  // The same company, not on the list, stays "no controller named".
  assert.deepEqual(resolveOwners("00000005", ownership, [], {}).map(o => [o.name, o.country, o.source]), [["Widely Held plc", NO_CONTROLLER, "uk-top"]]);
  // Reached through a subsidiary, the plc is still the owner, at the end of the chain.
  const viaSub: OwnershipSnapshot = { ...ownership, companies: { ...ownership.companies, S: company("BANK SUBSIDIARY LIMITED", [psc({ name: "WIDELY HELD PLC", countryRegistered: "Scotland", ukCompanyNumber: "00000005" })]) } };
  assert.deepEqual(resolveOwners("S", viaSub, [], listed).map(o => [o.name, o.country, o.chain]), [["Widely Held plc", "United Kingdom", ["S", "00000005"]]]);
  // A listed company that does name an active PSC is followed as usual: the rule only applies where the chain stops.
  const withPsc: OwnershipSnapshot = { ...ownership, companies: { ...ownership.companies, "00000005": company("WIDELY HELD PLC", [psc({ name: "Kddi Corporation", countryRegistered: "Japan" })]) } };
  assert.deepEqual(resolveOwners("00000005", withPsc, [], listed).map(o => [o.name, o.country]), [["Kddi Corporation", "Japan"]]);
  // Shared with a foreign controller, the site stays shared control (as Kao Data: Legal & General and Infratil).
  const jv: OwnershipSnapshot = { ...ownership, sites: { s: { companyNumber: "J", basis: "named" } }, companies: { ...ownership.companies, J: company("JV LIMITED", [psc({ name: "WIDELY HELD PLC", countryRegistered: "England", ukCompanyNumber: "00000005" }), psc({ name: "Infratil", countryRegistered: "New Zealand" })]) } };
  assert.deepEqual(resolveOwners("J", jv, [], listed).map(o => [o.name, o.country]), [["Widely Held plc", "United Kingdom"], ["Infratil", "New Zealand"]]);
});

test("every listed UK company is a plc in the ownership snapshot, with no PSC and a source", () => {
  const snapshot = JSON.parse(readFileSync(new URL("../src/data/insights/snapshots/ownership.json", import.meta.url), "utf8")) as OwnershipSnapshot;
  assert.deepEqual(Object.keys(LISTED_UK_COMPANIES).sort(), ["00048839", "01417162", "01833679", "SC045551", "SC095000"]);
  for (const [number, plc] of Object.entries(LISTED_UK_COMPANIES)) {
    const record = snapshot.companies[number];
    assert.ok(record, `${plc.name} is in the snapshot`);
    assert.equal(record.profile?.type, "plc", `${plc.name} is a public limited company`);
    assert.equal(record.pscs.filter(p => p.active).length, 0, `${plc.name} names no PSC`);
    assert.ok(plc.register.endsWith(`/company/${number}`));
    assert.ok(plc.sources.length > 0 && plc.sources.every(s => s.url.startsWith("https://") && s.quote.length > 0));
    assert.match(plc.isin, /^GB[0-9A-Z]{10}$/);
  }
  // Non-listed UK companies with no PSC (for example Monch Topco, Pulsant's parent) are still "no controller named".
  assert.equal(resolveOwners("13469899", snapshot)[0].country, NO_CONTROLLER);
  assert.deepEqual(resolveOwners("SC045551", snapshot).map(o => [o.name, o.country, o.source]), [["NatWest Group plc", "United Kingdom", "listed"]]);
});

test("register country text and governing laws become countries", () => {
  assert.equal(normaliseCountry("England And Wales"), "United Kingdom");
  assert.equal(normaliseCountry("Delaware, Usa"), "United States");
  assert.equal(normaliseCountry("Us Law"), "United States");
  assert.equal(normaliseCountry("Nyse Regulation (Nyser)"), "United States");
  assert.equal(normaliseCountry("Bvi Bc Act 2004"), "British Virgin Islands");
  assert.equal(normaliseCountry("Companies Act 2006"), "United Kingdom");
  assert.equal(normaliseCountry("Trust Deed Agreement"), null);
  assert.equal(normaliseCountry("Japan"), "Japan");
  assert.equal(isForeign("Japan"), true);
  assert.equal(isForeign(NO_CONTROLLER), false);
  assert.equal(isForeign("Shared control"), false);
});

test("ownership shares count sites and published megawatts by owner country", () => {
  const summary = buildOwnership([
    { id: "us", operator: "Equinix", mw: 10 },
    { id: "chain", operator: "Telehouse", mw: null },
    { id: "person", operator: "Family", mw: 2 },
    { id: "none", operator: "Bank", mw: null },
    { id: "lei", operator: "AtlasEdge", mw: null },
    { id: "unmatched", operator: "Nobody", mw: 5 },
  ], ownership);
  assert.equal(summary.visible, 6);
  assert.equal(summary.covered, 5);
  assert.equal(summary.coveredNamed, 4);
  assert.equal(summary.foreignSites, 3);
  assert.equal(summary.foreignShare, 3 / 5);
  assert.equal(summary.ukTopNoController, 1);
  assert.equal(summary.mwTotal, 12);
  assert.equal(summary.mwSites, 2);
  assert.deepEqual(summary.byCountry.map(row => [row.country, row.sites]), [["Japan", 1], ["Luxembourg", 1], [NO_CONTROLLER, 1], ["United Kingdom", 1], ["United States", 1]]);
  assert.ok(!summary.topOwners.some(owner => owner.name === "Individuals"));
});

test("the ownership snapshot only covers sites with a recorded operating company and stores no individual's name", () => {
  const snapshot = JSON.parse(readFileSync(new URL("../src/data/insights/snapshots/ownership.json", import.meta.url), "utf8")) as OwnershipSnapshot;
  assert.match(snapshot.retrieved, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(snapshot.sources.gleif.licence, "CC0 1.0");
  assert.equal(Object.keys(snapshot.sites).length, snapshot.coverage.sitesWithCompany);
  for (const [id, site] of Object.entries(snapshot.sites)) {
    assert.ok(snapshot.companies[site.companyNumber], `${id} has its company`);
    const profile = JSON.parse(readFileSync(new URL(`../research/profiles/${id}.json`, import.meta.url), "utf8"));
    assert.ok(profile.sources.some((s: { id: string; url: string }) => s.id === "ch-company" && s.url.endsWith(`/company/${site.companyNumber}`)), `${id} matches its profile`);
  }
  for (const c of Object.values(snapshot.companies)) for (const p of c.pscs) if (p.kind === "individual") assert.equal(p.name, null);
});

test("the From the Atlas owner and owner-country cards add up to the ownership story's totals", () => {
  const snapshot = JSON.parse(readFileSync(new URL("../src/data/insights/snapshots/ownership.json", import.meta.url), "utf8")) as OwnershipSnapshot;
  // The live story's inputs: every traced site, plus the untraced rest of the mapped set.
  const traced = Object.keys(snapshot.sites).map(id => ({ id, operator: null, mw: null }));
  const untraced = Array.from({ length: snapshot.coverage.visibleSites - traced.length }, (_, i) => ({ id: `untraced-${i}`, operator: null, mw: null }));
  const story = buildOwnership([...traced, ...untraced], snapshot);
  const cards = atlasOwnershipCards(story);
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
  assert.equal(story.visible, snapshot.coverage.visibleSites);
  assert.equal(story.covered, snapshot.coverage.sitesWithCompany);

  // Country card: the story's buckets, the tail folded into one row, each traced site in exactly one bar.
  assert.equal(cards.countryCount, story.byCountry.length);
  assert.equal(sum(cards.countryRows.map(row => row.value)), story.covered);
  const shown = cards.countryRows.filter(row => row.label !== "All other countries");
  assert.deepEqual(shown.map(row => [row.label, row.value]), story.byCountry.slice(0, shown.length).map(row => [row.country, row.sites]));
  const rest = story.byCountry.slice(shown.length);
  assert.equal(cards.countryRows.length - shown.length, rest.length > 0 ? 1 : 0);
  assert.equal(sum(shown.filter(row => isForeign(row.label)).map(row => row.value)) + sum(rest.filter(row => isForeign(row.country)).map(row => row.sites)), story.foreignSites);

  // Owners card: the story's owners in the same order with the same counts; the other bucket holds the rest.
  assert.equal(cards.ownerCount, story.owners.length);
  assert.equal(sum(cards.ownerRows.map(row => row.value)), sum(story.owners.map(owner => owner.sites)));
  const named = cards.ownerRows.filter(row => row.label !== "All other owners");
  assert.deepEqual(named.map(row => [row.label, row.value]), story.ownerRows.slice(0, named.length).map(row => [row.label, row.value]));
  assert.ok(!cards.ownerRows.some(row => row.label === "Individuals"));
  assert.ok(cards.ownerRows.length <= 9 && cards.countryRows.length <= 9);
  assert.ok(cards.ownerCount < cards.operatingCompanies, "several operators share one parent");
});

test("the ownership cards are empty, not broken, when no site is traced", () => {
  const cards = atlasOwnershipCards(buildOwnership([{ id: "not-in-the-snapshot", operator: null, mw: null }], ownership));
  assert.deepEqual([cards.ownerRows, cards.countryRows, cards.ownerCount, cards.countryCount], [[], [], 0, 0]);
});
