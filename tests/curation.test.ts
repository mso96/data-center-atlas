import test from "node:test";
import assert from "node:assert/strict";
import { openDatabase, migrate, writeRecord } from "../src/data/sqlite/database";
import { SqliteDataCenterRepository } from "../src/data/sqlite/repository";
import { applyCuration } from "../src/data/curation";
import { demoFacilities } from "../src/data/demo/facilities";

const base = { ...demoFacilities[0], isDemo: false, countryCode: "GB", country: "United Kingdom" };
const official = { operator: "Example Operator", city: "Slough", address: "1 Example Road, Slough, SL1 1AA, United Kingdom", latitude: 51.51, longitude: -0.6, sourceUrl: "https://example.com/dc", sources: ["https://example.com/dc"] };
const doc = {
  description: "test", reviewedAt: "2026-12-02", country: "GB", additionSource: "test-official",
  fixes: [{ id: "generic", name: "Example SL1", ...official }],
  additions: [{ sourceId: "new-site", name: "Example SL2", status: "operational", ...official }],
  hidden: [{ id: "bad", reason: "Property firm, not an operator" }],
};

test("curation fixes in place, adds sourced sites and hides bad records without deleting them", async () => {
  const db = openDatabase(":memory:"); migrate(db);
  try {
    writeRecord(db, "fixture", { ...base, id: "generic", sourceId: "generic", name: "Birmingham", operator: "City and Provincial Properties" });
    writeRecord(db, "fixture", { ...base, id: "bad", sourceId: "bad", name: "London" });
    const repository = new SqliteDataCenterRepository(db);
    const badPath = (await repository.getById("bad"))!.detailPath!;
    const path = (await repository.getById("generic"))!.detailPath;
    assert.deepEqual(applyCuration(db, doc), { fixed: 1, added: 1, hidden: 1 });
    assert.deepEqual(applyCuration(db, doc), { fixed: 1, added: 1, hidden: 1 });
    const list = await repository.list({ countryCode: "GB" });
    assert.deepEqual(list.items.map(f => f.name).sort(), ["Example SL1", "Example SL2"]);
    const fixed = await repository.getById("generic");
    assert.equal(fixed?.operator, "Example Operator");
    assert.equal(fixed?.detailPath, path); // shared URLs are kept
    assert.equal(await repository.getById("bad"), null);
    assert.equal(await repository.getByPath(badPath), null);
    assert.ok(!(await repository.getMapFeatures()).features.some(f => f.id === "bad"));
    assert.equal(db.prepare("SELECT count(*) AS n FROM facilities").get()!.n, 3);
    assert.throws(() => applyCuration(db, { ...doc, hidden: [{ id: "generic", reason: "x" }] }), /twice/);
    assert.throws(() => applyCuration(db, { ...doc, hidden: [{ id: "missing", reason: "x" }] }), /Unknown facility/);
    assert.equal((await repository.list()).total, 2); // failed runs roll back
  } finally { db.close(); }
});
