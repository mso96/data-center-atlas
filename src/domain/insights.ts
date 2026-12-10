import type { FacilityStatus } from "./data-center";
import { carrierNeutralAnswer, formatCount, formatMegawatts, summarizeItPower, type PowerSite } from "./header-stats";

/** One mapped site, with the same power facts the header already sums. */
export interface InsightSite extends PowerSite {
  operator: string | null;
  city: string | null;
  address: string | null;
  status: FacilityStatus | null;
}

export interface ChartRow {
  label: string;
  value: number;
  /** Width or height relative to the largest row in the same chart. */
  share: number;
  valueLabel: string;
  note?: string;
}

export interface AtlasInsights {
  total: number;
  /** Listed as operating, including records with no status. */
  operating: number;
  planned: number;
  building: number;
  /** Records with no status, already included in `operating`. */
  unlabelled: number;
  status: ChartRow[];
  statusNote: string;
  takeaway: string;
  operators: ChartRow[];
  operatorCount: number;
  towns: ChartRow[];
  townCount: number;
  /** Sites whose published address uses postcode district E14. */
  docklands: number;
  /** E14 sites whose recorded town is London. */
  docklandsInLondon: number;
  london: number;
  nations: ChartRow[];
  unclassified: number;
  power: ChartRow[];
  /** Every operator with a published IT-power figure, unranked and unfolded: the table behind `power`. */
  powerByOperator: { operator: string; sites: number; powerSites: number; mw: number }[];
  powerSites: number;
  powerMw: number;
  powerNote: string;
  carrierYes: number;
  carrierNo: number;
  carrierUnstated: number;
  /** Sites with an opening fact, whether or not it is a single year. */
  openingFacts: number;
  /** Sites whose opening fact names exactly one year and is not described as planned. */
  openingYears: number;
  openingNote: string;
  /** Null when fewer than half the sites have a single opening year. */
  openingTimeline: ChartRow[] | null;
}

const scotland = new Set(["AB", "DD", "DG", "EH", "FK", "G", "HS", "IV", "KA", "KW", "KY", "ML", "PA", "PH", "ZE"]);
const wales = new Set(["CF", "LD", "LL", "NP", "SA"]);
/** Wholly-English postcode areas. Mixed areas are handled separately and anything else is unclassified. */
const england = new Set(["AL", "B", "BA", "BB", "BD", "BH", "BL", "BN", "BR", "BS", "CA", "CB", "CM", "CO", "CR", "CT", "CV", "CW", "DA", "DE", "DH", "DL", "DN", "DT", "DY", "E", "EC", "EN", "EX", "FY", "GL", "GU", "HA", "HD", "HG", "HP", "HU", "HX", "IG", "IP", "KT", "L", "LA", "LE", "LN", "LS", "LU", "M", "ME", "MK", "N", "NE", "NG", "NN", "NR", "NW", "OL", "OX", "PE", "PL", "PO", "PR", "RG", "RH", "RM", "S", "SE", "SG", "SK", "SL", "SM", "SN", "SO", "SP", "SR", "SS", "ST", "SW", "TA", "TF", "TN", "TQ", "TR", "TS", "TW", "UB", "W", "WA", "WC", "WD", "WF", "WN", "WR", "WS", "WV", "YO"]);
/** Areas that cross a national boundary and have no district rule in this file. */
const unclassifiedAreas = new Set(["HR", "SY", "TD"]);

const ukPostcode = /\b([A-Z]{1,2})(\d{1,2})[A-Z]?\s*\d[A-Z]{2}\b/gi;

export interface PostcodeParts { area: string; district: number }

/** The last UK postcode in an address. UK addresses put the postcode at the end. */
export function ukPostcodeParts(address: string | null): PostcodeParts | null {
  if (!address) return null;
  const matches = [...address.toUpperCase().matchAll(ukPostcode)];
  const last = matches.at(-1);
  if (!last) return null;
  return { area: last[1], district: Number(last[2]) };
}

/** Country of a postcode area, from ONS postal geography.
 * CH5–CH8 are in Wales and every other CH district is in England.
 * HR, SY and TD cross the England boundary, so they stay unclassified. */
export function countryOfPostcode(parts: PostcodeParts | null): "England" | "Scotland" | "Wales" | "Northern Ireland" | null {
  if (!parts) return null;
  if (unclassifiedAreas.has(parts.area)) return null;
  if (parts.area === "BT") return "Northern Ireland";
  if (scotland.has(parts.area)) return "Scotland";
  if (wales.has(parts.area)) return "Wales";
  if (parts.area === "CH") return parts.district >= 5 && parts.district <= 8 ? "Wales" : "England";
  if (england.has(parts.area)) return "England";
  return null;
}

/** One calendar year from an opening fact. Null when the text is a plan, or names two different years. */
export function publishedOpeningYear(value: string): number | null {
  if (/\b(?:planned|planning|proposed)\b/i.test(value)) return null;
  const years = [...value.matchAll(/\b(?:19|20)\d{2}\b/g)].map(match => Number(match[0]));
  const unique = [...new Set(years)];
  return unique.length === 1 ? unique[0] : null;
}

function sitesPhrase(count: number): string {
  return `${formatCount(count)} ${count === 1 ? "site" : "sites"}`;
}

function withShare(rows: Omit<ChartRow, "share">[]): ChartRow[] {
  const max = Math.max(0, ...rows.map(row => row.value));
  return rows.map(row => ({ ...row, share: max > 0 ? row.value / max : 0 }));
}

function ranked(entries: { label: string; value: number; note?: string; valueLabel?: string }[], limit: number, remainder: (rest: typeof entries) => Omit<ChartRow, "share"> | null): ChartRow[] {
  const sorted = [...entries].sort((a, b) => b.value - a.value || a.label.localeCompare(b.label, "en-GB"));
  const split = sorted.length > limit;
  const head = sorted.slice(0, split ? limit : sorted.length);
  const rows: Omit<ChartRow, "share">[] = head.map(entry => ({
    label: entry.label,
    value: entry.value,
    valueLabel: entry.valueLabel ?? formatCount(entry.value),
    ...(entry.note ? { note: entry.note } : {}),
  }));
  const extra = split ? remainder(sorted.slice(limit)) : null;
  if (extra) rows.push(extra);
  return withShare(rows);
}

function statusSentence(input: { total: number; operating: number; planned: number; building: number; explicitOperational: number; unlabelled: number }): { statusNote: string; takeaway: string } {
  const stages = [
    input.planned > 0 ? `${formatCount(input.planned)} ${input.planned === 1 ? "is" : "are"} planned` : null,
    input.building > 0 ? `${formatCount(input.building)} ${input.building === 1 ? "is" : "are"} under construction` : null,
  ].filter((part): part is string => part !== null);
  const takeaway = `${formatCount(input.operating)} of ${sitesPhrase(input.total)} ${input.operating === 1 ? "is" : "are"} listed as operating${stages.length ? `. ${stages.join(" and ")}` : ""}.`;
  const statusNote = input.unlabelled > 0
    ? `${formatCount(input.explicitOperational)} operating records say operational, and ${formatCount(input.unlabelled)} have no status. Closed sites are hidden from the map, so a blank status is not counted as closed.`
    : "Every mapped site has a status on its record.";
  return { statusNote, takeaway };
}

/** Charts for the current mapped sites. Power and carrier-neutral use the header's rules. */
export function buildAtlasInsights(sites: readonly InsightSite[]): AtlasInsights {
  const total = sites.length;
  let planned = 0;
  let building = 0;
  let explicitOperational = 0;
  let unlabelled = 0;
  let closed = 0;
  let openingFacts = 0;
  let openingYears = 0;
  let carrierYes = 0;
  let carrierNo = 0;
  let carrierUnstated = 0;
  let docklands = 0;
  let docklandsInLondon = 0;
  let london = 0;
  const years = new Map<number, number>();
  const byOperator = new Map<string, InsightSite[]>();
  const byTown = new Map<string, number>();
  const byNation = new Map<string, number>();

  for (const site of sites) {
    if (site.status === "planned") planned += 1;
    else if (site.status === "under-construction") building += 1;
    else if (site.status === "closed") closed += 1;
    else if (site.status === "operational") explicitOperational += 1;
    else unlabelled += 1;

    const operator = site.operator ?? "Operator not published";
    const operators = byOperator.get(operator) ?? [];
    operators.push(site);
    byOperator.set(operator, operators);
    const town = site.city ?? "Town not published";
    byTown.set(town, (byTown.get(town) ?? 0) + 1);
    if (site.city === "London") london += 1;
    const postcode = ukPostcodeParts(site.address);
    if (postcode?.area === "E" && postcode.district === 14) {
      docklands += 1;
      if (site.city === "London") docklandsInLondon += 1;
    }
    const nation = countryOfPostcode(postcode) ?? "Postcode not classified";
    byNation.set(nation, (byNation.get(nation) ?? 0) + 1);

    const opened = site.glances.find(glance => glance.glance === "opened");
    if (opened) {
      openingFacts += 1;
      const year = publishedOpeningYear(opened.value);
      if (year !== null) {
        openingYears += 1;
        years.set(year, (years.get(year) ?? 0) + 1);
      }
    }
    const neutral = site.glances.find(glance => glance.glance === "carrierNeutral");
    const answer = neutral ? carrierNeutralAnswer(neutral.value) : null;
    if (answer === "yes") carrierYes += 1;
    else if (answer === "no") carrierNo += 1;
    else carrierUnstated += 1;
  }

  const operating = explicitOperational + unlabelled;
  const { statusNote, takeaway } = total === 0
    ? { statusNote: "No mapped sites.", takeaway: "No mapped sites to chart." }
    : statusSentence({ total, operating, planned, building, explicitOperational, unlabelled });

  const statusEntries = [
    { label: "Operational", value: operating },
    { label: "Under construction", value: building },
    { label: "Planned", value: planned },
    { label: "Closed", value: closed },
  ].filter(entry => entry.value > 0);

  const power = summarizeItPower(sites);
  const powerByOperator = [...byOperator.entries()].flatMap(([operator, group]) => {
    const summary = summarizeItPower(group);
    return summary.sites === 0 ? [] : [{ operator, sites: group.length, powerSites: summary.sites, mw: summary.mw }];
  });
  const powerGroups = powerByOperator.map(row => ({
    label: row.operator,
    value: row.mw,
    valueLabel: formatMegawatts(row.mw),
    note: `${formatCount(row.powerSites)} of ${sitesPhrase(row.sites)}`,
  }));

  const openingNote = total === 0
    ? "No mapped sites."
    : `An opening fact is published for ${sitesPhrase(openingFacts)}. ${formatCount(openingYears)} of those name a single year. ${openingYears * 2 >= total && openingYears > 0 ? "The years are charted below." : `That is ${formatCount(openingYears)} of ${sitesPhrase(total)}, so the years are not charted.`}`;
  const openingTimeline = total > 0 && openingYears * 2 >= total && openingYears > 0
    ? withShare([...years.entries()].sort((a, b) => a[0] - b[0]).map(([year, count]) => ({
      label: String(year), value: count, valueLabel: formatCount(count),
    })))
    : null;

  const unclassified = byNation.get("Postcode not classified") ?? 0;
  return {
    total, operating, planned, building, unlabelled,
    status: withShare(statusEntries.map(entry => ({ ...entry, valueLabel: formatCount(entry.value) }))),
    statusNote, takeaway,
    operators: ranked(
      [...byOperator.entries()].map(([label, group]) => ({ label, value: group.length })),
      8,
      rest => ({ label: "All other operators", value: rest.reduce((sum, entry) => sum + entry.value, 0), valueLabel: formatCount(rest.reduce((sum, entry) => sum + entry.value, 0)), note: `${formatCount(rest.length)} operators` }),
    ),
    operatorCount: byOperator.size,
    towns: ranked(
      [...byTown.entries()].map(([label, value]) => ({ label, value })),
      8,
      rest => ({ label: "All other towns", value: rest.reduce((sum, entry) => sum + entry.value, 0), valueLabel: formatCount(rest.reduce((sum, entry) => sum + entry.value, 0)), note: `${formatCount(rest.length)} towns` }),
    ),
    townCount: byTown.size,
    docklands, docklandsInLondon, london,
    nations: withShare([...byNation.entries()]
      .filter(([, value]) => value > 0)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "en-GB"))
      .map(([label, value]) => ({ label, value, valueLabel: formatCount(value) }))),
    unclassified,
    power: ranked(powerGroups, 8, rest => {
      const mw = rest.reduce((sum, entry) => sum + entry.value, 0);
      return { label: "All other operators", value: mw, valueLabel: formatMegawatts(mw), note: `${formatCount(rest.length)} operators` };
    }),
    powerByOperator,
    powerSites: power.sites,
    powerMw: power.mw,
    powerNote: power.sites > 0
      ? `Published IT power for ${formatCount(power.sites)} of ${sitesPhrase(total)}, ${formatMegawatts(power.mw)} in total. Same rules as the header: a verified IT-power fact when the site has one, otherwise the record's MW figure. A fact that is not one site total is left out. This is not a UK total.`
      : `None of the ${sitesPhrase(total)} publishes a single IT-power figure.`,
    carrierYes, carrierNo, carrierUnstated,
    openingFacts, openingYears, openingNote, openingTimeline,
  };
}
