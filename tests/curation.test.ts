import test from "node:test";
import assert from "node:assert/strict";
import { openDatabase, migrate, writeRecord } from "../src/data/sqlite/database";
import { SqliteDataCenterRepository } from "../src/data/sqlite/repository";
import { applyCuration, facilityRedirects } from "../src/data/curation";
import { demoFacilities } from "../src/data/demo/facilities";
import { locationNote } from "../src/domain/data-center";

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
    const oldPath = (await repository.getById("generic"))!.detailPath;
    assert.equal(oldPath, "/united-kingdom/birmingham");
    assert.deepEqual(applyCuration(db, doc), { fixed: 1, added: 1, hidden: 1, renamed: 1 });
    assert.deepEqual(applyCuration(db, doc), { fixed: 1, added: 1, hidden: 1, renamed: 0 });
    const list = await repository.list({ countryCode: "GB" });
    assert.deepEqual(list.items.map(f => f.name).sort(), ["Example SL1", "Example SL2"]);
    const fixed = await repository.getById("generic");
    assert.equal(fixed?.operator, "Example Operator");
    // The official name becomes the URL; the shared old URL redirects to it.
    assert.equal(fixed?.detailPath, "/united-kingdom/example-sl1");
    assert.equal((await repository.getByPath("/united-kingdom/example-sl1"))?.id, "generic");
    assert.deepEqual(facilityRedirects(db), [{ from: "/united-kingdom/birmingham", to: "/united-kingdom/example-sl1" }]);
    // A retired URL is never given to another facility.
    writeRecord(db, "fixture", { ...base, id: "later", sourceId: "later", name: "Birmingham" });
    assert.equal((await repository.getById("later"))?.detailPath, "/united-kingdom/birmingham-2");
    assert.equal(await repository.getById("bad"), null);
    assert.equal(await repository.getByPath(badPath), null);
    assert.ok(!(await repository.getMapFeatures()).features.some(f => f.id === "bad"));
    assert.equal(db.prepare("SELECT count(*) AS n FROM facilities").get()!.n, 4);
    assert.throws(() => applyCuration(db, { ...doc, hidden: [{ id: "generic", reason: "x" }] }), /twice/);
    assert.throws(() => applyCuration(db, { ...doc, hidden: [{ id: "missing", reason: "x" }] }), /Unknown facility/);
    assert.equal((await repository.list()).total, 3); // failed runs roll back
  } finally { db.close(); }
});

test("a reviewed pin records how precise it is: postcode by default, or the official building or site point", async () => {
  const db = openDatabase(":memory:"); migrate(db);
  try {
    writeRecord(db, "fixture", { ...base, id: "campus", sourceId: "campus", name: "Slough" });
    writeRecord(db, "fixture", { ...base, id: "plain", sourceId: "plain", name: "Slough" });
    const permit = "https://environment.data.gov.uk/public-register/industrial-installations/registration/EPR-AB1234CD";
    applyCuration(db, { ...doc, hidden: [], fixes: [
      { id: "campus", name: "Example SL5", ...official, latitude: 51.5206, longitude: -0.6216, location: { precision: "site", source: permit } },
      { id: "plain", name: "Example SL6", ...official },
    ], additions: [{ sourceId: "mapped", name: "Example SL7", status: "operational", ...official, location: { precision: "building", source: "https://example.com/map" } }] });
    const repository = new SqliteDataCenterRepository(db);
    const campus = (await repository.getById("campus"))!;
    assert.deepEqual([campus.latitude, campus.longitude, campus.locationPrecision, campus.locationSource], [51.5206, -0.6216, "site", permit]);
    assert.match(locationNote(campus)!, /site location recorded in the Environment Agency permit/);
    const plain = (await repository.getById("plain"))!;
    assert.deepEqual([plain.locationPrecision, plain.locationSource], ["postcode", null]);
    assert.match(locationNote(plain)!, /postcode of the address/);
    const added = (await repository.list({ search: "Example SL7" })).items[0];
    assert.equal(added.locationPrecision, "building");
    assert.equal(locationNote(added), "The pin marks the building itself, placed from example.com.");
    // Unreviewed imported coordinates make no precision claim.
    assert.equal(locationNote({ locationPrecision: undefined, locationSource: undefined }), null);
    assert.throws(() => applyCuration(db, { ...doc, fixes: [{ id: "plain", name: "X", ...official, location: { precision: "postcode", source: permit } }] }));
  } finally { db.close(); }
});

test("a fix can set the stage the operator reports, and a fix without one keeps the stored stage", async () => {
  const db = openDatabase(":memory:"); migrate(db);
  try {
    writeRecord(db, "fixture", { ...base, id: "building", sourceId: "building", name: "Slough", status: null });
    writeRecord(db, "fixture", { ...base, id: "live", sourceId: "live", name: "Slough", status: "operational" });
    applyCuration(db, { ...doc, additions: [], hidden: [], fixes: [
      { id: "building", name: "Example SL3", ...official, status: "under-construction" },
      { id: "live", name: "Example SL4", ...official },
    ] });
    const repository = new SqliteDataCenterRepository(db);
    assert.equal((await repository.getById("building"))?.status, "under-construction");
    assert.equal((await repository.getById("live"))?.status, "operational");
    assert.throws(() => applyCuration(db, { ...doc, fixes: [{ id: "live", name: "Example SL4", ...official, status: "closed" }] }));
  } finally { db.close(); }
});
