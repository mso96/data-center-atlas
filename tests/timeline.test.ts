import test from "node:test";
import assert from "node:assert/strict";
import type { FacilityMetrics, MapFeature } from "../src/data/repository";
import { buildTimeline, cameraBounds, countsByYear, coverageNote, headline, headlineText, inBounds, isOpenIn, isUpcoming, notOpenToday, openingYear, openToday,
  parseTimelineParams, sitesNewIn, sitesOpenIn, timelineFor, timelineViews, TIMELINE_START, undatedNote } from "../src/domain/timeline";

const opened = (value: string, label = "Opened") => [{ glance: "opened", value, label }];
const metrics = (id: string, glances: FacilityMetrics["glances"]): FacilityMetrics =>
  ({ id, powerCapacityMw: null, glances, operator: null, city: null, address: null, status: null });
const pin = (id: string, lon: number, lat: number): MapFeature => ({ type: "Feature", id, geometry: { type: "Point", coordinates: [lon, lat] },
  properties: { id, name: id, operator: null, status: null, isDemo: false, detailPath: `/united-kingdom/${id}` } });

test("the year comes only from the cited 'opened' fact, as published", () => {
  assert.deepEqual(openingYear(opened("2013"), 2026), { opened: 2013, closed: null, fact: { label: "Opened", value: "2013" } });
  assert.equal(openingYear(opened("Summer 2016"), 2026)?.opened, 2016);
  assert.equal(openingYear(opened("April 2010"), 2026)?.opened, 2010);
  // The first year is the opening year; later years in the same sentence are other events.
  assert.equal(openingYear(opened("1990; primary home of LINX since 1994"), 2026)?.opened, 1990);
  assert.equal(openingYear(opened("2025, following a $1 billion investment announced in 2024"), 2026)?.opened, 2025);
  assert.equal(openingYear(opened("Summer 2024", "First building in service"), 2026)?.fact.label, "First building in service");
});

test("no fact, a plan or a future year gives no year: nothing is guessed", () => {
  assert.equal(openingYear([], 2026), null);
  assert.equal(openingYear([{ glance: "itPower", value: "2013 MW" }], 2026), null);
  assert.equal(openingYear(opened("Planned for Q3 2027; £350 million investment", "Opening"), 2026), null);
  assert.equal(openingYear(opened("Expected 2026"), 2026), null);
  assert.equal(openingYear(opened("2028"), 2026), null);
  assert.equal(openingYear(opened("Recently"), 2026), null);
  // A label of "Opening" alone is not a plan; the value decides.
  assert.equal(openingYear(opened("2019", "Opening"), 2026)?.opened, 2019);
});

test("a stated closure removes the site from that year on", () => {
  const year = openingYear(opened("Opened 2016; permanently closed in 2024", "Status"), 2026)!;
  assert.deepEqual([year.opened, year.closed], [2016, 2024]);
  assert.equal(isOpenIn(year, 2015), false);
  assert.equal(isOpenIn(year, 2016), true);
  assert.equal(isOpenIn(year, 2023), true);
  assert.equal(isOpenIn(year, 2024), false);
});

const timeline = buildTimeline([
  metrics("telehouse-north", opened("1990")), metrics("london-north", opened("2000")), metrics("west", opened("April 2010")),
  metrics("netwise", opened("Opened 2016; permanently closed in 2024", "Status")), metrics("manchester", opened("June 2025")),
  metrics("planned", opened("Planned for Q3 2027", "Opening")), metrics("undated", []),
], [
  pin("telehouse-north", -0.002, 51.512), pin("london-north", -0.101, 51.528), pin("west", -0.002, 51.512), pin("netwise", -0.071, 51.497),
  pin("manchester", -2.259, 53.379), pin("planned", -2.166, 53.452), pin("undated", -3.2, 55.95),
  // A site with reviewed facts but no map pin is not on the map, so it is not counted either.
], 2026);

test("which sites appear by year Y", () => {
  assert.equal(timeline.start, TIMELINE_START);
  assert.equal(timeline.end, 2026);
  assert.equal(timeline.total, 7);
  assert.deepEqual(timeline.sites.map(site => site.id), ["telehouse-north", "london-north", "west", "netwise", "manchester"]);
  assert.equal(timeline.undated.length, 2);
  const ids = (year: number) => sitesOpenIn(timeline.sites, year).map(site => site.id);
  assert.deepEqual(ids(1999), ["telehouse-north"]);
  assert.deepEqual(ids(2000), ["telehouse-north", "london-north"]);
  assert.deepEqual(ids(2009), ["telehouse-north", "london-north"]);
  assert.deepEqual(ids(2010), ["telehouse-north", "london-north", "west"]);
  assert.deepEqual(ids(2016), ["telehouse-north", "london-north", "west", "netwise"]);
  assert.deepEqual(ids(2024), ["telehouse-north", "london-north", "west"]);
  assert.deepEqual(ids(2026), ["telehouse-north", "london-north", "west", "manchester"]);
});

test("new sites: the first year also carries everything opened before it", () => {
  assert.deepEqual(sitesNewIn(timeline.sites, 2000).map(site => site.id), ["telehouse-north", "london-north"]);
  assert.deepEqual(sitesNewIn(timeline.sites, 2001), []);
  assert.deepEqual(sitesNewIn(timeline.sites, 2010).map(site => site.id), ["west"]);
  assert.deepEqual(sitesNewIn(timeline.sites, 2025).map(site => site.id), ["manchester"]);
});

test("counts run from 2000 to the current year and never count a closed site", () => {
  const counts = countsByYear(timeline);
  assert.equal(counts.length, 2026 - 2000 + 1);
  assert.deepEqual(counts[0], { year: 2000, count: 2 });
  assert.deepEqual(counts.find(row => row.year === 2023), { year: 2023, count: 4 });
  assert.deepEqual(counts.find(row => row.year === 2024), { year: 2024, count: 3 });
  assert.deepEqual(counts.at(-1), { year: 2026, count: 4 });
});

test("the London view counts only sites in its area, dated and undated", () => {
  const london = timelineFor(timeline, "london");
  assert.deepEqual(london.sites.map(site => site.id), ["telehouse-north", "london-north", "west", "netwise"]);
  assert.equal(london.undated.length, 0);
  assert.equal(london.total, 4);
  assert.equal(timelineFor(timeline, "uk"), timeline);
  assert.equal(coverageNote(timeline), "5 of 7 sites have a known opening year");
});

test("the camera: the UK shows the country; London fits its dated sites, with a floor and a fallback", () => {
  assert.deepEqual(cameraBounds("uk", timeline.sites), timelineViews.uk.bounds);
  const london = timelineFor(timeline, "london");
  const [west, south, east, north] = cameraBounds("london", london.sites);
  // Every dated London site is inside, and the frame is much tighter than the whole London area.
  for (const site of london.sites) assert.ok(inBounds(site.coordinates, [west, south, east, north]), site.id);
  const area = timelineViews.london.bounds;
  assert.ok(east - west < (area[2] - area[0]) / 3);
  // Sites a street apart still get a readable minimum span.
  assert.ok(east - west >= 0.16 && north - south >= 0.08);
  // Sites outside the area (Manchester) do not pull the London camera; under two sites falls back to the area.
  assert.deepEqual(cameraBounds("london", timeline.sites), [west, south, east, north]);
  assert.deepEqual(cameraBounds("london", london.sites.slice(0, 1)), area);
});

test("URL parameters: autoplay and view, defaulting to the UK with the undated sites shown", () => {
  assert.deepEqual(parseTimelineParams({}), { view: "uk", autoplay: false, year: null, undated: true });
  assert.deepEqual(parseTimelineParams({ autoplay: "1", view: "london" }), { view: "london", autoplay: true, year: null, undated: true });
  assert.deepEqual(parseTimelineParams({ view: "uk" }), { view: "uk", autoplay: false, year: null, undated: true });
  assert.deepEqual(parseTimelineParams({ view: "paris", autoplay: "0", year: "2016" }), { view: "uk", autoplay: false, year: 2016, undated: true });
  assert.deepEqual(parseTimelineParams({ view: ["LONDON", "uk"], year: "abc" }), { view: "london", autoplay: false, year: null, undated: true });
  for (const off of ["0", "false", "OFF"]) assert.equal(parseTimelineParams({ autoplay: "1", undated: off }).undated, false);
  assert.equal(parseTimelineParams({ undated: "1" }).undated, true);
});

// Every site on the map: dated (one closed in 2024), listed with no year, and planned / under construction / closed by status.
const status = (id: string, value: MapFeature["properties"]["status"], lon = -1.5, lat = 52.5): MapFeature => ({ ...pin(id, lon, lat), properties: { ...pin(id, lon, lat).properties, status: value } });
const atlas = buildTimeline(timeline.sites.map(site => metrics(site.id, opened(site.fact.value, site.fact.label))), [
  ...timeline.sites.map(site => pin(site.id, ...site.coordinates)),
  status("listed-a", null), status("listed-b", "operational", -0.1, 51.5), status("planned-pin", "planned"),
  status("building", "under-construction", -0.12, 51.52), status("gone", "closed"),
], 2026);

test("undated sites keep their status, so planned, under-construction and closed ones are not counted as open", () => {
  assert.equal(atlas.total, 10);
  assert.equal(atlas.sites.length, 5);
  assert.deepEqual(atlas.undated.map(site => site.status), [null, "operational", "planned", "under-construction", "closed"]);
  assert.deepEqual(atlas.undated.filter(isUpcoming).length, 2);
  assert.deepEqual(notOpenToday(atlas), { closed: 2, upcoming: 2 });
  // 4 dated sites open in 2026 (the 2024 closure is out) + 2 listed undated sites.
  assert.equal(openToday(atlas), 6);
});

test("the headline: dated sites open that year against the Atlas total, and every open site today", () => {
  const text = (year: number, shown = true) => headlineText(headline(atlas, year, shown));
  assert.equal(text(2000), "2 dated sites open · 10 sites in the Atlas");
  assert.equal(text(2016), "4 dated sites open · 10 sites in the Atlas");
  assert.equal(text(2024), "3 dated sites open · 10 sites in the Atlas");
  assert.equal(text(2025), "4 dated sites open · 10 sites in the Atlas");
  assert.deepEqual(headline(atlas, 2026, true), { count: 6, label: "sites open", detail: "4 with a known opening year" });
  // Without the grey dots, the last year is the dated count too.
  assert.equal(text(2026, false), "4 dated sites open · 10 sites in the Atlas");
  // Singular, and no undated sites: the dated count is all there is.
  const one = buildTimeline([metrics("a", opened("2001"))], [pin("a", 0, 51)], 2026);
  assert.equal(headlineText(headline(one, 2026, true)), "1 dated site open · 1 site in the Atlas");
  // Per view: London has 2 undated sites, one under construction.
  const london = timelineFor(atlas, "london");
  assert.equal(london.total, 6);
  assert.equal(headlineText(headline(london, 2026, true, "london")), "4 sites open · 3 with a known opening year");
  assert.equal(headlineText(headline(london, 2016, true, "london")), "4 dated sites open · 6 Atlas sites in London and around");
});

test("the notes explain the grey dots and the numbers, all computed", () => {
  assert.equal(coverageNote(atlas), "5 of 10 sites have a known opening year");
  assert.equal(undatedNote(atlas), "The grey dots are the 5 sites with no known opening year; they are shown for the whole period. "
    + "2 of them (the rings) are planned or under construction and 2 sites have closed, so 6 are open today.");
  const plain = buildTimeline([metrics("a", opened("2001"))], [pin("a", 0, 51), pin("b", 0, 52)], 2026);
  assert.equal(undatedNote(plain), "The grey dots are the 1 site with no known opening year; they are shown for the whole period.");
  assert.equal(undatedNote(buildTimeline([metrics("a", opened("2001"))], [pin("a", 0, 51)], 2026)), "");
});
