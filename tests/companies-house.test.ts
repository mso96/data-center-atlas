import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { researchProfileSchema } from "../src/domain/research/profile";
import { curationSchema } from "../src/data/curation";
import { facilityId } from "../src/import/importer";

const dir = new URL("../research/profiles/", import.meta.url);
const profiles = readdirSync(dir).filter(f => f.endsWith(".json")).map(f => researchProfileSchema.parse(JSON.parse(readFileSync(new URL(f, dir), "utf8"))));
const curation = curationSchema.parse(JSON.parse(readFileSync(new URL("../research/uk-curation.json", import.meta.url), "utf8")));

test("every operating-company fact cites the Companies House record and says how it was matched", () => {
  const withCompany = profiles.filter(p => p.facts.some(f => f.id === "ch-company"));
  assert.ok(withCompany.length >= 180, `expected company facts on most UK sites, got ${withCompany.length}`);
  for (const p of withCompany) {
    const company = p.facts.find(f => f.id === "ch-company")!;
    const source = p.sources.find(s => s.id === "ch-company")!;
    assert.equal(company.category, "Company");
    assert.match(source.url, /^https:\/\/find-and-update\.company-information\.service\.gov\.uk\/company\/(?:[A-Z]{2})?\d{6,8}$/);
    const number = source.url.split("/").at(-1)!;
    assert.ok(company.value.includes(`company number ${number}`), `${p.facilityId}: the fact names the cited company number`);
    const match = p.facts.find(f => f.id === "ch-match");
    assert.ok(match, `${p.facilityId}: the match basis is recorded`);
    assert.ok(match.sourceIds.includes("ch-company"));
    // Parents are recorded only from the PSC register page.
    const parent = p.facts.find(f => f.id === "ch-parent");
    if (parent) assert.match(p.sources.find(s => s.id === "ch-psc")!.url, /\/persons-with-significant-control$/);
  }
});

test("a company that is not active is shown with its register status, not as active", () => {
  const datatech = profiles.find(p => p.sources.some(s => s.url.endsWith("/company/05696509")));
  assert.ok(datatech);
  assert.match(datatech.facts.find(f => f.id === "ch-company")!.value, /in liquidation/);
});

test("PeeringDB and planning additions cite their record and have a profile", () => {
  const byId = new Set(profiles.map(p => p.facilityId));
  const pdb = curation.additions.filter(a => a.sourceId.startsWith("peeringdb-fac-"));
  const planning = curation.additions.filter(a => a.sourceId.startsWith("planit-"));
  assert.ok(pdb.length > 0 && planning.length > 0);
  for (const a of pdb) {
    assert.equal(a.sourceUrl, `https://www.peeringdb.com/fac/${a.sourceId.replace("peeringdb-fac-", "")}`);
    assert.equal(a.status, "operational");
    assert.ok(byId.has(facilityId(curation.additionSource, a.sourceId)), `${a.name} has a profile`);
  }
  for (const a of planning) {
    // A planning record supports planned, or operational only for a retrospective consent.
    assert.ok(a.sources.some(s => s.startsWith("https://www.planit.org.uk/planapplic/")));
    assert.ok(a.status === "planned" || a.name.startsWith("Aston Martin"), `${a.name}: ${a.status}`);
    assert.ok(byId.has(facilityId(curation.additionSource, a.sourceId)), `${a.name} has a profile`);
  }
});
