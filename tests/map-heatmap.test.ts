import test from "node:test";
import assert from "node:assert/strict";
import { heatmapPoints, mwCoverage, mwCoverageLabel, parseMapView, sourcedMegawatts, sourcedMegawattsById, withMapView, type HeatmapSite } from "../src/domain/map-heatmap";
import { withSourcedMw } from "../src/data/explorer";
import { detailHref, returnQuery } from "../src/domain/detail-navigation";
import { serializeQuery, parseQuery } from "../src/domain/explorer-query";
import type { FacilityMetrics, MapFeature, MapFeatures } from "../src/data/repository";

const metrics = (id: string, glances: FacilityMetrics["glances"], powerCapacityMw: number | null = null): FacilityMetrics =>
  ({ id, powerCapacityMw, glances, operator: null, city: null, address: null, status: "operational" });
const itPower = (value: string) => ({ glance: "itPower", value, label: "IT power" });

test("the map view is read from ?view= and defaults to dots", () => {
  assert.equal(parseMapView(new URLSearchParams("")), "dots");
  assert.equal(parseMapView(new URLSearchParams("view=heatmap")), "heatmap");
  assert.equal(parseMapView(new URLSearchParams("view=heatmap-mw")), "heatmap-mw");
  assert.equal(parseMapView(new URLSearchParams("view=HeatMap")), "heatmap");
  assert.equal(parseMapView(new URLSearchParams("view=dots")), "dots");
  // Unknown values, and the timeline's own view names, fall back to the default.
  assert.equal(parseMapView(new URLSearchParams("view=london")), "dots");
  assert.equal(parseMapView(new URLSearchParams("view=<script>")), "dots");
});

test("the view is added to the explorer query without losing filters, and dots adds nothing", () => {
  const query = serializeQuery({ filters: { countryCode: "GB", city: "London", operator: "Equinix" }, page: 2, selectedId: "dc-1" });
  const withHeat = withMapView(query, "heatmap-mw");
  const params = new URLSearchParams(withHeat);
  assert.equal(params.get("view"), "heatmap-mw");
  assert.deepEqual(parseQuery(params), parseQuery(new URLSearchParams(query)));
  assert.equal(withMapView(query, "dots"), query);
  assert.equal(withMapView("", "dots"), "");
  assert.equal(withMapView("", "heatmap"), "view=heatmap");
  // An existing view is replaced, not duplicated.
  assert.equal(new URLSearchParams(withMapView(withHeat, "heatmap")).getAll("view").join(), "heatmap");
  assert.equal(new URLSearchParams(withMapView(withHeat, "dots")).has("view"), false);
});

test("a facility page's return link keeps the heatmap view", () => {
  assert.equal(new URLSearchParams(returnQuery("city=London&view=heatmap", "dc-9")).get("view"), "heatmap");
  assert.equal(new URLSearchParams(returnQuery("city=London&view=bogus", "dc-9")).has("view"), false);
  const href = detailHref({ id: "dc-9", detailPath: "/united-kingdom/site" }, "countryCode=GB&view=heatmap-mw");
  const back = new URLSearchParams(new URL(href, "https://example.test").searchParams.get("return")!);
  assert.equal(back.get("view"), "heatmap-mw");
  assert.equal(back.get("countryCode"), "GB");
  assert.equal(back.get("selected"), "dc-9");
});

test("sourced MW comes only from a verified itPower fact with one single-site figure", () => {
  assert.equal(sourcedMegawatts(metrics("a", [itPower("20 MW")])), 20);
  assert.equal(sourcedMegawatts(metrics("a", [itPower("Up to 12 MW")])), 12);
  assert.equal(sourcedMegawatts(metrics("a", [itPower("250 kW")])), 0.25);
  // No fact: missing, never estimated, even when the unsourced record field has a number.
  assert.equal(sourcedMegawatts(metrics("a", [], 50)), null);
  assert.equal(sourcedMegawatts(metrics("a", [{ glance: "totalPower", value: "30 MW" }])), null);
  // Campus or multi-site totals, apparent power and conflicting figures are not one site's capacity.
  assert.equal(sourcedMegawatts(metrics("a", [itPower("55 MW across two facilities")])), null);
  assert.equal(sourcedMegawatts(metrics("a", [itPower("10 MVA")])), null);
  assert.equal(sourcedMegawatts(metrics("a", [itPower("32 MW (64 MW when fully built out)")])), null);
  assert.equal(sourcedMegawatts(metrics("a", [itPower("0 MW")])), null);
  assert.equal(sourcedMegawatts(metrics("a", [itPower("to be confirmed")])), null);
  const byId = sourcedMegawattsById([metrics("a", [itPower("8 MW")]), metrics("b", [], 40), metrics("c", [itPower("2 MW")])]);
  assert.deepEqual([...byId], [["a", 8], ["c", 2]]);
});

const sites: HeatmapSite[] = [
  { id: "a", coordinates: [-0.6, 51.5], sourcedMw: 20 },
  { id: "b", coordinates: [-0.5, 51.5] },
  { id: "c", coordinates: [-0.1, 51.5], sourcedMw: 0.25 },
  { id: "d", coordinates: [-2.2, 53.4], sourcedMw: null },
  { id: "e", coordinates: [-3.2, 55.9], sourcedMw: Number.NaN },
];

test("count mode weighs every site as 1, including sites without MW", () => {
  const points = heatmapPoints(sites, "heatmap");
  assert.deepEqual(points.map(point => point.id), ["a", "b", "c", "d", "e"]);
  assert.ok(points.every(point => point.properties.weight === 1));
  assert.deepEqual(points[0].geometry.coordinates, [-0.6, 51.5]);
});

test("MW mode uses only sourced MW figures as weights and leaves the rest out", () => {
  const points = heatmapPoints(sites, "heatmap-mw");
  assert.deepEqual(points.map(point => [point.id, point.properties.weight]), [["a", 20], ["c", 0.25]]);
});

test("the MW label counts sites with published capacity against all mapped sites", () => {
  const coverage = mwCoverage(sites);
  assert.deepEqual(coverage, { withMw: 2, total: 5, mw: 20.25 });
  assert.equal(mwCoverageLabel(coverage), "Based on 2 of 5 sites with published capacity");
  assert.equal(mwCoverageLabel({ withMw: 41, total: 1239 }), "Based on 41 of 1,239 sites with published capacity");
  assert.equal(mwCoverageLabel({ withMw: 0, total: 1 }), "Based on 0 of 1 site with published capacity");
  assert.equal(mwCoverageLabel(mwCoverage([])), "Based on 0 of 0 sites with published capacity");
});

test("explorer map features carry sourced MW joined by id, for the open country only", async () => {
  const feature = (id: string): MapFeature => ({ type: "Feature", id, geometry: { type: "Point", coordinates: [-0.1, 51.5] }, properties: { id, name: id, operator: null, status: "operational", isDemo: false } });
  const features: MapFeatures = { type: "FeatureCollection", features: [feature("a"), feature("b"), feature("c")], matchingCount: 3, missingCoordinatesCount: 0 };
  let requested: unknown;
  const repository = { listFacilityMetrics: async (filters?: unknown) => {
    requested = filters;
    return [metrics("a", [itPower("9.4 MW")]), metrics("b", [], 30), metrics("c", [itPower("98 MW across the three buildings")]), metrics("z", [itPower("5 MW")])];
  } };
  const result = await withSourcedMw(repository, features, "GB");
  assert.deepEqual(requested, { mappedOnly: true, countryCode: "GB" });
  assert.deepEqual(result.features.map(f => [f.id, f.properties.sourcedMw]), [["a", 9.4], ["b", undefined], ["c", undefined]]);
  assert.equal("sourcedMw" in result.features[1].properties, false);
  // A site that is not on the map (z) never adds to the map's figures.
  assert.equal(result.features.length, 3);
  assert.equal(mwCoverageLabel(mwCoverage(result.features.map(f => ({ id: f.id, coordinates: f.geometry.coordinates, sourcedMw: f.properties.sourcedMw })))), "Based on 1 of 3 sites with published capacity");
});
