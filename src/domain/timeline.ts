import type { FacilityMetrics, MapFeature } from "../data/repository";

/** The first year the timeline shows. Sites that opened earlier are already on the map in this year. */
export const TIMELINE_START = 2000;

export type TimelineView = "uk" | "london";
/** [west, south, east, north] in degrees. */
export type Bounds = [number, number, number, number];
export const timelineViews: Record<TimelineView, { label: string; area: string; bounds: Bounds; fit: "area" | "sites" }> = {
  // Great Britain and Northern Ireland, without Shetland, so the mainland fills a phone screen.
  // The camera shows the whole country: its outline is the picture.
  uk: { label: "UK", area: "the UK", bounds: [-8.3, 49.9, 1.9, 58.8], fit: "area" },
  // Greater London and the cluster just outside it (Slough, Hayes, Farnborough, Waltham Cross, Romford).
  // The bounds decide which sites count as London; the camera fits the dated sites inside them.
  london: { label: "London", area: "London and around", bounds: [-0.82, 51.24, 0.3, 51.74], fit: "sites" },
};

/** Smallest span the camera shows around the sites, in degrees: two sites a street apart stay in context. */
const MIN_SPAN: [number, number] = [0.16, 0.08];
/** Room around the outermost sites, as a share of their span, so edge dots and their rings are not cut off. */
const MARGIN = 0.03;

/** What the camera shows for a view during the whole timeline (it does not move from year to year).
 * "area" views show their bounds; "sites" views fit every dated site in the view, so the dots fill the
 * frame instead of the empty countryside around them. Too few sites fall back to the view's bounds. */
export function cameraBounds(view: TimelineView, sites: readonly Pick<TimelineSite, "coordinates">[]): Bounds {
  const { bounds, fit } = timelineViews[view];
  const inside = sites.filter(site => inBounds(site.coordinates, bounds));
  if (fit === "area" || inside.length < 2) return bounds;
  const lons = inside.map(site => site.coordinates[0]);
  const lats = inside.map(site => site.coordinates[1]);
  const box: Bounds = [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
  const grow = (low: number, high: number, min: number): [number, number] => {
    const span = Math.max(high - low, min) * (1 + 2 * MARGIN);
    const middle = (low + high) / 2;
    return [middle - span / 2, middle + span / 2];
  };
  const [west, east] = grow(box[0], box[2], MIN_SPAN[0]);
  const [south, north] = grow(box[1], box[3], MIN_SPAN[1]);
  return [west, south, east, north];
}

export interface OpeningYear {
  opened: number;
  /** Only when the same cited fact says the site has closed, e.g. "Opened 2016; permanently closed in 2024". */
  closed: number | null;
}

export interface TimelineSite extends OpeningYear {
  id: string;
  name: string;
  operator: string | null;
  detailPath: string | null;
  /** [longitude, latitude]. */
  coordinates: [number, number];
  /** The cited fact the year comes from, as published on the site's page. */
  fact: { label: string; value: string };
}

export interface Timeline {
  start: number;
  end: number;
  /** Visible sites with a year from a cited, verified "Opened" fact, oldest first. */
  sites: TimelineSite[];
  /** [longitude, latitude] of visible sites with no sourced year. They are never animated. */
  undated: [number, number][];
  /** Every visible mapped site, dated or not. */
  total: number;
}

const notYetOpen = /\b(plan|planned|planning|expected|expect|due|target|targeted|proposed|scheduled|anticipated|will|forecast|from Q\d)\b/i;
const yearPattern = /\b(1[89]\d\d|20\d\d)\b/;
const closedPattern = /\bclosed\b\D{0,24}\b(1[89]\d\d|20\d\d)\b/i;

/** The opening year stated by a site's verified "opened" At a glance fact, or null.
 * Nothing is estimated: no fact, a forward-looking fact ("Planned for Q3 2027"), a fact with no
 * four-digit year, or a year after `currentYear` all give null. The first year in the value is the
 * opening year ("1990; primary home of LINX since 1994" is 1990). */
export function openingYear(glances: FacilityMetrics["glances"], currentYear: number): (OpeningYear & { fact: { label: string; value: string } }) | null {
  const fact = glances.find(glance => glance.glance === "opened");
  if (!fact) return null;
  const label = fact.label ?? "Opened";
  if (notYetOpen.test(fact.value) || notYetOpen.test(label)) return null;
  const match = yearPattern.exec(fact.value);
  if (!match) return null;
  const opened = Number(match[1]);
  if (opened > currentYear) return null;
  const closedMatch = closedPattern.exec(fact.value);
  const closed = closedMatch && Number(closedMatch[1]) >= opened ? Number(closedMatch[1]) : null;
  return { opened, closed, fact: { label, value: fact.value } };
}

/** Joins the visible sites' reviewed facts to their map pins. Unmapped sites are not counted, as on the map. */
export function buildTimeline(metrics: readonly FacilityMetrics[], features: readonly MapFeature[], currentYear: number, start = TIMELINE_START): Timeline {
  const glances = new Map(metrics.map(site => [site.id, site.glances]));
  const sites: TimelineSite[] = [];
  const undated: [number, number][] = [];
  for (const feature of features) {
    const year = openingYear(glances.get(feature.id) ?? [], currentYear);
    if (!year) { undated.push(feature.geometry.coordinates); continue; }
    sites.push({ id: feature.id, name: feature.properties.name, operator: feature.properties.operator, detailPath: feature.properties.detailPath ?? null,
      coordinates: feature.geometry.coordinates, ...year });
  }
  sites.sort((a, b) => a.opened - b.opened || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  return { start, end: Math.max(start, currentYear), sites, undated, total: features.length };
}

/** Open during year `year`: opened that year or earlier, and not closed by then. A site closed in 2024 last shows in 2023. */
export function isOpenIn(site: OpeningYear, year: number): boolean {
  return site.opened <= year && (site.closed === null || site.closed > year);
}

/** The sites on the map in year `year`. */
export function sitesOpenIn<T extends OpeningYear>(sites: readonly T[], year: number): T[] {
  return sites.filter(site => isOpenIn(site, year));
}

/** The sites that appear in year `year`; in the first year, that includes everything opened before it. */
export function sitesNewIn<T extends OpeningYear>(sites: readonly T[], year: number, start = TIMELINE_START): T[] {
  return sites.filter(site => isOpenIn(site, year) && (site.opened === year || (year === start && site.opened < start)));
}

export function inBounds([longitude, latitude]: [number, number], [west, south, east, north]: Bounds): boolean {
  return longitude >= west && longitude <= east && latitude >= south && latitude <= north;
}

/** The timeline limited to one view's area: the counts and the coverage note then describe what is on screen. */
export function timelineFor(timeline: Timeline, view: TimelineView): Timeline {
  if (view === "uk") return timeline;
  const bounds = timelineViews[view].bounds;
  const sites = timeline.sites.filter(site => inBounds(site.coordinates, bounds));
  const undated = timeline.undated.filter(point => inBounds(point, bounds));
  return { ...timeline, sites, undated, total: sites.length + undated.length };
}

/** Sites open in each year from start to end inclusive. */
export function countsByYear(timeline: Pick<Timeline, "sites" | "start" | "end">): { year: number; count: number }[] {
  const rows: { year: number; count: number }[] = [];
  for (let year = timeline.start; year <= timeline.end; year++) rows.push({ year, count: sitesOpenIn(timeline.sites, year).length });
  return rows;
}

export function clampYear(year: number, timeline: Pick<Timeline, "start" | "end">): number {
  return Math.min(timeline.end, Math.max(timeline.start, Math.round(year)));
}

export interface TimelineParams { view: TimelineView; autoplay: boolean; year: number | null }
/** `?view=london|uk`, `?autoplay=1` (full screen, no page chrome, for screen recording) and `?year=2016`. */
export function parseTimelineParams(params: Record<string, string | string[] | undefined>): TimelineParams {
  const first = (key: string) => { const value = params[key]; return Array.isArray(value) ? value[0] : value; };
  const view = first("view")?.toLowerCase();
  const autoplay = first("autoplay");
  const year = Number(first("year"));
  return {
    view: view === "london" ? "london" : "uk",
    autoplay: autoplay === "1" || autoplay === "true",
    year: Number.isInteger(year) && year > 0 ? year : null,
  };
}

/** "36 of 239 sites have a known opening year" (an example): the honest denominator for every view. */
export function coverageNote(timeline: Pick<Timeline, "sites" | "total">): string {
  const sites = timeline.sites.length;
  return `${sites.toLocaleString("en-GB")} of ${timeline.total.toLocaleString("en-GB")} ${timeline.total === 1 ? "site has" : "sites have"} a known opening year`;
}
