// Refreshes only the UK Power Networks snapshots in src/data/insights/snapshots/. Needs UKPN_API_KEY and nothing else:
// no SQLite database and no EPC key. Files are left alone when the UKPN data has not changed.
//
//   node --env-file=<file with UKPN_API_KEY> scripts/insights/refresh-ukpn-queue.mjs [--summary <file.md>]
//
// Sites keep the grid supply points and primary substation already in ukpn-site-grid.json. Sites added to the atlas
// since then get an entry when fetch-energy-snapshots.mjs next runs.
import { appendFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { files, refresh } from "./ukpn-refresh.mjs";
import { createUkpnClient } from "./ukpn-snapshots.mjs";

const { values } = parseArgs({ options: { summary: { type: "string" } } });
const { changed, summary } = await refresh({
  client: createUkpnClient({ apiKey: process.env.UKPN_API_KEY }),
  directory: path.resolve(import.meta.dirname, "../../src/data/insights/snapshots"),
  retrieved: new Date().toISOString().slice(0, 10),
});
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `changed=${changed.length > 0}\n`);
if (summary === null) {
  console.log("No changes in the UKPN data. No files written.");
} else {
  if (values.summary) writeFileSync(values.summary, summary);
  console.log(`Updated ${changed.map(name => files[name]).join(", ")}\n\n${summary}`);
}
