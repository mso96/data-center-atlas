import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { facilityId } from "../import/importer";
import { dataCenterSchema, normalizeCountry } from "../domain/validation";
import { writeRecord } from "./sqlite/database";

const text = z.string().trim().min(1);
const https = z.url().refine(url => url.startsWith("https://"), "Sources must be HTTPS URLs");
/** Official identity of a facility. Coordinates come from geocoding the official address. */
const official = z.object({
  name: text, operator: text, city: text, address: text,
  latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180),
  sourceUrl: https, sources: z.array(https).min(1),
}).strict();
export const curationSchema = z.object({
  description: z.string(), reviewedAt: z.iso.date(), country: z.string().regex(/^[A-Z]{2}$/),
  additionSource: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,79}$/),
  fixes: z.array(official.extend({ id: text })),
  additions: z.array(official.extend({ sourceId: text, status: z.enum(["planned","under-construction","operational"]) })),
  hidden: z.array(z.object({ id: text, reason: text }).strict()),
}).strict();
export type Curation = z.infer<typeof curationSchema>;
const identity = ({ name, operator, city, address, latitude, longitude, sourceUrl }: z.infer<typeof official>) =>
  ({ name, operator, city, address, latitude, longitude, sourceUrl });

/** Applies a reviewed country curation in one transaction: corrects records in place (IDs and
 * shared URLs are kept), adds officially sourced facilities and replaces that country's hidden list.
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
      writeRecord(db, source, { ...record, ...identity(fix) });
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
    db.exec("COMMIT");
    return { fixed: doc.fixes.length, added: doc.additions.length, hidden: doc.hidden.length };
  } catch (error) { db.exec("ROLLBACK"); throw error; }
}
