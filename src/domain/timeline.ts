import type { FacilityMetrics, MapFeature } from "../data/repository";
import type { FacilityStatus } from "./data-center";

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

export interface UndatedSite {
  /** [longitude, latitude]. */
  coordinates: [number, number];
  /** The site's listed status; null is listed with no stage, which the Atlas treats as operating. */
  status: FacilityStatus | null;
}

/** Planned or under construction: on the map, but not open. */
export const isUpcoming = (site: Pick<UndatedSite, "status">): boolean => site.status === "planned" || site.status === "under-construction";

export interface Timeline {
  start: number;
  end: number;
  /** Visible sites with a year from a cited, verified "Opened" fact, oldest first. */
  sites: TimelineSite[];
  /** Visible sites with no sourced year. They are never animated: they are on the map for the whole period. */
  undated: UndatedSite[];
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
  const undated: UndatedSite[] = [];
  for (const feature of features) {
    const year = openingYear(glances.get(feature.id) ?? [], currentYear);
    if (!year) { undated.push({ coordinates: feature.geometry.coordinates, status: feature.properties.status ?? null }); continue; }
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
  const undated = timeline.undated.filter(site => inBounds(site.coordinates, bounds));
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

export interface TimelineParams { view: TimelineView; autoplay: boolean; year: number | null; undated: boolean }
/** `?view=london|uk`, `?autoplay=1` (full screen, no page chrome, for screen recording), `?year=2016` and
 * `?undated=0`, which hides the grey dots of the sites without a known year (they are shown by default). */
export function parseTimelineParams(params: Record<string, string | string[] | undefined>): TimelineParams {
  const first = (key: string) => { const value = params[key]; return Array.isArray(value) ? value[0] : value; };
  const view = first("view")?.toLowerCase();
  const autoplay = first("autoplay");
  const year = Number(first("year"));
  const undated = first("undated")?.toLowerCase();
  return {
    view: view === "london" ? "london" : "uk",
    autoplay: autoplay === "1" || autoplay === "true",
    year: Number.isInteger(year) && year > 0 ? year : null,
    undated: !(undated === "0" || undated === "false" || undated === "off"),
  };
}

/** "36 of 239 sites have a known opening year" (an example): the honest denominator for every view. */
export function coverageNote(timeline: Pick<Timeline, "sites" | "total">): string {
  const sites = timeline.sites.length;
  return `${sites.toLocaleString("en-GB")} of ${timeline.total.toLocaleString("en-GB")} ${timeline.total === 1 ? "site has" : "sites have"} a known opening year`;
}

const n = (value: number) => value.toLocaleString("en-GB");
const plural = (count: number, one: string, many: string) => count === 1 ? one : many;

/** Sites open in the last year (today): dated sites not closed by then, plus undated sites that are not planned,
 * under construction or listed as closed. Undated sites have no year, so this is only known for today. */
export function openToday(timeline: Pick<Timeline, "sites" | "undated" | "end">): number {
  return sitesOpenIn(timeline.sites, timeline.end).length + timeline.undated.filter(site => !isUpcoming(site) && site.status !== "closed").length;
}

export interface Headline {
  /** The big number. */
  count: number;
  /** What it counts, e.g. "dated sites open". */
  label: string;
  /** The context after it, e.g. "239 sites in the Atlas". */
  detail: string;
}

/** The counter over the map. Each year shows the dated sites open that year against the Atlas total
 * ("17 dated sites open · 239 sites in the Atlas"). Only the last year (today), with the undated sites shown, counts
 * every open site, as that is the one year it is known for them ("218 sites open · 35 with a known opening year"). */
export function headline(timeline: Pick<Timeline, "sites" | "undated" | "end" | "total">, year: number, showUndated: boolean, view: TimelineView = "uk"): Headline {
  const dated = sitesOpenIn(timeline.sites, year).length;
  if (showUndated && timeline.undated.length && year >= timeline.end) {
    const count = openToday(timeline);
    return { count, label: plural(count, "site open", "sites open"), detail: `${n(dated)} with a known opening year` };
  }
  const sites = plural(timeline.total, "site", "sites");
  // The UK view is the whole Atlas; a smaller view names its area so its total is not read as the Atlas's.
  const total = view === "uk" ? `${n(timeline.total)} ${sites} in the Atlas` : `${n(timeline.total)} Atlas ${sites} in ${timelineViews[view].area}`;
  return { count: dated, label: plural(dated, "dated site open", "dated sites open"), detail: total };
}

export const headlineText = ({ count, label, detail }: Headline): string => `${n(count)} ${label} · ${detail}`;

/** Sites on the map today that are not open: closed (by their cited fact or listed status), planned or under construction. */
export function notOpenToday(timeline: Pick<Timeline, "sites" | "undated" | "end">): { closed: number; upcoming: number } {
  return {
    closed: timeline.sites.filter(site => !isOpenIn(site, timeline.end)).length + timeline.undated.filter(site => site.status === "closed").length,
    upcoming: timeline.undated.filter(isUpcoming).length,
  };
}

/** What the grey dots are, and why today's count is lower than the total. Empty without undated sites. E.g.
 * "The grey dots are the 203 sites with no known opening year; they are shown for the whole period. 20 of them
 * (the rings) are planned or under construction and 1 site has closed, so 218 are open today." */
export function undatedNote(timeline: Pick<Timeline, "sites" | "undated" | "end">): string {
  const undated = timeline.undated.length;
  if (!undated) return "";
  const { closed, upcoming } = notOpenToday(timeline);
  const reasons = [
    upcoming ? `${n(upcoming)} of them (the rings) ${plural(upcoming, "is", "are")} planned or under construction` : "",
    closed ? `${n(closed)} ${plural(closed, "site has", "sites have")} closed` : "",
  ].filter(Boolean);
  const today = openToday(timeline);
  return `The grey dots are the ${n(undated)} ${plural(undated, "site", "sites")} with no known opening year; they are shown for the whole period.`
    + (reasons.length ? ` ${reasons.join(" and ")}, so ${n(today)} ${plural(today, "is", "are")} open today.` : "");
}
