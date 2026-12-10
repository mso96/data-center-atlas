import assert from "node:assert/strict";
import test from "node:test";
import desnz from "../src/data/insights/snapshots/desnz-gb-electricity.json";
import neso from "../src/data/insights/snapshots/neso-data-centre-demand.json";
import { networkSnapshot } from "../src/data/energy";
import { formatCell, isNumeric, type GridColumn } from "../src/components/insights/grid-types";
import {
  areaTableRows, desnzAreaTableRows, desnzYearTableRows, ltdsTableRows, nesoTableRows, operatorPowerTableRows, ownerTableRows,
  ownershipHref, ownershipTableRows, powerQueueTableRows, queueTableRows, tableColumns,
} from "../src/components/insights/insight-tables";
import { buildAtlasInsights, type InsightSite } from "../src/domain/insights";
import { desnzAreaRows, desnzYearRows, nesoDemandRows } from "../src/domain/official-figures";
import { localAuthorityTotals, ltdsRows, queueRows } from "../src/domain/energy";
import type { OwnershipSiteRow, OwnershipSummary } from "../src/domain/ownership";

const ownershipSite = (name: string, owner: string, country: string, path: string | null = `/gb/${name.toLowerCase()}`): OwnershipSiteRow =>
  ({ id: name, name, path, operatingCompany: `${name} Ltd`, owner, country, mw: null });

/** The summary's owner list as buildOwnership makes it: each owner company once, individuals excluded. */
function buildOwnershipSummaryOwners(sites: readonly OwnershipSiteRow[]): OwnershipSummary["owners"] {
  const counts = new Map<string, number>();
  for (const site of sites) for (const owner of site.owner.split(" · ")) if (owner !== "Individuals") counts.set(owner, (counts.get(owner) ?? 0) + 1);
  return [...counts].map(([name, sites]) => ({ name, country: "X", sites, source: "psc-foreign" as const, url: "https://example.org" }));
}

test("every column of every table reads a field its rows carry", () => {
  const rows: Record<keyof typeof tableColumns, Record<string, unknown>[]> = {
    homes: [{ rank: 1, name: "A", path: "/a", operator: "O", homes: 10, homesPrefix: "", mw: 1, basis: "IT power", published: "1 MW" }],
    ownership: ownershipTableRows([ownershipSite("A", "Owner", "United States")], []),
    owners: ownerTableRows([{ name: "Owner", country: "United States", sites: 2, source: "psc-foreign", url: "https://example.org" }]),
    areas: areaTableRows(networkSnapshot),
    operatorPower: operatorPowerTableRows([{ operator: "O", sites: 2, powerSites: 1, mw: 4 }]),
    queue: queueTableRows(networkSnapshot.queue),
    ltds: ltdsTableRows(networkSnapshot.ltds6Totals),
    desnzYears: desnzYearTableRows(desnz.greatBritain),
    desnzAreas: desnzAreaTableRows(desnz.areas2024),
    neso: nesoTableRows(neso.demand),
    powerQueue: powerQueueTableRows([{ label: "X", value: 1, share: 1, valueLabel: "1 MVA" }]),
  };
  for (const [table, columns] of Object.entries(tableColumns) as [keyof typeof tableColumns, GridColumn[]][]) {
    assert.ok(rows[table].length > 0, `${table} has rows`);
    for (const column of columns) {
      assert.ok(column.field in rows[table][0], `${table}.${column.field}`);
      if (column.linkField) assert.ok(column.linkField in rows[table][0], `${table} link ${column.linkField}`);
      if (isNumeric(column)) for (const row of rows[table]) assert.ok(row[column.field] === null || typeof row[column.field] === "number", `${table}.${column.field} is numeric so it sorts and number-filters`);
    }
    assert.equal(new Set(columns.map(column => column.field)).size, columns.length, `${table} fields are unique`);
  }
});

test("ownership rows link to the site page's #ownership section and count each owner's sites", () => {
  assert.equal(ownershipHref("/gb/slough-1"), "/gb/slough-1#ownership");
  assert.equal(ownershipHref(null), null);
  const sites = [
    ownershipSite("A", "Big Co", "United States"),
    ownershipSite("B", "Big Co", "United States"),
    ownershipSite("C", "Big Co · Small Co", "Shared control"),
    ownershipSite("D", "Small Co", "United Kingdom", null),
    ownershipSite("E", "Individuals", "United Kingdom"),
  ];
  const summary = buildOwnershipSummaryOwners(sites);
  const rows = ownershipTableRows(sites, summary);
  assert.deepEqual(rows.map(row => row.path), ["/gb/a#ownership", "/gb/b#ownership", "/gb/c#ownership", null, "/gb/e#ownership"]);
  // Big Co: A, B and C; Small Co: C and D. A shared site shows its larger owner. Individuals are not an owner company.
  assert.deepEqual(rows.map(row => row.ownerSites), [3, 3, 3, 2, null]);
  // Owner and country stay the filterable text the chart's bar filter matches on.
  assert.deepEqual(rows.map(row => [row.owner, row.country]).slice(0, 4), [["Big Co", "United States"], ["Big Co", "United States"], ["Big Co · Small Co", "Shared control"], ["Small Co", "United Kingdom"]]);
  const link = tableColumns.ownership.find(column => column.field === "name");
  assert.equal(link?.linkField, "path");
});

test("the insights tables carry the same figures as their charts", () => {
  // Generation queue: the UKPN column is the chart's bars, row for row.
  const queue = queueTableRows(networkSnapshot.queue);
  const bars = queueRows(networkSnapshot);
  assert.equal(queue.length, bars.length);
  for (const bar of bars) assert.equal(queue.find(row => row.status === bar.label)?.total, bar.value);
  assert.ok(queue.every(row => typeof row.solar === "number" || row.solar === null));
  // LTDS applications.
  assert.deepEqual(ltdsTableRows(networkSnapshot.ltds6Totals).map(row => [row.status, row.applications]), ltdsRows(networkSnapshot).map(row => [row.label, row.value]));
  // Council areas add up to the published totals.
  const areas = areaTableRows(networkSnapshot), totals = localAuthorityTotals(networkSnapshot);
  assert.equal(areas.length, totals.areas);
  assert.ok(Math.abs(areas.reduce((sum, row) => sum + (Number(row.pipeline) || 0), 0) - totals.pipelineMva) < 1e-9);
  // Official figures format exactly as the chart labels and notes.
  const years = desnzYearTableRows(desnz.greatBritain), yearBars = desnzYearRows(desnz.greatBritain);
  years.forEach((row, index) => {
    assert.equal(`${formatCell(row.twh, "decimal2")} TWh`, yearBars[index].valueLabel);
    assert.equal(formatCell(row.gridShare, "percent1"), yearBars[index].note);
  });
  const areaBars = desnzAreaRows(desnz.areas2024);
  desnzAreaTableRows(desnz.areas2024).forEach((row, index) => assert.equal(`${formatCell(row.twh, "decimal2")} TWh`, areaBars[index].valueLabel));
  const nesoBars = nesoDemandRows(neso.demand);
  nesoTableRows(neso.demand).forEach((row, index) => assert.equal(`${formatCell(row.twh, "decimal2")} TWh`, nesoBars[index].valueLabel));
});

test("IT power by operator lists every operator with a figure, matching the top bars", () => {
  const site = (operator: string, glances: InsightSite["glances"], mw: number | null = null): InsightSite =>
    ({ operator, city: "London", address: "London, E1 6AN", status: "operational", powerCapacityMw: mw, glances });
  const insights = buildAtlasInsights([
    ...Array.from({ length: 10 }, (_, index) => site(`Op ${index}`, [{ glance: "itPower", value: `${index + 1} MW` }])),
    site("Op 0", []), site("Silent", []), site("Big", [{ glance: "itPower", value: "150.4 MW" }]),
  ]);
  const rows = operatorPowerTableRows(insights.powerByOperator);
  assert.equal(rows.length, 11); // folded into eight bars plus "All other operators" in the chart
  assert.ok(!rows.some(row => row.operator === "Silent"));
  assert.deepEqual(rows[0], { operator: "Big", mw: 150.4, powerSites: 1, sites: 1 });
  assert.deepEqual(rows.find(row => row.operator === "Op 0"), { operator: "Op 0", mw: 1, powerSites: 1, sites: 2 });
  for (const bar of insights.power.filter(row => !row.label.startsWith("All other"))) {
    const row = rows.find(entry => entry.operator === bar.label);
    assert.equal(`${formatCell(row?.mw ?? null, "megawatts")} MW`, bar.valueLabel);
  }
});

test("power-queue table keeps each row's unit and the new formats render like the charts", () => {
  assert.deepEqual(powerQueueTableRows([
    { label: "Pipeline", value: 1234.3, share: 1, valueLabel: "1,234 MVA", note: "accepted" },
    { label: "Hinkley Point C", value: 3200, share: 1, valueLabel: "3,200 MW" },
    { label: "Atlas", value: 62.5, share: 1, valueLabel: "62.5 MW" },
  ]), [
    { label: "Pipeline", value: 1234, unit: "MVA", note: "accepted" },
    { label: "Hinkley Point C", value: 3200, unit: "MW", note: null },
    { label: "Atlas", value: 62.5, unit: "MW", note: null },
  ]);
  assert.equal(formatCell(150.4, "megawatts"), "150");
  assert.equal(formatCell(4.25, "megawatts"), "4.3");
  assert.equal(formatCell(4, "megawatts"), "4");
  assert.equal(formatCell(0.012286, "percent1"), "1.2%");
  assert.equal(formatCell(3.1589, "decimal2"), "3.16");
  assert.equal(formatCell(null, "decimal2"), "–");
});
