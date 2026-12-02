import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { openDatabase, defaultDatabasePath, migrate } from "../src/data/sqlite/database";
import { applyCuration, facilityRedirects, redirectsFile } from "../src/data/curation";
const { values } = parseArgs({ options: { file: { type: "string" }, db: { type: "string" } } });
try {
  if (!values.file) throw new Error("Usage: npm run curate -- --file research/uk-curation.json [--db PATH]");
  const db = openDatabase(values.db ?? defaultDatabasePath());
  try {
    migrate(db);
    const result = applyCuration(db, JSON.parse(readFileSync(values.file, "utf8")));
    // next.config.ts serves these as permanent (301) redirects.
    const redirects = facilityRedirects(db);
    writeFileSync(redirectsFile, JSON.stringify(redirects, null, 1) + "\n");
    console.log(JSON.stringify({ ...result, redirects: redirects.length, redirectsFile }));
  } finally { db.close(); }
} catch (error) { console.error(JSON.stringify({ error: error instanceof Error ? error.message : "Curation failed" })); process.exitCode = 1; }
