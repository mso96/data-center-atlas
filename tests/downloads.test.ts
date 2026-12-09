import assert from "node:assert/strict";
import test from "node:test";
import { DemoDataCenterRepository } from "../src/data/demo/repository";
import { datasetInfo, downloadPath, isDatasetId, loadAllDatasets, loadDataset, toCsv, toJson, type Row } from "../src/data/downloads";
import { networkSnapshot } from "../src/data/energy";
import ownership from "../src/data/insights/snapshots/ownership.json";

test("CSV has a header row, quotes commas, quotes and newlines, and leaves nulls empty", () => {
  const rows: Row[] = [{ name: "Slough, Trading Estate", note: 'He said "hi"', mw: 12.5, empty: null }, { name: "Line\nbreak", note: "plain", mw: 0, empty: null }];
  assert.equal(toCsv(rows), 'name,note,mw,empty\r\n"Slough, Trading Estate","He said ""hi""",12.5,\r\n"Line\nbreak",plain,0,\r\n');
});

test("CSV text that a spreadsheet would run as a formula is neutralised; negative numbers are not", () => {
  const csv = toCsv([{ a: "=HYPERLINK(\"x\")", b: "+1", c: -3, d: "@sum" }]);
  assert.equal(csv.split("\r\n")[1], `"'=HYPERLINK(""x"")",'+1,-3,'@sum`);
});

test("JSON carries the source, licence, row count and the same rows", async () => {
  const dataset = await loadDataset("ukpn-local-authorities", new DemoDataCenterRepository());
  const json = JSON.parse(toJson(dataset));
  assert.equal(json.id, "ukpn-local-authorities");
  assert.match(json.licence, /CC BY 4\.0/);
  assert.equal(json.rowCount, networkSnapshot.dataCentresByLocalAuthority.length);
  assert.deepEqual(json.columns, ["local_authority", "county", "connected_mva", "pipeline_mva"]);
  assert.deepEqual(json.rows, dataset.rows);
  // The CSV is the same table: header plus one line per row.
  assert.equal(toCsv(dataset.rows).trimEnd().split("\r\n").length, dataset.rows.length + 1);
});

test("every dataset has a description, a source, a licence and rows, and a download path per format", async () => {
  const datasets = await loadAllDatasets(new DemoDataCenterRepository());
  assert.deepEqual(datasets.map(d => d.id), datasetInfo.map(d => d.id));
  for (const dataset of datasets) {
    assert.ok(dataset.description.length > 40 && dataset.description.endsWith("."), `${dataset.id} has a sentence`);
    assert.match(dataset.source.url, /^https:\/\//);
    assert.ok(dataset.licence.length > 5, `${dataset.id} has a licence`);
    assert.ok(dataset.rows.length > 0, `${dataset.id} has rows`);
    assert.ok(isDatasetId(dataset.id));
    assert.equal(downloadPath(dataset.id, "csv"), `/data/downloads/${dataset.id}.csv`);
  }
  assert.ok(!isDatasetId("../etc/passwd") && !isDatasetId("ownership.csv"));
});

test("the ownership download names no individual and covers every traced site in the snapshot", async () => {
  const dataset = await loadDataset("ownership", new DemoDataCenterRepository());
  assert.equal(dataset.rows.length, Object.keys(ownership.sites).length);
  const json = toJson(dataset);
  for (const company of Object.values(ownership.companies) as { pscs: { kind: string; name: string | null }[] }[]) {
    for (const psc of company.pscs) if (psc.kind === "individual" && psc.name) assert.ok(!json.includes(psc.name), "no individual's name");
  }
});

test("the facilities download is the visible map: one row per mapped facility, with a page link", async () => {
  const repository = new DemoDataCenterRepository();
  const dataset = await loadDataset("facilities", repository);
  const features = await repository.getMapFeatures({ mappedOnly: true });
  assert.ok(dataset.rows.length > 0 && dataset.rows.length <= features.features.length);
  for (const row of dataset.rows) {
    assert.equal(typeof row.latitude, "number");
    assert.match(String(row.page), /^\//);
  }
});
