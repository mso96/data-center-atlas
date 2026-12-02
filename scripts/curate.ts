import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { openDatabase, defaultDatabasePath, migrate } from "../src/data/sqlite/database";
import { applyCuration } from "../src/data/curation";
const { values } = parseArgs({ options: { file: { type: "string" }, db: { type: "string" } } });
try {
  if (!values.file) throw new Error("Usage: npm run curate -- --file research/uk-curation.json [--db PATH]");
  const db = openDatabase(values.db ?? defaultDatabasePath());
  try { migrate(db); console.log(JSON.stringify(applyCuration(db, JSON.parse(readFileSync(values.file, "utf8"))))); }
  finally { db.close(); }
} catch (error) { console.error(JSON.stringify({ error: error instanceof Error ? error.message : "Curation failed" })); process.exitCode = 1; }
