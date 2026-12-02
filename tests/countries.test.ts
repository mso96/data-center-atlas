import test from "node:test";
import assert from "node:assert/strict";
import { DemoDataCenterRepository } from "../src/data/demo/repository";
import { loadExplorer } from "../src/data/explorer";
import { readFileSync } from "node:fs";
import { coverage, defaultCountry, enabledCountries, isCountryEnabled } from "../src/domain/countries";

test("the UK coverage date matches the last official-source review", { skip: coverage?.code !== "GB" }, () => {
  const curation = JSON.parse(readFileSync("research/uk-curation.json", "utf8"));
  assert.equal(coverage!.reviewedAt, curation.reviewedAt);
});

test("closed countries fall back to the default country and are listed as coming soon", { skip: enabledCountries === null }, async () => {
  const repository = new DemoDataCenterRepository();
  for (const countryCode of [undefined, "FI", "XX"]) {
    const result = await loadExplorer(repository, { filters: { countryCode }, page: 1, selectedId: "demo-002" }, "demo");
    assert.equal(result.query.filters.countryCode, defaultCountry);
    assert.ok(result.page.items.every(facility => isCountryEnabled(facility.countryCode)));
    assert.ok(result.features.features.every(feature => feature.id !== "demo-002"));
    assert.equal(result.selected, null); // a closed country's facility cannot be opened
  }
  const { options } = await loadExplorer(repository, { filters: {}, page: 1, selectedId: null }, "demo");
  assert.deepEqual(options.countries.filter(c => !c.comingSoon).map(c => c.code), [...enabledCountries!].filter(code => options.countries.some(c => c.code === code)));
  assert.ok(options.countries.some(c => c.comingSoon)); // other countries remain visible, greyed out
});
