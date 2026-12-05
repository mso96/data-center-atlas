import assert from "node:assert/strict";
import test from "node:test";
import { buildHeaderStats, publishedPowerMw, summarizeItPower, type PowerSite } from "../src/domain/header-stats";

const site = (glances: PowerSite["glances"], powerCapacityMw: number | null = null): PowerSite => ({ powerCapacityMw, glances });

test("power figures normalise kW and W into MW and ignore anything that is not one site total", () => {
  assert.equal(publishedPowerMw("720 kW"), 0.72);
  assert.equal(publishedPowerMw("4.2 MW"), 4.2);
  assert.equal(publishedPowerMw("9,600 kW"), 9.6);
  assert.equal(publishedPowerMw("1,500 W"), 0.0015);
  assert.equal(publishedPowerMw("712 kW (0.712 MW)"), 0.712);
  assert.equal(publishedPowerMw("Up to 12 MW"), 12);
  assert.equal(publishedPowerMw("31 MW across five floors"), 31);
  assert.equal(publishedPowerMw("40 kW per rack"), null);
  assert.equal(publishedPowerMw("1.5–3.5 kW/m²"), null);
  assert.equal(publishedPowerMw("2 MVA"), null);
  assert.equal(publishedPowerMw("9,600 kW site capacity; 2 MVA spare"), null);
  assert.equal(publishedPowerMw("55 MW across two facilities"), null);
  assert.equal(publishedPowerMw("98 MW across the three buildings (London 6: 27 MW, London 7: up to 48 MW)"), null);
  assert.equal(publishedPowerMw("32 MW (64 MW when fully built out)"), null);
  assert.equal(publishedPowerMw("8 MW initially, planned to scale to 38 MW"), null);
  assert.equal(publishedPowerMw(""), null);
});

test("IT power sum counts only sites with one usable figure", () => {
  const summary = summarizeItPower([
    site([{ glance: "itPower", value: "720 kW" }]),
    site([{ glance: "itPower", value: "4.2 MW" }]),
    site([{ glance: "itPower", value: "9,600 kW" }]),
    site([{ glance: "itPower", value: "40 kW per rack" }], 99),
    site([{ glance: "totalPower", value: "18 MVA" }]),
    site([]),
    site([], 10),
  ]);
  // The per-rack itPower fact blocks the record's 99 MW. A totalPower fact is a different measure and is not summed.
  assert.equal(summary.sites, 4);
  assert.ok(Math.abs(summary.mw - (0.72 + 4.2 + 9.6 + 10)) < 1e-9);
});

test("header labels the power sum with its coverage and does not call a partial sum the national total", () => {
  const stats = buildHeaderStats({
    sites: [
      site([{ glance: "itPower", value: "720 kW" }, { glance: "carrierNeutral", value: "Yes" }]),
      site([{ glance: "itPower", value: "4.2 MW" }]),
      site([{ glance: "itPower", value: "32 MW (64 MW when fully built out)" }]),
      site([]),
    ],
    operators: 3,
    places: 2,
    countryName: "United Kingdom",
    includeGrid: true,
  });
  const power = stats.figures.find(figure => figure.id === "power");
  assert.ok(power);
  assert.equal(power.text, "4.9 MW");
  assert.equal(power.caption, "IT power · 2 of 4 sites");
  assert.match(power.title ?? "", /not a national total/i);
  assert.equal(stats.figures.find(figure => figure.id === "sites")?.text, "4");
  assert.equal(stats.figures.find(figure => figure.id === "sites")?.caption, "UK sites");
  assert.equal(stats.figures.find(figure => figure.id === "operators")?.value, 3);
  assert.equal(stats.figures.find(figure => figure.id === "places")?.value, 2);
  assert.equal(stats.figures.find(figure => figure.id === "carrier-neutral")?.text, "1");
  const grid = stats.figures.find(figure => figure.id === "grid");
  assert.equal(grid?.text, "2%");
  assert.match(grid?.caption ?? "", /DESNZ 2024/);
  assert.match(grid?.title ?? "", /Great Britain/);
  assert.match(grid?.title ?? "", /Northern Ireland/);
  assert.equal(grid?.animate, false);
});

test("an empty visible set does not invent a power total", () => {
  const stats = buildHeaderStats({ sites: [site([]), site([{ glance: "itPower", value: "per rack 5 kW" }])], operators: 0, places: 0, countryName: "United Kingdom", includeGrid: false });
  assert.equal(stats.figures.find(figure => figure.id === "power"), undefined);
  assert.equal(stats.figures.some(figure => figure.id === "grid"), false);
  assert.equal(stats.figures.find(figure => figure.id === "sites")?.value, 2);
});
