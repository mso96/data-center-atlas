import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import type { ListedUkCompany } from "../src/domain/listed-uk-companies";
import { resolveOwners, type OwnershipCompany, type OwnershipPsc, type OwnershipSnapshot } from "../src/domain/ownership";
import { buildOwnerTree, intermediateCount, ownerTreeImagePath, ownerTreeSummary, shortControl, siteOwnerTree, topLabel, type OwnerNode } from "../src/domain/owner-tree";

const psc = (extra: Partial<OwnershipPsc>): OwnershipPsc => ({
  kind: "corporate", name: null, active: true, countryRegistered: null, placeRegistered: null, legalAuthority: null, legalForm: null,
  registrationNumber: null, countryOfResidence: null, natureOfControl: [], ukCompanyNumber: null, ...extra,
});
const company = (name: string, pscs: OwnershipPsc[], extra: Partial<OwnershipCompany> = {}): OwnershipCompany => ({
  name, url: `https://find-and-update.company-information.service.gov.uk/company/${name}`, pscUrl: `https://find-and-update.company-information.service.gov.uk/company/${name}/persons-with-significant-control`,
  found: true, pscs, statements: [], gleif: { lei: null, ultimateParent: null, exception: null }, ...extra,
});
const snapshot = (companies: Record<string, OwnershipCompany>, sites: OwnershipSnapshot["sites"] = {}): OwnershipSnapshot => ({
  retrieved: "2026-12-09",
  sources: { companiesHouse: { name: "CH", url: "https://find-and-update.company-information.service.gov.uk", licence: "OGL", attribution: "OGL" }, gleif: { name: "GLEIF", url: "https://search.gleif.org/", api: "https://api.gleif.org/api/v1", licence: "CC0 1.0" } },
  coverage: { visibleSites: 1, sitesWithCompany: Object.keys(sites).length, companies: Object.keys(companies).length },
  sites, companies,
});
const plc: ListedUkCompany = {
  name: "Widely Held PLC", market: "London Stock Exchange, Main Market", ticker: "WHP", isin: "GB0000000001",
  sources: [{ url: "https://example.org/admission", quote: "admitted to the Main Market" }], register: "https://find-and-update.company-information.service.gov.uk/company/00000009",
};
const shares75 = ["Ownership of shares – 75% or more", "Ownership of voting rights - 75% or more", "Right to appoint or remove directors"];
const shares25 = ["Ownership of shares - More than 25% but not more than 50%", "Ownership of voting rights - More than 25% but not more than 50%"];
const names = (nodes: OwnerNode[]) => nodes.map(node => [node.name, node.country, node.kind]);

test("shared control: a joint venture splits into two chains, each followed to its own owner", () => {
  const data = snapshot({
    "00000001": company("DATACO LIMITED", [psc({ name: "Topco Limited", countryRegistered: "England", ukCompanyNumber: "00000002", natureOfControl: shares75 })]),
    "00000002": company("TOPCO LIMITED", [
      psc({ name: "Holding Europe Limited", countryRegistered: "England", ukCompanyNumber: "00000003", natureOfControl: shares25 }),
      psc({ name: "Ubs Group Ag", countryRegistered: "Switzerland", natureOfControl: shares25 }),
    ]),
    "00000003": company("HOLDING EUROPE LIMITED", [psc({ name: "Golden Zuul, Llc", countryRegistered: "United States", legalAuthority: "Delaware", natureOfControl: shares75 })]),
  }, { site: { companyNumber: "00000001", basis: "named" } });
  const tree = siteOwnerTree("site", data)!;
  assert.equal(tree.basis, "named");
  assert.equal(tree.shared, true);
  assert.equal(tree.depth, 4);
  assert.equal(intermediateCount(tree), 2);
  assert.deepEqual([tree.root.name, tree.root.country, tree.root.companyNumber, tree.root.control], ["Dataco Limited", "United Kingdom", "00000001", []]);
  const topco = tree.root.controllers[0];
  assert.deepEqual([topco.name, topco.companyNumber, topco.control], ["Topco Limited", "00000002", ["75% or more of shares", "75% or more of votes", "Appoints directors"]]);
  assert.deepEqual(names(topco.controllers), [["Holding Europe Limited", "United Kingdom", "company"], ["Ubs Group Ag", "Switzerland", "foreign"]]);
  assert.deepEqual(topco.controllers[1].control, ["25–50% of shares", "25–50% of votes"]);
  assert.equal(topco.controllers[1].companyNumber, null, "a foreign company has no UK company number");
  assert.deepEqual(names(tree.tops), [["Golden Zuul, Llc", "United States", "foreign"], ["Ubs Group Ag", "Switzerland", "foreign"]]);
  assert.equal(topLabel(tree.tops[0]), "Registered outside the UK");
  assert.equal(ownerTreeSummary(tree), "Golden Zuul, Llc (United States) and Ubs Group Ag (Switzerland): shared control");
  // The tree's tops are exactly the owners the ownership story counts.
  assert.deepEqual(tree.tops.map(n => n.name), resolveOwners("00000001", data).map(o => o.name));
});

test("a listed UK plc ends the chain and counts as UK-owned", () => {
  const data = snapshot({
    "00000001": company("DATACO LIMITED", [psc({ name: "Widely Held Plc", countryRegistered: "England", ukCompanyNumber: "00000009", natureOfControl: shares75 })]),
    "00000009": company("WIDELY HELD PLC", [], { profile: { status: "active", statusDetail: null, type: "plc", jurisdiction: "england-wales", created: null, ceased: null, previousNames: [] } }),
  });
  const tree = buildOwnerTree("00000001", data, { "00000009": plc });
  assert.equal(tree.shared, false);
  assert.deepEqual(names(tree.tops), [["Widely Held PLC", "United Kingdom", "listed"]]);
  assert.equal(tree.tops[0].companyNumber, "00000009");
  assert.equal(topLabel(tree.tops[0]), "Listed UK plc · counted as UK-owned");
  assert.match(tree.tops[0].notes.join(" "), /London Stock Exchange, Main Market \(WHP\)/);
  assert.equal(tree.tops[0].url, "https://example.org/admission");
  // Without the listing it is just a UK company naming no controller.
  assert.equal(buildOwnerTree("00000001", data, {}).tops[0].kind, "no-controller");
});

test("a missing controller is labelled 'no controller named', with the company's statement", () => {
  const data = snapshot({
    "00000001": company("DATACO LIMITED", [psc({ name: "Midco Limited", countryRegistered: "England", ukCompanyNumber: "00000002", natureOfControl: shares75 })]),
    "00000002": company("MIDCO LIMITED", [psc({ name: "Old Owner Ltd", active: false, countryRegistered: "Jersey" })], {
      statements: [{ text: "The company knows or has reasonable cause to believe that there is no registrable person or registrable relevant legal entity in relation to the company", active: true }],
    }),
  });
  const tree = buildOwnerTree("00000001", data);
  assert.deepEqual(names(tree.tops), [["Midco Limited", "United Kingdom", "no-controller"]]);
  assert.equal(topLabel(tree.tops[0]), "No controller named");
  assert.match(tree.tops[0].notes[0], /^No controller named\. The company's statement: "The company knows/);
  assert.equal(tree.tops[0].controllers.length, 0, "a ceased PSC is not a controller");
  // A GLEIF ultimate parent is shown above it, marked as GLEIF's and not as a register link.
  data.companies["00000002"].gleif.ultimateParent = { lei: "L", name: "PARENT SARL", country: "LU", jurisdiction: "LU", url: "https://search.gleif.org/#/record/L" };
  const withParent = buildOwnerTree("00000001", data);
  assert.deepEqual(names(withParent.tops), [["Parent S.à r.l.", "Luxembourg", "gleif"]]);
  assert.match(withParent.root.controllers[0].notes[0], /^No controller named/);
});

test("protected PSCs, individuals, overseas entities and repeat routes are labelled honestly", () => {
  const data = snapshot({
    OE000001: company("LAND HOLDCO LIMITED", [
      psc({ kind: "other", name: "Protected person with significant control" }),
      psc({ kind: "individual", countryOfResidence: "England", natureOfControl: shares25 }),
      psc({ kind: "individual", countryOfResidence: "England", natureOfControl: ["Has significant influence or control"] }),
    ], { profile: { status: "registered", statusDetail: null, type: "registered-overseas-entity", jurisdiction: "united-kingdom", created: null, ceased: null, previousNames: [] } }),
  });
  const tree = buildOwnerTree("OE000001", data);
  assert.equal(tree.root.country, null, "an overseas entity's own country is not in the snapshot");
  assert.match(tree.root.notes[0], /^Registered overseas entity/);
  assert.deepEqual(names(tree.root.controllers), [["Protected person with significant control", null, "protected"], ["Individuals", "United Kingdom", "individuals"]]);
  assert.equal(topLabel(tree.root.controllers[0]), "Protected PSC · details withheld");
  assert.deepEqual(tree.root.controllers[1].control, ["25–50% of shares", "25–50% of votes", "Significant influence or control"], "two individuals in one country are one node");

  // A → B → D and A → C → D: D's owners are shown once; the second route says so.
  const diamond = snapshot({
    A: company("A LIMITED", [psc({ name: "B", countryRegistered: "England", ukCompanyNumber: "B" }), psc({ name: "C", countryRegistered: "England", ukCompanyNumber: "C" })]),
    B: company("B LIMITED", [psc({ name: "D", countryRegistered: "England", ukCompanyNumber: "D" })]),
    C: company("C LIMITED", [psc({ name: "D", countryRegistered: "England", ukCompanyNumber: "D" })]),
    D: company("D LIMITED", [psc({ name: "Parent Inc", countryRegistered: "United States" })]),
  });
  const once = buildOwnerTree("A", diamond);
  assert.equal(once.shared, false, "two routes to one owner is not shared control");
  assert.deepEqual(names(once.tops), [["Parent Inc", "United States", "foreign"]]);
  assert.equal(once.root.controllers[1].controllers[0].seeAbove, true);
  assert.equal(topLabel(once.root.controllers[1].controllers[0]), "");
  assert.equal(intermediateCount(once), 3);
});

test("control wording is shortened, unknown wording kept", () => {
  assert.equal(shortControl("Ownership of shares – 75% or more"), "75% or more of shares");
  assert.equal(shortControl("Ownership of voting rights - More than 50% but less than 75%"), "50–75% of votes");
  assert.equal(shortControl("Right to appoint or remove directors as a member of a firm"), "Appoints directors (as a firm)");
  assert.equal(shortControl("Something new"), "Something new");
});

test("every traced site's tree matches resolveOwners and has its share card", () => {
  const real = JSON.parse(readFileSync(new URL("../src/data/insights/snapshots/ownership.json", import.meta.url), "utf8")) as OwnershipSnapshot;
  for (const number of new Set(Object.values(real.sites).map(site => site.companyNumber))) {
    const tree = buildOwnerTree(number, real);
    assert.deepEqual(tree.tops.map(n => n.name.toLowerCase()).sort(), resolveOwners(number, real).map(o => o.name.toLowerCase()).sort(), number);
    assert.ok(existsSync(new URL(`../public${ownerTreeImagePath(number)}`, import.meta.url)), `share card for ${number}: run scripts/insights/owner-tree-og-images.mts`);
  }
  const datum = buildOwnerTree("07954217", real);
  assert.equal(datum.shared, true);
  assert.deepEqual(datum.tops.map(n => n.name), ["Golden Zuul, Llc", "Ubs Group Ag"]);
});
