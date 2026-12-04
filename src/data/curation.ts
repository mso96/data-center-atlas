import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { facilityId } from "../import/importer";
import { dataCenterSchema, normalizeCountry } from "../domain/validation";
import { isPathTaken, writeRecord } from "./sqlite/database";
import { baseFacilityPath } from "../domain/facility-path";
import type { DataCenter } from "../domain/data-center";

/** Old facility URLs and their current routes, served as 301s by next.config.ts.
 * Written by `npm run curate`; commit it with the curation. */
export const redirectsFile = "src/data/facility-redirects.json";

const text = z.string().trim().min(1);
const https = z.url().refine(url => url.startsWith("https://"), "Sources must be HTTPS URLs");
/** Official identity of a facility. Coordinates are the official address's postcode centroid,
 * unless `location` names an official source that places the building or the permitted site. */
const official = z.object({
  name: text, operator: text, city: text, address: text,
  latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180),
  location: z.object({ precision: z.enum(["building", "site"]), source: https }).strict().optional(),
  sourceUrl: https, sources: z.array(https).min(1),
}).strict();
const stage = z.enum(["planned", "under-construction", "operational"]);
export const curationSchema = z.object({
  description: z.string(), reviewedAt: z.iso.date(), country: z.string().regex(/^[A-Z]{2}$/),
  additionSource: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,79}$/),
  // A fix may also set the stage the operator reports (e.g. a building still under construction).
  fixes: z.array(official.extend({ id: text, status: stage.optional() })),
  additions: z.array(official.extend({ sourceId: text, status: stage })),
  hidden: z.array(z.object({ id: text, reason: text }).strict()),
}).strict();
export type Curation = z.infer<typeof curationSchema>;
const identity = ({ name, operator, city, address, latitude, longitude, location, sourceUrl }: z.infer<typeof official>) =>
  ({ name, operator, city, address, latitude, longitude, sourceUrl,
    locationPrecision: location?.precision ?? "postcode" as const, locationSource: location?.source ?? null });

/** Gives a reviewed facility the route of its official name (e.g. /united-kingdom/equinix-ld8).
 * The old path is kept in facility_redirects, so shared links redirect permanently, and it is
 * never given to another facility. Returns true when the route changed. */
function canonicalizeRoute(db: DatabaseSync, record: DataCenter): boolean {
  const current = String(db.prepare("SELECT path FROM facility_routes WHERE facility_id=?").get(record.id)!.path);
  const base = baseFacilityPath(record);
  const ownRedirect = (path: string) => Boolean(db.prepare("SELECT 1 FROM facility_redirects WHERE path=? AND facility_id=?").get(path, record.id));
  let target = base, suffix = 2;
  while (target !== current && isPathTaken(db, target) && !ownRedirect(target)) target = `${base}-${suffix++}`;
  if (target === current) return false;
  db.prepare("DELETE FROM facility_redirects WHERE path=?").run(target); // a facility may reclaim its own old path
  db.prepare("INSERT INTO facility_redirects (path, facility_id) VALUES (?,?)").run(current, record.id);
  db.prepare("UPDATE facility_routes SET path=? WHERE facility_id=?").run(target, record.id);
  return true;
}
/** Old public paths and where they now lead. Hidden facilities are not redirected (they 404). */
export function facilityRedirects(db: DatabaseSync): { from: string; to: string }[] {
  return db.prepare(`SELECT r.path AS old_path, f.path AS new_path FROM facility_redirects r JOIN facility_routes f ON f.facility_id=r.facility_id
    WHERE r.facility_id NOT IN (SELECT facility_id FROM facility_hidden) ORDER BY r.path`).all()
    .map(row => ({ from: String(row.old_path), to: String(row.new_path) }));
}

/** Applies a reviewed country curation in one transaction: corrects records in place (IDs are
 * kept), adds officially sourced facilities, replaces that country's hidden list and moves each
 * reviewed visible facility to the URL of its official name, redirecting the old URL.
 * Rows are never deleted. Reapplying the same file is idempotent. */
export function applyCuration(db: DatabaseSync, input: unknown) {
  const doc = curationSchema.parse(input);
  const country = normalizeCountry(doc.country);
  const ids = [...doc.fixes.map(f => f.id), ...doc.hidden.map(h => h.id)];
  if (new Set(ids).size !== ids.length) throw new Error("A facility is listed twice (fixes and hidden must not overlap)");
  db.exec("BEGIN IMMEDIATE");
  try {
    const stored = (id: string) => {
      const row = db.prepare("SELECT source_key, record FROM facilities WHERE id=? AND is_demo=0").get(id);
      if (!row) throw new Error(`Unknown facility ${id}`);
      const record = dataCenterSchema.parse(JSON.parse(String(row.record)));
      if (record.countryCode !== country.code) throw new Error(`${id} is not in ${country.code}`);
      return { source: String(row.source_key), record };
    };
    for (const fix of doc.fixes) {
      const { source, record } = stored(fix.id);
      writeRecord(db, source, { ...record, ...identity(fix), ...(fix.status ? { status: fix.status } : {}) });
    }
    for (const add of doc.additions) {
      writeRecord(db, doc.additionSource, dataCenterSchema.parse({
        id: facilityId(doc.additionSource, add.sourceId), sourceId: add.sourceId, ...identity(add), status: add.status, countryCode: country.code, country: country.name,
        description: null, imageUrl: null, powerCapacityMw: null, facilityAreaSqM: null, tier: null, pue: null,
        operationalYear: null, sourceUpdatedAt: doc.reviewedAt, importedAt: `${doc.reviewedAt}T00:00:00.000Z`, isDemo: false,
      }));
    }
    for (const { id } of doc.hidden) stored(id);
    db.prepare("DELETE FROM facility_hidden WHERE facility_id IN (SELECT id FROM facilities WHERE country_code=?)").run(country.code.toLowerCase());
    for (const { id, reason } of doc.hidden) db.prepare("INSERT INTO facility_hidden (facility_id, reason) VALUES (?,?)").run(id, reason);
    const hiddenIds = new Set(doc.hidden.map(h => h.id));
    let renamed = 0;
    for (const id of [...doc.fixes.map(f => f.id), ...doc.additions.map(a => facilityId(doc.additionSource, a.sourceId))]) {
      if (!hiddenIds.has(id) && canonicalizeRoute(db, stored(id).record)) renamed++;
    }
    db.exec("COMMIT");
    return { fixed: doc.fixes.length, added: doc.additions.length, hidden: doc.hidden.length, renamed };
  } catch (error) { db.exec("ROLLBACK"); throw error; }
}
