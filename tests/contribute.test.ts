import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { addSiteUrl, issueFormUrl, issueForms, reportErrorUrl } from "../src/lib/contribute";

test("issue form URLs point at the repo's new-issue page with the form template", () => {
  assert.equal(addSiteUrl, "https://github.com/mso96/data-center-atlas/issues/new?template=add-data-center.yml");
  assert.equal(issueFormUrl(issueForms.reportError, { site_id: "", site_name: null, notes: undefined }), "https://github.com/mso96/data-center-atlas/issues/new?template=report-data-error.yml");
});

test("report-an-error URL prefills id, name, title and absolute page URL, percent-encoded", () => {
  const url = reportErrorUrl({ id: "uk-123 & co", name: "Demo — Slough Campus #2 / Hall A", detailPath: "/gb/slough-campus-2" }, "https://datacenteratlas.sefaoruc.com");
  const parsed = new URL(url);
  assert.equal(parsed.origin + parsed.pathname, "https://github.com/mso96/data-center-atlas/issues/new");
  assert.equal(parsed.searchParams.get("template"), "report-data-error.yml");
  assert.equal(parsed.searchParams.get("site_id"), "uk-123 & co");
  assert.equal(parsed.searchParams.get("site_name"), "Slough Campus #2 / Hall A");
  assert.equal(parsed.searchParams.get("title"), "[Data error]: Slough Campus #2 / Hall A");
  assert.equal(parsed.searchParams.get("page_url"), "https://datacenteratlas.sefaoruc.com/gb/slough-campus-2");
  // Spaces, ampersands, hashes and slashes are encoded, so nothing leaks into other params or the fragment.
  assert.match(url, /site_id=uk-123%20%26%20co&/);
  assert.match(url, /%23/);
  assert.doesNotMatch(url, /#| /);
});

test("report-an-error URL omits the page URL when there is no detail path", () => {
  const parsed = new URL(reportErrorUrl({ id: "x", name: "Site", detailPath: null }));
  assert.equal(parsed.searchParams.has("page_url"), false);
});

test("prefilled keys match the issue forms' field ids", () => {
  const ids = (file: string) => [...readFileSync(new URL(`../.github/ISSUE_TEMPLATE/${file}`, import.meta.url), "utf8").matchAll(/^\s+id: (\w+)$/gm)].map(m => m[1]);
  const prefilled = [...new URL(reportErrorUrl({ id: "x", name: "Site", detailPath: "/gb/site" })).searchParams.keys()].filter(key => key !== "template" && key !== "title");
  for (const key of prefilled) assert.ok(ids(issueForms.reportError).includes(key), `${key} is not a field id`);
  assert.ok(ids(issueForms.addSite).includes("source_url"));
});
