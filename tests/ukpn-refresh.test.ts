import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { type TestContext } from "node:test";
import history from "../src/data/insights/snapshots/ukpn-queue-history.json";
import { appendHistory, files, formatSummary, queueMetrics, refresh } from "../scripts/insights/ukpn-refresh.mjs";
import { buildDemandProfile, buildNetwork, createUkpnClient, serialise } from "../scripts/insights/ukpn-snapshots.mjs";
import { fakeUkpnFetch, ukpnRows, type UkpnRows } from "./support/ukpn-api";

const apiKey = "test-key-not-real";
const clientFor = (rows: UkpnRows) => createUkpnClient({ apiKey, fetch: fakeUkpnFetch(rows), sleep: async () => {} });
const mapped = { "dc-1": { gsps: ["CITY ROAD"], licenceArea: "LPN", primary: { name: "CITY RD B 11KV", gsp: "City Road", demandRag: "Green", unutilisedPercent: 55.39 } } };
async function build(rows: UkpnRows, retrieved: string) {
  return { profile: await buildDemandProfile(clientFor(rows), retrieved), ...(await buildNetwork(clientFor(rows), mapped, retrieved)) };
}

/** A temporary snapshot directory holding what the unchanged mock API returns, retrieved on 6 December. */
async function setup(t: TestContext) {
  const directory = mkdtempSync(path.join(tmpdir(), "ukpn-refresh-"));
  t.after(() => rmSync(directory, { recursive: true }));
  const { profile, network, siteGrid } = await build(ukpnRows(), "2026-12-06");
  const contents = { [files.profile]: profile, [files.network]: network, [files.siteGrid]: siteGrid, [files.history]: appendHistory({ entries: [] }, network), "epc-dec-certificates.json": { reviewed: true } };
  for (const [name, value] of Object.entries(contents)) writeFileSync(path.join(directory, name), serialise(value));
  const readAll = () => Object.fromEntries(readdirSync(directory).map(name => [name, readFileSync(path.join(directory, name), "utf8")]));
  const run = (rows: UkpnRows, retrieved = "2026-12-14") => refresh({ client: clientFor(rows), directory, retrieved });
  return { readAll, run };
}
const changedFiles = (before: Record<string, string>, after: Record<string, string>) => Object.keys(after).filter(name => before[name] !== after[name]).sort();

test("refresh writes nothing when only dates, row order and rolling carbon averages differ", async t => {
  const { readAll, run } = await setup(t);
  const before = readAll();
  const rows = ukpnRows();
  rows.modified = "2026-12-13"; rows.carbon = 250; rows.queue.reverse(); rows.areas.reverse();
  assert.deepEqual(await run(rows), { changed: [], summary: null });
  assert.deepEqual(readAll(), before);
});

test("refresh writes a data change once, with history, and leaves other files alone", async t => {
  const { readAll, run } = await setup(t);
  const before = readAll();
  const rows = ukpnRows();
  rows.areas[0].pipeline_data_centre_capacity_mva = 150; rows.carbon = 250;
  const { changed, summary } = await run(rows);
  const after = readAll();
  assert.deepEqual(changed, ["network"]);
  assert.match(summary ?? "", /\| Slough, pipeline \| 100 \| 150 \| \+50 \|/);
  assert.deepEqual(changedFiles(before, after), [files.network, files.history]);
  const network = JSON.parse(after[files.network]);
  assert.equal(network.retrieved, "2026-12-14");
  assert.deepEqual(network.licenceAreaCarbon, { LPN: 250 });
  assert.deepEqual(JSON.parse(after[files.history]).entries.map((row: { date: string; dataCentresPipelineMva: number }) => [row.date, row.dataCentresPipelineMva]), [["2026-12-06", 120.25], ["2026-12-14", 170.25]]);

  assert.deepEqual((await run(rows, "2026-12-21")).changed, []);
  assert.deepEqual(readAll(), after);
});

test("refresh updates primary headroom for mapped sites and keeps old figures when the primary is gone", async t => {
  const { readAll, run } = await setup(t);
  const rows = ukpnRows();
  rows.primaries[0].demand = 40; rows.heatmap[0].demandavailablecapacity = 60;
  assert.deepEqual((await run(rows)).changed, ["siteGrid"]);
  assert.deepEqual(JSON.parse(readAll()[files.siteGrid]).sites["dc-1"], {
    gsps: ["CITY ROAD"], licenceArea: "LPN",
    primary: { name: "CITY RD B 11KV", gsp: "City Road", demandRag: "Green", unutilisedPercent: 40, heatmap: { name: "City Rd B 11kV", demandAvailableMw: 60, demandConstraint: "GREEN" }, newDemandApplications: 9 },
  });

  rows.primaries[0].primary = "RENAMED"; rows.heatmap[0].demandavailablecapacity = 61;
  const { summary } = await run(rows);
  const { primary } = JSON.parse(readAll()[files.siteGrid]).sites["dc-1"];
  assert.deepEqual([primary.unutilisedPercent, primary.heatmap.demandAvailableMw], [40, 61]);
  assert.match(summary ?? "", /previous load figures were kept: CITY RD B 11KV/);
});

test("refresh fails without writing when UKPN data is empty, renamed or no longer matches the site mapping", async t => {
  const { readAll, run } = await setup(t);
  const before = readAll();
  const broken: [(rows: UkpnRows) => void, RegExp][] = [
    [rows => { rows.queue = []; }, /no rows for: queue/],
    [rows => { delete rows.areas[0].pipeline_data_centre_capacity_mva; }, /no usable value for .*pipelineMva/],
    [rows => { rows.gsps[0].grid_supply_point = "RENAMED"; }, /no longer published.*CITY ROAD/],
  ];
  for (const [damage, message] of broken) {
    const rows = ukpnRows();
    damage(rows);
    await assert.rejects(run(rows), message);
  }
  assert.deepEqual(readAll(), before);
});

test("the client retries busy responses and keeps the key out of URLs and errors", async () => {
  const requests: { url: string; headers: Record<string, string> }[] = [];
  const ok = fakeUkpnFetch(ukpnRows(), requests);
  let calls = 0;
  const flaky = createUkpnClient({ apiKey, sleep: async () => {}, fetch: async (...args) => ++calls < 3 ? new Response("busy", { status: calls === 1 ? 429 : 503 }) : ok(...args) });
  assert.equal((await flaky.all("ukpn-overall-queue-insights")).length, 2);
  assert.equal(calls, 3);
  assert.equal(requests[0].headers.Authorization, `Apikey ${apiKey}`);
  assert.ok(!requests[0].url.includes(apiKey));
  const denied = createUkpnClient({ apiKey, fetch: async () => new Response("denied", { status: 403 }) });
  await assert.rejects(denied.meta("ukpn-large-demand-list"), (error: Error) => error.message.includes("HTTP 403") && !error.message.includes(apiKey));
  assert.throws(() => createUkpnClient({ apiKey: undefined }), /UKPN_API_KEY/);
});

const resetError = () => Object.assign(new TypeError("fetch failed"), { cause: Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" }) });

test("the client retries a dropped connection and then succeeds", async () => {
  const ok = fakeUkpnFetch(ukpnRows());
  let calls = 0;
  const client = createUkpnClient({ apiKey, sleep: async () => {}, fetch: async (...args) => { if (++calls === 1) throw resetError(); return ok(...args); } });
  assert.equal((await client.all("ukpn-overall-queue-insights")).length, 2);
  assert.equal(calls, 2);
});

test("the client names the dataset when network retries run out", async () => {
  let calls = 0;
  const client = createUkpnClient({ apiKey, sleep: async () => {}, fetch: async () => { calls++; throw resetError(); } });
  await assert.rejects(client.meta("ukpn-large-demand-list"), (error: Error) =>
    error.message.includes("ukpn-large-demand-list") && error.message.includes("ECONNRESET") && error.message.includes("/") && !error.message.includes(apiKey));
  assert.equal(calls, 6);
});

test("the client retries a timed-out request", async () => {
  const ok = fakeUkpnFetch(ukpnRows());
  let calls = 0;
  const client = createUkpnClient({
    apiKey, sleep: async () => {},
    fetch: async (...args) => {
      if (++calls === 1) throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
      return ok(...args);
    },
  });
  assert.equal((await client.meta("ukpn-large-demand-list")).dataset, "ukpn-large-demand-list");
  assert.equal(calls, 2);
});

test("the client never runs more than three requests at once", async () => {
  const ok = fakeUkpnFetch(ukpnRows());
  let inFlight = 0, peak = 0;
  const client = createUkpnClient({
    apiKey, sleep: async () => {},
    fetch: async (...args) => {
      inFlight++; peak = Math.max(peak, inFlight);
      await new Promise(resolve => setTimeout(resolve, 20));
      try { return await ok(...args); }
      finally { inFlight--; }
    },
  });
  const ids = ["ukpn-grid-supply-points", "ukpn_primary_postcode_area", "ukpn-grid-supply-points-overview", "ukpn-gsp-insights", "ukpn-large-demand-list", "ukpn-ltds-table-6-interest-connections", "ukpn-capacity-heatmap", "ukpn-carbon-intensity", "ukpn-overall-queue-insights", "ukpn-data-centres-by-local-authority"];
  await Promise.all(ids.map(id => client.meta(id)));
  assert.equal(peak, 3);
});

test("history adds an entry only for new figures, one per day", async () => {
  const { network } = await build(ukpnRows(), "2026-12-06");
  const first = appendHistory({ entries: [] }, network);
  assert.equal(appendHistory(first, { ...network, retrieved: "2026-12-14" }), first);

  const withQueue = (mw: number, retrieved: string) => ({ ...network, retrieved, queue: network.queue.map((row: { technology: string }) => row.technology === "UKPN" ? { ...row, mw } : row) });
  const second = appendHistory(first, withQueue(45, "2026-12-14"));
  const third = appendHistory(second, withQueue(46, "2026-12-14"));
  assert.equal(second.entries.length, 2);
  assert.deepEqual(third.entries.map((row: { date: string; generationQueueMw: object }) => [row.date, row.generationQueueMw]), [["2026-12-06", { "Gate 2 Phase 1": 40 }], ["2026-12-14", { "Gate 2 Phase 1": 46 }]]);
  assert.equal(first.entries.length, 1);
});

test("the pull request summary shows old and new figures and what to check", async () => {
  const before = await build(ukpnRows(), "2026-12-06");
  const rows = ukpnRows();
  rows.areas[0].operational_data_centre_capacity_mva = 9.5;
  rows.largeDemand.push({ grid_supply_point: "OTHER", licence_area: "EPN", demand_technology_type: "Large Demand", required_import_capacity_kva: 5000 });
  rows.modified = "2026-12-13";
  const summary = formatSummary({ before, after: await build(rows, "2026-12-14"), changed: ["network"] });
  for (const line of [
    "Updated: `ukpn-network.json`.",
    "| Data centres in the pipeline (MVA) | 120.25 | 120.25 | no change |",
    "| Data centres connected (MVA) | 10.5 | 9.5 | −1 |",
    "| Large demand projects | 1 | 2 | +1 |",
    "| Large demand (kVA) | 6,000 | 11,000 | +5,000 |",
    "| ukpn-large-demand-list | 2026-12-01 | 2026-12-13 | changed |",
    "LTDS Table 6 has a new modified date.",
  ]) assert.ok(summary.includes(line), `${line}\n---\n${summary}`);
});

test("the committed history has one dated entry per change, in order", () => {
  const dates = history.entries.map(entry => entry.date);
  assert.deepEqual(dates, [...new Set(dates)].sort());
  for (const entry of history.entries) assert.deepEqual(Object.keys(entry), ["date", ...Object.keys(queueMetrics({ dataCentresByLocalAuthority: [], largeDemandTotals: { byType: [] }, queue: [] })), "sourceModified"]);
});
