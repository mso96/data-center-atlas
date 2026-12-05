import assert from "node:assert/strict";
import test from "node:test";
import cca from "../src/data/insights/snapshots/cca-data-centres.json";
import desnz from "../src/data/insights/snapshots/desnz-gb-electricity.json";
import neso from "../src/data/insights/snapshots/neso-data-centre-demand.json";
import { groupFacilityMetrics } from "../src/data/facility-metrics";
import { loadAtlasInsights } from "../src/data/insights";
import { SqliteDataCenterRepository } from "../src/data/sqlite/repository";
import { migrate, openDatabase, writeRecord } from "../src/data/sqlite/database";
import { saveProfile } from "../src/data/research/profiles";
import { demoFacilities } from "../src/data/demo/facilities";
import { buildAtlasInsights, countryOfPostcode, publishedOpeningYear, ukPostcodeParts, type InsightSite } from "../src/domain/insights";
import { ccaTargetRows, desnzAreaRows, desnzYearRows, formatGridShare, formatTargetPercent, formatTwh, nesoDemandRows } from "../src/domain/official-figures";

const site = (extra: Partial<InsightSite> & Pick<InsightSite, "operator" | "city" | "address" | "status">, glances: InsightSite["glances"] = [], powerCapacityMw: number | null = null): InsightSite => ({
  powerCapacityMw, glances, ...extra,
});

test("postcode country follows the area, with the CH district split", () => {
  const country = (address: string) => countryOfPostcode(ukPostcodeParts(address));
  assert.equal(country("Unit 2, Powergate Business Park, Volt Avenue, London, NW10 6PW, United Kingdom"), "England");
  assert.equal(country("1 Churchill Place, London, E14 5RB, United Kingdom"), "England");
  assert.equal(ukPostcodeParts("1 Churchill Place, London, E14 5RB")?.district, 14);
  assert.equal(ukPostcodeParts("somewhere E1 6AN")?.district, 1);
  assert.equal(country("12 Liverpool Road, Slough, SL1 4QZ, United Kingdom"), "England");
  assert.equal(country("122 Oyster Lane, West Byfleet, KT14 7JU, United Kingdom"), "England");
  assert.equal(country("Unit 2, Dunkirk Trading Estate, Chester, CH1 6LT, United Kingdom"), "England");
  assert.equal(country("Unit 2, Georgia Avenue, Bromborough, Wirral, CH62 3RD, United Kingdom"), "England");
  assert.equal(country("CH5 1AB"), "Wales");
  assert.equal(country("Celtic Way, Newport, NP10 8BE, United Kingdom"), "Wales");
  assert.equal(country("177 Bothwell Street, Glasgow, G2 7EL, United Kingdom"), "Scotland");
  assert.equal(country("Maydown Road, Derry, BT47 6UJ, United Kingdom"), "Northern Ireland");
  assert.equal(country("a mixed SY1 1AA address"), null);
  assert.equal(country("no postcode here"), null);
  assert.equal(ukPostcodeParts("first E14 5RB and later SL1 4QZ")?.area, "SL");
});

test("an opening year is kept only when the fact names one year and is not a plan", () => {
  assert.equal(publishedOpeningYear("2000"), 2000);
  assert.equal(publishedOpeningYear("Summer 2024"), 2024);
  assert.equal(publishedOpeningYear("June 2025"), 2025);
  assert.equal(publishedOpeningYear("April 2010"), 2010);
  assert.equal(publishedOpeningYear("1990; primary home of LINX since 1994"), null);
  assert.equal(publishedOpeningYear("2025, following a $1 billion investment announced in 2024"), null);
  assert.equal(publishedOpeningYear("Opened 2016; permanently closed in 2024"), null);
  assert.equal(publishedOpeningYear("Planned for Q3 2027; £350 million investment"), null);
  assert.equal(publishedOpeningYear(""), null);
});

test("atlas charts reuse the header power rules and do not treat silence as a no", () => {
  const insights = buildAtlasInsights([
    site({ operator: "Alpha", city: "London", address: "1 Dock, London, E14 5RB, United Kingdom", status: "operational" }, [{ glance: "itPower", value: "720 kW" }, { glance: "carrierNeutral", value: "Yes" }, { glance: "opened", value: "2016" }]),
    site({ operator: "Alpha", city: "London", address: "2 Other, London, E1 6AN, United Kingdom", status: null }, [{ glance: "carrierNeutral", value: "Not carrier-neutral" }]),
    site({ operator: "Beta", city: "Slough", address: "12 Liverpool Road, Slough, SL1 4QZ, United Kingdom", status: "planned" }, [{ glance: "itPower", value: "40 kW per rack" }, { glance: "opened", value: "1990 and 1994" }], 99),
    site({ operator: "Beta", city: "Edinburgh", address: "7 Bankhead Medway, Edinburgh, EH11 4BY, United Kingdom", status: "under-construction" }, [{ glance: "opened", value: "Planned for 2027" }], 4),
    site({ operator: null, city: "Newport", address: "Celtic Way, Newport, NP10 8BE, United Kingdom", status: "operational" }, [{ glance: "itPower", value: "4.2 MW" }, { glance: "opened", value: "Summer 2024" }]),
    site({ operator: "Gamma", city: "Chester", address: "Dunkirk, Chester, CH1 6LT, United Kingdom", status: null }),
    site({ operator: "Gamma", city: "Derry", address: "Maydown Road, Derry, BT47 6UJ, United Kingdom", status: "closed" }),
  ]);
  assert.equal(insights.total, 7);
  assert.equal(insights.operating, 4);
  assert.equal(insights.unlabelled, 2);
  assert.equal(insights.planned, 1);
  assert.equal(insights.building, 1);
  assert.match(insights.takeaway, /4 of 7 sites are listed as operating/);
  assert.match(insights.statusNote, /2 have no status/);
  assert.equal(insights.carrierYes, 1);
  assert.equal(insights.carrierNo, 1);
  assert.equal(insights.carrierUnstated, 5);
  // The per-rack fact blocks Beta's 99 MW. The record's 4 MW is used only because that site has no itPower fact.
  assert.equal(insights.powerSites, 3);
  assert.ok(Math.abs(insights.powerMw - (0.72 + 4 + 4.2)) < 1e-9);
  const alpha = insights.power.find(row => row.label === "Alpha");
  assert.equal(alpha?.valueLabel, "0.7 MW");
  assert.equal(alpha?.note, "1 of 2 sites");
  // Beta's per-rack fact is left out, so only the other Beta site's 4 MW record remains.
  const beta = insights.power.find(row => row.label === "Beta");
  assert.equal(beta?.valueLabel, "4 MW");
  assert.equal(beta?.note, "1 of 2 sites");
  assert.equal(insights.docklands, 1);
  assert.equal(insights.docklandsInLondon, 1);
  assert.equal(insights.london, 2);
  assert.equal(insights.nations.find(row => row.label === "England")?.value, 4);
  assert.equal(insights.nations.find(row => row.label === "Scotland")?.value, 1);
  assert.equal(insights.nations.find(row => row.label === "Wales")?.value, 1);
  assert.equal(insights.nations.find(row => row.label === "Northern Ireland")?.value, 1);
  assert.equal(insights.openingFacts, 4);
  assert.equal(insights.openingYears, 2);
  assert.equal(insights.openingTimeline, null);
  assert.match(insights.openingNote, /not charted/);
});

test("an opening-year chart appears only when at least half the sites name one year", () => {
  const year = (value: string): InsightSite => site({ operator: "Alpha", city: "London", address: "London, E14 5RB", status: "operational" }, [{ glance: "opened", value }]);
  const charted = buildAtlasInsights([year("2001"), year("2001"), year("2008"), site({ operator: "Alpha", city: "London", address: "London, E1 6AN", status: "operational" })]);
  assert.equal(charted.openingTimeline?.map(row => `${row.label}:${row.valueLabel}`).join(", "), "2001:2, 2008:1");
  const sparse = buildAtlasInsights([year("2001"), site({ operator: "A", city: "London", address: "London, E1 6AN", status: null }), site({ operator: "B", city: "Slough", address: "Slough, SL1 4QZ", status: null })]);
  assert.equal(sparse.openingTimeline, null);
});

test("stored metrics keep the reviewed city correction and the header's power facts", async () => {
  const grouped = groupFacilityMetrics([
    { id: "dc-94b2a635daeeeb5271647b957804a0cf", power_mw: 10, operator: "Unknown", city: "800-935-6966", address: "Slough, SL1 4BG", status: "operational", glance: "itPower", value: "720 kW" },
    { id: "dc-94b2a635daeeeb5271647b957804a0cf", power_mw: 10, operator: "Unknown", city: "800-935-6966", address: "Slough, SL1 4BG", status: "operational", glance: "carrierNeutral", value: "Yes" },
  ]);
  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].city, "Slough");
  assert.equal(grouped[0].operator, null);
  assert.equal(grouped[0].glances.length, 2);
  const fromRows = buildAtlasInsights(grouped.map(row => ({ ...row })));
  assert.equal(fromRows.powerSites, 1);
  assert.ok(Math.abs(fromRows.powerMw - 0.72) < 1e-9);
  assert.equal(fromRows.towns[0].label, "Slough");

  const db = openDatabase(":memory:");
  migrate(db);
  try {
    const base = demoFacilities[0];
    writeRecord(db, "test", { ...base, id: "kw", sourceId: "kw", isDemo: false, name: "London hall", operator: "Alpha", city: "London", address: "1 Dock, London, E14 5RB, United Kingdom", status: "operational", powerCapacityMw: null, countryCode: "GB", country: "United Kingdom" });
    writeRecord(db, "test", { ...base, id: "plain", sourceId: "plain", isDemo: false, name: "Slough hall", operator: "Beta", city: "Slough", address: "12 Road, Slough, SL1 4QZ, United Kingdom", status: null, powerCapacityMw: 3, countryCode: "GB", country: "United Kingdom" });
    saveProfile(db, {
      facilityId: "kw", status: "reviewed", reviewNote: "Fixture", identity: { nameMatched: true, operatorMatched: true, addressMatched: true, notes: "Fixture" },
      aliases: [], sources: [{ id: "operator", url: "https://example.com/fixture", title: "Fixture", accessedAt: "2026-12-05", publishedAt: null }],
      facts: [{ id: "power", section: "specs", category: "Power", label: "IT power", value: "720 kW", glance: "itPower", sourceIds: ["operator"], status: "verified" }],
    });
    const insights = await loadAtlasInsights(new SqliteDataCenterRepository(db));
    assert.equal(insights.total, 2);
    assert.equal(insights.operating, 2);
    assert.equal(insights.unlabelled, 1);
    assert.equal(insights.powerSites, 2);
    assert.ok(Math.abs(insights.powerMw - 3.72) < 1e-9);
    assert.equal(insights.docklands, 1);
    assert.equal(insights.nations.find(row => row.label === "England")?.value, 2);
  } finally { db.close(); }
});

test("government snapshots keep the workbook cells and only round on the label", () => {
  const latest = desnz.greatBritain[desnz.greatBritain.length - 1];
  assert.equal(latest.year, 2024);
  assert.equal(latest.sites, 239);
  assert.ok(Math.abs(latest.twh - 4.45953758201) < 1e-9);
  assert.equal(formatTwh(latest.twh), "4.46 TWh");
  assert.equal(formatGridShare(latest.gridShare), "1.8%");
  assert.equal(desnz.articleHeadline.twh, 4.5);
  assert.equal(desnz.articleHeadline.gridPercent, 2);
  assert.equal(desnz.greatBritain[0].sites, 221);
  const areas = desnzAreaRows(desnz.areas2024);
  assert.equal(areas.reduce((sum, _row, index) => sum + desnz.areas2024[index].sites2024, 0), 239);
  assert.ok(Math.abs(desnz.areas2024.reduce((sum, area) => sum + area.twh2024, 0) - latest.twh) < 1e-6);
  assert.equal(formatTwh(desnz.slough2024.twh), "1.29 TWh");
  assert.equal(formatGridShare(desnz.slough2024.gridShare), "65.2%");
  assert.equal(desnzYearRows(desnz.greatBritain).at(-1)?.note, "1.8%");
  assert.equal(neso.demand[0].gwh, 4603);
  assert.equal(neso.demand.at(-1)?.gwh, 23489);
  assert.equal(formatTwh(4603 / 1000), "4.60 TWh");
  assert.equal(nesoDemandRows(neso.demand)[0].valueLabel, "4.60 TWh");
  assert.equal(neso.source.uploaded, "2026-09-09");
  assert.equal(cca.facilities.currentlyInScheme, 227);
  assert.equal(cca.facilities.records, 304);
  assert.equal(cca.operatorsCurrentlyInScheme, 81);
  assert.equal(formatTargetPercent(0.08333), "8.333%");
  assert.equal(ccaTargetRows(cca.target.improvement).map(row => row.valueLabel).join(", "), "1%, 8.333%, 13.75%, 15%, 4.539%, 19.021%");
  assert.equal(cca.source.retrieved, "2026-12-05");
  assert.equal(desnz.source.retrieved, "2026-12-05");
});
