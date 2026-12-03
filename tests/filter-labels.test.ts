import test from "node:test";
import assert from "node:assert/strict";
import { filterLabel, statusLabel } from "../src/domain/data-center";

test("active filter tags show readable stage and country names, not raw values", () => {
  assert.equal(statusLabel("under-construction"), "Under construction");
  assert.equal(statusLabel("planned"), "Planned");
  assert.equal(filterLabel("status", "under-construction"), "Under construction");
  assert.equal(filterLabel("countryCode", "GB", [{ code: "GB", name: "United Kingdom" }]), "United Kingdom");
  assert.equal(filterLabel("countryCode", "ZZ", []), "ZZ");
  assert.equal(filterLabel("operator", "Equinix"), "Equinix");
  assert.equal(filterLabel("city", "Manchester"), "Manchester");
});
