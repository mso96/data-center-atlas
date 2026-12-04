import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { curationSchema } from "../src/data/curation";
import { baseFacilityPath } from "../src/domain/facility-path";

const doc = curationSchema.parse(JSON.parse(readFileSync(new URL("../research/uk-curation.json", import.meta.url), "utf8")));
const postcode = /\b[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}\b/;

test("every reviewed UK site has a clean, unique URL and a postcode address", () => {
  const entries = [...doc.fixes, ...doc.additions];
  const paths = entries.map(e => baseFacilityPath({ id: "", name: e.name, country: "United Kingdom", countryCode: "GB" }));
  assert.equal(new Set(paths).size, paths.length, "two reviewed sites would share a URL");
  for (const path of paths) assert.match(path, /^\/united-kingdom\/[a-z0-9]+(-[a-z0-9]+)*$/);
  assert.equal(new Set(doc.additions.map(a => a.sourceId)).size, doc.additions.length);
  for (const e of entries) {
    assert.match(e.address, postcode, `${e.name} has no postcode-level address`);
    assert.ok(e.sources.includes(e.sourceUrl), `${e.name}: sourceUrl must be one of its sources`);
  }
});

test("sites added from government registers cite the register and carry the stage the record supports", () => {
  const byId = new Map(doc.additions.map(a => [a.sourceId, a]));
  const register = /^https:\/\/(environment\.data\.gov\.uk\/public-register\/|webservices\.sepa\.org\.uk\/)/;
  // New Environment Agency permits for data centres not yet operating (pre-operational
  // conditions, or planning only just granted or still pending) are shown as planned.
  for (const id of ["aws-didcot-north", "aws-didcot-purchas-road", "aws-linmere-island", "aws-hemel-maylands-avenue", "aws-hayes-silverdale-road"]) {
    const site = byId.get(id);
    assert.ok(site, `missing ${id}`);
    assert.equal(site.status, "planned");
    assert.match(site.sourceUrl, register);
    assert.equal(site.location?.precision, "site");
    assert.ok(site.sources.includes(site.location!.source), `${id}: the permit that places the pin is cited`);
  }
  // Permits and SEPA authorisations naming an existing enterprise data centre.
  for (const id of ["virgin-media-langley", "kyndryl-north-harbour", "lloyds-peterborough-p4", "natwest-melville-gate", "natwest-macmerry"]) {
    const site = byId.get(id);
    assert.ok(site, `missing ${id}`);
    assert.equal(site.status, "operational");
    assert.match(site.sourceUrl, register);
  }
  // The three Didcot permits are separate sites, not one pin.
  const didcot = ["aws-didcot-north", "aws-didcot-purchas-road"].map(id => byId.get(id)!);
  const existing = doc.fixes.find(f => f.name === "AWS Didcot")!;
  for (const site of didcot) assert.notDeepEqual([site.latitude, site.longitude], [existing.latitude, existing.longitude]);
  assert.notDeepEqual([didcot[0].latitude, didcot[0].longitude], [didcot[1].latitude, didcot[1].longitude]);
});

test("operating data centres confirmed by an operator page and a register both cite the register", () => {
  const byId = new Map(doc.additions.map(a => [a.sourceId, a]));
  const register = /^https:\/\/(environment\.data\.gov\.uk\/public-register\/|webservices\.sepa\.org\.uk\/)/;
  const cases: [string, RegExp, string][] = [
    ["capitaland-croydon", /^https:\/\/www\.capitaland\.com\//, "CR0 4TD"],
    ["atlasedge-leeds", /^https:\/\/atlasedge\.com\//, "LS12 6DS"],
    ["datavita-dv2-glasgow", /^https:\/\/www\.datavita\.co\.uk\//, "G2 7EL"],
  ];
  for (const [id, operatorPage, postcode] of cases) {
    const site = byId.get(id);
    assert.ok(site, `missing ${id}`);
    assert.equal(site.status, "operational");
    assert.match(site.sourceUrl, operatorPage, `${id}: the operator's own page is the main source`);
    assert.ok(site.sources.some(s => register.test(s)), `${id}: the register record is cited`);
    assert.ok(site.address.includes(postcode));
    // An EA permit site point may place the pin; otherwise it is the postcode centroid.
    if (site.location) assert.ok(site.sources.includes(site.location.source) && register.test(site.location.source));
  }
});
