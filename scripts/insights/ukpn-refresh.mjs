// The parts of the UKPN refresh that decide what changed: comparison, queue history and the pull request summary.
// Used by refresh-ukpn-queue.mjs. Nothing here reads the environment, and the API client is passed in.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { buildDemandProfile, buildNetwork, refreshMappedSites, serialise } from "./ukpn-snapshots.mjs";

export const files = {
  profile: "ukpn-data-centre-demand.json",
  network: "ukpn-network.json",
  siteGrid: "ukpn-site-grid.json",
  history: "ukpn-queue-history.json",
};

const without = (value, ...keys) => Object.fromEntries(Object.entries(value).filter(([key]) => !keys.includes(key)));

/** What counts as UKPN data when deciding whether a file changed. Left out: retrieval dates, dataset titles, links and
 * modified dates, and row order in the queue. Carbon intensity is left out too: it is a rolling 30-day average, so it
 * differs on every run. It is still refreshed whenever something else in ukpn-network.json changes. */
export const comparable = {
  profile: profile => ({ ...without(profile, "source"), licence: profile.source.licence }),
  siteGrid: siteGrid => siteGrid.sites,
  network: network => ({
    ...without(network, "retrieved", "carbonWindow", "licenceAreaCarbon"),
    sources: Object.fromEntries(Object.entries(network.sources).map(([key, source]) => [key, source.licence])),
    gsps: network.gsps.map(gsp => without(gsp, "carbon")),
    queue: network.queue.map(row => [row.status, row.technology, row.mw]).sort((a, b) => JSON.stringify(a) < JSON.stringify(b) ? -1 : 1),
  }),
};

/** The names of the snapshots whose data differs. */
export function changedSnapshots(before, after) {
  return Object.keys(comparable).filter(name => !isDeepStrictEqual(comparable[name](before[name]), comparable[name](after[name])));
}

/** Stops the refresh when a response is empty or a column has gone, so a broken fetch never becomes a pull request. */
export function assertUsable({ profile, network, siteGrid }) {
  const walk = (value, where) => {
    if (value === undefined || Number.isNaN(value)) throw new Error(`UKPN response has no usable value for ${where}; a column may have been renamed`);
    if (value && typeof value === "object") for (const [key, child] of Object.entries(value)) walk(child, `${where}.${key}`);
  };
  walk(profile, "profile"); walk(network, "network"); walk(siteGrid, "siteGrid");
  const primaries = Object.values(siteGrid.sites).flatMap(site => site.primary ?? []);
  const empty = Object.entries({
    "demand profiles": profile.records, "large demand list": network.largeDemandTotals.projects, "LTDS table 6": network.ltds6Totals.length,
    "queue": network.queue.length, "data centres by local authority": network.dataCentresByLocalAuthority.length,
    "grid supply points overview": network.gsps.filter(gsp => gsp.overview).length,
    "GB peak forecast": network.gsps.filter(gsp => typeof gsp.gbPeakForecastMw?.last.mw === "number").length,
    "capacity heatmap": primaries.filter(primary => primary.heatmap).length,
  }).filter(([, count]) => !count).map(([name]) => name);
  if (empty.length) throw new Error(`UKPN returned no rows for: ${empty.join(", ")}`);
  const missing = network.gsps.filter(gsp => gsp.floc === null).map(gsp => gsp.name);
  if (missing.length) throw new Error(`Grid supply points no longer published under these names: ${missing.join(", ")}. Run the full fetch to map sites again`);
}

/** The headline figures kept in the history. */
export function queueMetrics(network) {
  const total = key => Number(network.dataCentresByLocalAuthority.reduce((sum, row) => sum + (row[key] ?? 0), 0).toFixed(3));
  const demand = network.largeDemandTotals.byType.find(row => row.type === "Large Demand");
  return {
    dataCentresPipelineMva: total("pipelineMva"),
    dataCentresOperationalMva: total("operationalMva"),
    largeDemandProjects: demand?.projects ?? 0,
    largeDemandKva: demand?.kva ?? 0,
    generationQueueMw: Object.fromEntries(network.queue.filter(row => row.technology === "UKPN").map(row => [row.status, row.mw]).sort(([a], [b]) => a < b ? -1 : 1)),
  };
}

/** Adds an entry when the headline figures differ from the latest one, and returns the same object when they do not.
 * A second change on the same day replaces that day's entry. */
export function appendHistory(history, network) {
  const metrics = queueMetrics(network);
  const last = history.entries.at(-1);
  if (last && isDeepStrictEqual(without(last, "date", "sourceModified"), metrics)) return history;
  const entry = {
    date: network.retrieved, ...metrics,
    sourceModified: Object.fromEntries(["dataCentresByLocalAuthority", "largeDemand", "queue"].map(key => [key, network.sources[key].modified])),
  };
  return { ...history, entries: [...history.entries.filter(row => row.date !== entry.date), entry] };
}

const format = value => value === null || value === undefined ? "–" : typeof value === "number" ? value.toLocaleString("en-GB", { maximumFractionDigits: 3 }) : String(value).replace(/\|/g, "\\|");
function change(before, after) {
  if (before === after) return "no change";
  if (typeof before !== "number" || typeof after !== "number") return "changed";
  return `${after > before ? "+" : "−"}${format(Math.abs(after - before))}`;
}
const table = (heading, rows) => [`| ${heading} | Old | New | Change |`, "| --- | --- | --- | --- |", ...rows.map(([label, before, after]) => `| ${format(label)} | ${format(before)} | ${format(after)} | ${change(before, after)} |`)].join("\n");

/** The pull request description, in Markdown. */
export function formatSummary({ before, after, changed, unmatched = [] }) {
  const old = queueMetrics(before.network), now = queueMetrics(after.network);
  const parts = [
    `UK Power Networks published new data. Updated: ${changed.map(name => `\`${files[name]}\``).join(", ")}.`,
    table("Headline figure", [
      ["Data centres in the pipeline (MVA)", old.dataCentresPipelineMva, now.dataCentresPipelineMva],
      ["Data centres connected (MVA)", old.dataCentresOperationalMva, now.dataCentresOperationalMva],
      ["Large demand projects", old.largeDemandProjects, now.largeDemandProjects],
      ["Large demand (kVA)", old.largeDemandKva, now.largeDemandKva],
    ]),
  ];

  const statuses = [...new Set([...Object.keys(old.generationQueueMw), ...Object.keys(now.generationQueueMw)])].sort();
  parts.push("### Generation and storage queue (MW)", table("Status", statuses.map(status => [status, old.generationQueueMw[status], now.generationQueueMw[status]])));

  const areas = network => new Map(network.dataCentresByLocalAuthority.map(row => [row.localAuthority, row]));
  const oldAreas = areas(before.network), newAreas = areas(after.network);
  const areaRows = [...new Set([...oldAreas.keys(), ...newAreas.keys()])].sort().flatMap(name => [["pipeline", "pipelineMva"], ["connected", "operationalMva"]]
    .map(([label, key]) => [`${name}, ${label}`, oldAreas.get(name)?.[key] ?? null, newAreas.get(name)?.[key] ?? null])
    .filter(([, a, b]) => a !== b));
  if (areaRows.length) parts.push("### Data centres by local authority (MVA)", table("Area", areaRows));

  const other = [];
  if (changed.includes("network")) {
    const previous = new Map(comparable.network(before.network).gsps.map(gsp => [gsp.name, gsp]));
    const count = comparable.network(after.network).gsps.filter(gsp => !isDeepStrictEqual(gsp, previous.get(gsp.name))).length;
    if (count) other.push(`Grid supply points with new figures: ${count} of ${after.network.gsps.length}.`);
    if (!isDeepStrictEqual(before.network.ltds6Totals, after.network.ltds6Totals)) other.push("LTDS Table 6 application counts changed.");
  }
  if (changed.includes("siteGrid")) {
    const ids = Object.keys(after.siteGrid.sites);
    other.push(`Sites with new primary substation figures: ${ids.filter(id => !isDeepStrictEqual(before.siteGrid.sites[id], after.siteGrid.sites[id])).length} of ${ids.length}.`);
  }
  if (changed.includes("profile")) other.push(`Demand profiles: ${format(before.profile.records)} to ${format(after.profile.records)} half-hours, now up to ${after.profile.period.last}; mean utilisation ${before.profile.meanUtilisation} to ${after.profile.meanUtilisation}.`);
  if (other.length) parts.push("### Other changes", other.map(line => `- ${line}`).join("\n"));

  const sources = ({ network, profile }) => ({ ...network.sources, profile: profile.source });
  const oldSources = sources(before), newSources = sources(after);
  parts.push("### Dataset modified dates", table("Dataset", Object.keys(newSources).map(key => [newSources[key].title, oldSources[key]?.modified, newSources[key].modified])));

  const checks = [];
  if (unmatched.length) checks.push(`No single published row for these primary substations, so their previous load figures were kept: ${unmatched.join(", ")}.`);
  if (before.network.sources.ltds6.modified !== after.network.sources.ltds6.modified) checks.push("LTDS Table 6 has a new modified date. Check the period written in the \"New requests to connect\" card in `src/app/insights/page.tsx`.");
  if (checks.length) parts.push("### Check before merging", checks.map(line => `- ${line}`).join("\n"));
  return `${parts.join("\n\n")}\n`;
}

/** Fetches everything, then writes only the snapshots whose data changed. Nothing is written if any request fails. */
export async function refresh({ client, directory, retrieved }) {
  const read = name => JSON.parse(readFileSync(path.join(directory, files[name]), "utf8"));
  const before = { profile: read("profile"), network: read("network"), siteGrid: read("siteGrid") };
  const history = read("history");
  const { sites, unmatched } = await refreshMappedSites(client, before.siteGrid.sites);
  const after = { profile: await buildDemandProfile(client, retrieved), ...(await buildNetwork(client, sites, retrieved)) };
  assertUsable(after);
  const changed = changedSnapshots(before, after);
  if (changed.length === 0) return { changed, summary: null };
  const updated = changed.includes("network") ? appendHistory(history, after.network) : history;
  const written = { ...before, ...Object.fromEntries(changed.map(name => [name, after[name]])) };
  const summary = formatSummary({ before, after: written, changed, unmatched });
  for (const name of changed) writeFileSync(path.join(directory, files[name]), serialise(after[name]));
  if (updated !== history) writeFileSync(path.join(directory, files.history), serialise(updated));
  return { changed, summary };
}
