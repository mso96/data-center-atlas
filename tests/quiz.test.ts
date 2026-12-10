import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ownershipJson from "../src/data/insights/snapshots/ownership.json" with { type: "json" };
import bundled from "../src/data/quiz/services.json" with { type: "json" };
import { NO_CONTROLLER, type OwnershipSnapshot } from "../src/domain/ownership";
import {
  NO_UK_SITE, NOT_TRACED, ownershipClass, parseSelection, providerOwnership, quizCategories, quizPath, quizProviders,
  resultSentence, scoreQuiz, selectionQuery, type ProviderOwnership, type QuizData,
} from "../src/domain/quiz";

const data = bundled as unknown as QuizData;
const snapshot = ownershipJson as unknown as OwnershipSnapshot;
const providers = quizProviders(data, snapshot);
const close = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ≠ ${expected}`);

/** A small fixture so the arithmetic is checked independently of the research data. */
const part = (owner: string, country: string, weight = 1) => ({ owner, ownerCountry: country, ownerUrl: null, country, weight });
const prov = (id: string, parts: ProviderOwnership["parts"]): ProviderOwnership => ({ id, name: id.toUpperCase(), sites: [], tracedSites: 1, operatingCompanies: [], parts });
const fixtureProviders: Record<string, ProviderOwnership> = {
  us: prov("us", [part("US Cloud Inc", "United States")]),
  uk: prov("uk", [part("UK Bank plc", "United Kingdom")]),
  none: prov("none", [part(NO_UK_SITE, NO_UK_SITE)]),
};
const link = (provider: string, confidence: "high" | "medium" = "high") => ({ provider, confidence, claim: "", sources: [{ url: "https://example.org", note: "n" }] });
const fixture: QuizData = {
  title: "", retrieved: "2026-12-09", method: [], confidence: { high: "", medium: "" }, providers: {},
  services: [
    { id: "a", name: "A", category: "streaming", confidence: "high", hosting: [link("us")], note: "" },
    { id: "b", name: "B", category: "banking", confidence: "high", hosting: [link("uk"), link("us")], note: "" },
    { id: "d", name: "D", category: "banking", confidence: "medium", hosting: [link("uk", "medium"), link("us", "medium"), link("none", "medium")], note: "" },
    { id: "e", name: "E", category: "social", confidence: "high", hosting: [link("none")], note: "" },
  ],
};

test("the bundled services data is an exact copy of research/services.json", () => {
  const research = JSON.parse(readFileSync(new URL("../research/services.json", import.meta.url), "utf8"));
  assert.deepEqual(bundled, research, "src/data/quiz/services.json has drifted: cp research/services.json src/data/quiz/services.json");
});

test("every service has a known category, known providers and a source with a note on every link", () => {
  const ids = new Set<string>();
  for (const service of data.services) {
    assert.ok(!ids.has(service.id), `duplicate id ${service.id}`);
    ids.add(service.id);
    assert.ok((quizCategories as readonly string[]).includes(service.category), service.id);
    assert.ok(service.hosting.length > 0, service.id);
    for (const hosting of service.hosting) {
      assert.ok(data.providers[hosting.provider], `${service.id} → ${hosting.provider}`);
      assert.ok(hosting.sources.length > 0, `${service.id} → ${hosting.provider} has no source`);
      for (const source of hosting.sources) { assert.match(source.url, /^https:\/\//); assert.ok(source.note.trim(), source.url); }
    }
  }
});

test("foreign vs UK share: each service counts once, split equally across its links", () => {
  const result = scoreQuiz(fixture, fixtureProviders, ["a", "b"]);
  assert.equal(result.counted.length, 2);
  close(result.foreignShare, 0.75); // A all US, B half US
  close(result.ukShare, 0.25);
  assert.deepEqual(result.byOwner.map(o => [o.name, o.country, o.services]), [["US Cloud Inc", "United States", ["A", "B"]], ["UK Bank plc", "United Kingdom", ["B"]]]);
  close(result.classes.reduce((sum, row) => sum + row.share, 0), 1);
});

test("empty selection: no shares, no division by zero", () => {
  for (const ids of [[], ["unknown"]]) {
    const result = scoreQuiz(fixture, fixtureProviders, ids);
    assert.equal(result.selected.length, 0);
    assert.equal(result.foreignShare, 0);
    assert.equal(result.ukShare, 0);
    assert.deepEqual(result.classes, []);
    assert.match(resultSentence(result), /^Pick the online services/);
  }
});

test("medium links count like high ones: a three-provider service splits in thirds", () => {
  const result = scoreQuiz(fixture, fixtureProviders, ["a", "d"]);
  assert.deepEqual(result.counted.map(s => s.id), ["a", "d"]);
  close(result.foreignShare, (1 + 1 / 3) / 2); // A US; D a third US
  close(result.ukShare, 1 / 3 / 2);
  close(result.classes.find(row => row.class === "no-uk-site")!.share, 1 / 3 / 2);
});

test("multi-provider services with real data: Snapchat is half AWS, half Google; Lloyds half its own centre", () => {
  const snap = scoreQuiz(data, providers, ["snapchat"]);
  close(snap.foreignShare, 0.5);
  assert.deepEqual(snap.providers.map(p => p.id).sort(), ["aws", "google"]);
  close(snap.classes.find(row => row.class === "not-traced")!.share, 0.5);
  const lloyds = scoreQuiz(data, providers, ["lloyds"]);
  close(lloyds.ukShare, 0.5);
  assert.equal(lloyds.byOwner.find(o => o.country === "United Kingdom")?.name, "Lloyds Banking Group plc");
});

test("real data: AWS services are US-owned, Santander UK is its own Spanish-owned centre", () => {
  const aws = providers.aws;
  assert.equal(aws.sites.length, aws.tracedSites);
  assert.deepEqual(aws.parts.map(p => p.country), ["United States"]);
  assert.equal(scoreQuiz(data, providers, ["netflix", "monzo", "gov-uk"]).foreignShare, 1);
  const santander = scoreQuiz(data, providers, ["santander"]);
  assert.deepEqual(santander.providers.map(p => p.id), ["santander-dc"]);
  assert.deepEqual(santander.byCountry.map(row => row.country), ["Spain"]);
  assert.equal(providers.meta.parts[0].country, NO_UK_SITE);
  assert.equal(providers.google.parts[0].country, NOT_TRACED);
});

test("real data: no lower-confidence service or link; ITVX, Tesco and X are gone", () => {
  const confidences = new Set<string>(data.services.flatMap(s => [s.confidence, ...s.hosting.map(h => h.confidence)]));
  assert.deepEqual([...confidences].sort(), ["high", "medium"]);
  assert.deepEqual(Object.keys(data.confidence).sort(), ["high", "medium"]);
  assert.equal(data.services.length, 27);
  for (const gone of ["itvx", "tesco", "x"]) assert.ok(!data.services.some(s => s.id === gone), gone);
  assert.ok(!("tesco-private-cloud" in data.providers));
  const used = new Set(data.services.flatMap(s => s.hosting.map(h => h.provider)));
  assert.deepEqual(Object.keys(data.providers).filter(id => !used.has(id)), [], "every provider is linked to a service");
});

test("old links: removed ids (s=itvx, s=x) and the retired low=1 parameter are ignored", () => {
  const params = new URLSearchParams("s=netflix,itvx,tesco,x&low=1");
  const ids = parseSelection(params.get("s"), data.services);
  assert.deepEqual(ids, ["netflix"]);
  assert.equal(quizPath(ids, data.services), "/quiz?s=netflix");
  assert.deepEqual(parseSelection("itvx,x", data.services), []);
  assert.equal(quizPath(["itvx", "tesco", "x"], data.services), "/quiz");
  assert.equal(scoreQuiz(data, providers, ["itvx", "tesco", "x"]).selected.length, 0);
});

test("ownership classes reuse the ownership story's buckets", () => {
  assert.equal(ownershipClass("United Kingdom"), "uk");
  assert.equal(ownershipClass("United States"), "foreign");
  assert.equal(ownershipClass("Spain"), "foreign");
  assert.equal(ownershipClass(NO_CONTROLLER), "no-controller");
  assert.equal(ownershipClass("Shared control"), "shared");
  assert.equal(ownershipClass("Not stated"), "not-stated");
  assert.equal(ownershipClass(NOT_TRACED), "not-traced");
  assert.equal(ownershipClass(NO_UK_SITE), "no-uk-site");
});

test("a provider with a shared-control site splits weight between owners but keeps the Shared control bucket", () => {
  const snap: OwnershipSnapshot = {
    ...snapshot,
    sites: { s1: { companyNumber: "J", basis: "named" } },
    companies: {
      J: {
        name: "JV LTD", url: "", pscUrl: "https://example.org/J", found: true, statements: [], gleif: { lei: null, ultimateParent: null, exception: null },
        pscs: ["United States", "France"].map(country => ({ kind: "corporate" as const, name: `${country} Parent`, active: true, countryRegistered: country, placeRegistered: null, legalAuthority: null, legalForm: null, registrationNumber: null, countryOfResidence: null, natureOfControl: [], ukCompanyNumber: null })),
      },
    },
  };
  const owned = providerOwnership("jv", { name: "JV", kind: "cloud", atlasOperators: [], footprint: [], sites: [{ id: "s1", name: "S1", path: "/x", status: null }], note: "" }, snap);
  assert.deepEqual(owned.parts.map(p => [p.owner, p.country, p.weight]), [["France Parent", "Shared control", 0.5], ["United States Parent", "Shared control", 0.5]]);
});

test("selection URL: encode in data order, decode ignoring unknown ids, duplicates and case", () => {
  assert.deepEqual(parseSelection("monzo,netflix", data.services), ["netflix", "monzo"]);
  assert.deepEqual(parseSelection("netflix, NOPE ,monzo,netflix,,", data.services), ["netflix", "monzo"]);
  assert.deepEqual(parseSelection(["netflix", "gov-uk,unknown"], data.services), ["netflix", "gov-uk"]);
  assert.deepEqual(parseSelection(undefined, data.services), []);
  assert.deepEqual(parseSelection("<script>", data.services), []);
  assert.equal(selectionQuery(["monzo", "netflix", "bogus"], data.services), "s=netflix,monzo");
  assert.equal(selectionQuery([], data.services), "");
  assert.equal(quizPath([], data.services), "/quiz");
  assert.equal(quizPath(["gov-uk"], data.services), "/quiz?s=gov-uk");
  const ids = ["netflix", "monzo", "gov-uk"];
  assert.deepEqual(parseSelection(new URLSearchParams(selectionQuery(ids, data.services)).get("s"), data.services), ids);
});
