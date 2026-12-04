import test from "node:test";
import assert from "node:assert/strict";
import { clusterAction, distanceMetres, sitesOf, stackFeatures } from "../src/domain/map-stacks";
import type { MapFeature } from "../src/data/repository";

const site = (id: string, name: string, lon: number, lat: number, operator: string | null = "Telehouse"): MapFeature => ({
  type: "Feature", id, geometry: { type: "Point", coordinates: [lon, lat] },
  properties: { id, name, operator, status: "operational", isDemo: false, detailPath: `/united-kingdom/${id}` },
});
// Four buildings on one postcode point (the East India Dock bug), one a few metres off, and a separate site.
const telehouse = [
  site("north", "Telehouse North", -0.002022, 51.51207), site("east", "Telehouse East", -0.002022, 51.51207),
  site("west", "Telehouse West", -0.002022, 51.51207), site("north-two", "Telehouse North Two", -0.00203, 51.512072),
];
const globalSwitch = site("gs", "Global Switch London East", -0.0045, 51.5125, "Global Switch");

test("sites on one point share a marker that counts and lists every site", () => {
  const { features, sites } = stackFeatures([...telehouse, globalSwitch]);
  assert.equal(features.length, 2);
  const stack = features.find(f => f.properties.count > 1)!;
  assert.equal(stack.properties.count, 4);
  assert.equal(stack.properties.name, "4 sites at this location");
  assert.equal(stack.properties.operator, "Telehouse");
  assert.deepEqual(sites.get(stack.id)!.map(s => s.properties.name), ["Telehouse East", "Telehouse North", "Telehouse North Two", "Telehouse West"]);
  // The marker counts sum to the number of sites, so cluster numbers match what can be reached.
  assert.equal(features.reduce((sum, f) => sum + f.properties.count, 0), 5);
  const single = features.find(f => f.properties.count === 1)!;
  assert.equal(single.id, "gs");
  assert.deepEqual(sites.get("gs")!.map(s => s.id), ["gs"]);
});

test("separate buildings keep their own markers, and the grouping does not depend on input order", () => {
  const apart = [site("a", "A", -0.6228, 51.5222), site("b", "B", -0.6244, 51.5226)]; // about 120 m apart
  assert.ok(distanceMetres(apart[0].geometry.coordinates, apart[1].geometry.coordinates) > 100);
  assert.equal(stackFeatures(apart).features.length, 2);
  const forwards = stackFeatures([...telehouse, globalSwitch]).features.map(f => [f.id, f.properties.count]);
  const backwards = stackFeatures([globalSwitch, ...telehouse].reverse()).features.map(f => [f.id, f.properties.count]);
  assert.deepEqual(new Map(backwards as [string, number][]), new Map(forwards as [string, number][]));
  assert.deepEqual(stackFeatures([]).features, []);
});

test("a cluster zooms in while that separates its markers, and lists its sites when it cannot", () => {
  const { features, sites } = stackFeatures([...telehouse, globalSwitch]);
  assert.equal(clusterAction({ expansionZoom: 15, maxZoom: 18, markers: features }), "zoom");
  // At the deepest zoom, or for markers on one point, zooming further would not help.
  assert.equal(clusterAction({ expansionZoom: 19, maxZoom: 18, markers: features }), "list");
  const samePoint = [site("x", "X", 1, 50), site("y", "Y", 1.00001, 50)].map(f => ({ geometry: f.geometry }));
  assert.equal(clusterAction({ expansionZoom: 15, maxZoom: 18, markers: samePoint }), "list");
  // Listing a cluster expands each shared marker into its sites.
  const listed = sitesOf(features.map(f => f.id), sites);
  assert.equal(listed.length, 5);
  assert.deepEqual(listed.map(s => s.properties.name)[0], "Global Switch London East");
});
