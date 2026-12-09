/** "How many homes?": one sourced power figure per site, turned into the number of typical homes whose
 * yearly electricity it matches. The only factors are the Ofgem typical home and the hours in a year,
 * both in src/data/insights/snapshots/comparison-factors.json. Nothing is estimated. */
import type { Certificate } from "./energy";
import { formatCount, publishedPowerMw } from "./header-stats";
import type { ChartRow } from "./insights";

export interface SourcedFactor { label: string; quote: string; source: string; url: string; published: string; updated?: string; licence: string }
export interface ComparisonFactors {
  retrieved: string;
  home: SourcedFactor & { kwhPerYear: number; inForceFrom: string };
  ukPeak: SourcedFactor & { mw: number; year: number; page: string };
  powerStation: SourcedFactor & { name: string; mw: number };
  hoursPerYear: number;
}

/** What the figure measures, strongest claim first. */
export type PowerBasis = "it-power" | "site-power" | "grid-supply" | "metered";

export interface Glance { glance: string; value: string; label?: string }

export interface SitePower {
  basis: PowerBasis;
  /** Capacity in MW (for grid-supply, the MVA figure read as an upper bound in MW). Null for metered use. */
  mw: number | null;
  /** Electricity a year: capacity × hours in a year, or the metered figure. */
  kwhPerYear: number;
  homes: number;
  /** The published text the number came from. */
  published: string;
  /** The fact's own label when known, e.g. "IT load". */
  label: string | null;
  /** True when the figure is a ceiling: running flat out all year, or an MVA supply read as MW. */
  ceiling: boolean;
  /** Metered certificates only: the certificate page. Capacity figures cite the facility's own source. */
  sourceUrl?: string;
  sourceTitle?: string;
}

const mvaToken = /(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(kVA|MVA|kW|MW|W)\b/gi;

/** One published grid-supply figure in MVA. Null unless the text names exactly one apparent-power figure
 * and no other power figure, for one site (not "across" several). */
export function publishedSupplyMva(value: string): number | null {
  if (/\bper\s+(?:rack|cabinet|suite|building)\b|\bacross\b/i.test(value)) return null;
  const tokens = [...value.matchAll(mvaToken)].map(m => ({ amount: Number(m[1].replaceAll(",", "")), unit: m[2].toUpperCase() }));
  if (tokens.length !== 1) return null;
  const [token] = tokens;
  if (token.unit === "MVA") return token.amount;
  if (token.unit === "KVA") return token.amount / 1000;
  return null;
}

/** A label or value about a whole campus shared by several atlas sites is not one site's figure. */
const campusFigure = (glance: Glance) => /\bcampus\b/i.test(`${glance.label ?? ""} ${glance.value}`);
/** "148 MW+" or "more than 20 MW" is a floor, not a figure: an "up to" homes number would contradict it. */
const openEnded = (glance: Glance) => /\d\s*(?:kVA|MVA|kW|MW)\s*\+|\b(?:more than|over|at least|in excess of|upwards of)\s+\d/i.test(glance.value);

export function homesFor(kwhPerYear: number, factors: Pick<ComparisonFactors, "home">): number {
  return kwhPerYear / factors.home.kwhPerYear;
}

export function capacityKwhPerYear(mw: number, factors: Pick<ComparisonFactors, "hoursPerYear">): number {
  return mw * 1000 * factors.hoursPerYear;
}

/** The latest display energy certificate with a metered electricity figure. */
function latestMetered(certificates: readonly Certificate[]): Certificate | null {
  return [...certificates]
    .filter(cert => cert.kind === "DEC" && typeof cert.electricityKwh === "number" && cert.electricityKwh > 0)
    .sort((a, b) => b.registered.localeCompare(a.registered))[0] ?? null;
}

/** One figure per site, in this order: published IT power, published site power (MW), a single grid supply
 * in MVA (read as at most that many MW), then metered electricity on a display energy certificate.
 * Campus totals and anything that is not one figure are skipped. */
export function sitePower(glances: readonly Glance[], certificates: readonly Certificate[], factors: Pick<ComparisonFactors, "home" | "hoursPerYear">): SitePower | null {
  const usable = glances.filter(g => !campusFigure(g) && !openEnded(g));
  const capacity = (basis: PowerBasis, glance: Glance, mw: number, ceilingBecause: boolean): SitePower => {
    const kwhPerYear = capacityKwhPerYear(mw, factors);
    return { basis, mw, kwhPerYear, homes: homesFor(kwhPerYear, factors), published: glance.value, label: glance.label ?? null, ceiling: ceilingBecause };
  };
  for (const glance of usable.filter(g => g.glance === "itPower")) {
    const mw = publishedPowerMw(glance.value);
    if (mw !== null && mw > 0) return capacity("it-power", glance, mw, true);
  }
  for (const glance of usable.filter(g => g.glance === "totalPower")) {
    const mw = publishedPowerMw(glance.value);
    if (mw !== null && mw > 0) return capacity("site-power", glance, mw, true);
  }
  for (const glance of usable.filter(g => g.glance === "totalPower")) {
    const mva = publishedSupplyMva(glance.value);
    if (mva !== null && mva > 0) return capacity("grid-supply", glance, mva, true);
  }
  const metered = latestMetered(certificates);
  if (metered) {
    return {
      basis: "metered", mw: null, kwhPerYear: metered.electricityKwh!, homes: homesFor(metered.electricityKwh!, factors),
      published: `${formatCount(metered.electricityKwh!)} kWh of electricity in the assessment year`, label: `Display energy certificate ${metered.number}`,
      ceiling: false, sourceUrl: metered.url, sourceTitle: `Certificate ${metered.number}`,
    };
  }
  return null;
}

/** Homes rounded for display: to the nearest 100 from 1,000, to the nearest 10 below that, at least 1. */
export function roundHomes(homes: number): number {
  if (homes >= 1000) return Math.round(homes / 100) * 100;
  if (homes >= 10) return Math.round(homes / 10) * 10;
  return Math.max(1, Math.round(homes));
}

export const basisLabel: Record<PowerBasis, string> = {
  "it-power": "IT power",
  "site-power": "Site power",
  "grid-supply": "Grid supply (MVA)",
  metered: "Metered electricity",
};

/** The sentence for a facility page. */
export function homesSentence(power: SitePower, factors: Pick<ComparisonFactors, "home">): string {
  const homes = formatCount(roundHomes(power.homes));
  const typical = `a typical home's ${formatCount(factors.home.kwhPerYear)} kWh a year`;
  if (power.basis === "metered") return `About ${homes} homes: ${power.published}, against ${typical}.`;
  const mw = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 }).format(power.mw!);
  if (power.basis === "grid-supply") return `Up to ${homes} homes: a ${mw} MVA supply, read as at most ${mw} MW, running all year, against ${typical}.`;
  return `Up to ${homes} homes: ${mw} MW of ${power.basis === "it-power" ? "IT power" : "site power"} running all year, against ${typical}.`;
}

export interface HomesSite { id: string; name: string; path: string | null; operator: string | null; power: SitePower }

export interface HomesSummary {
  visible: number;
  covered: number;
  byBasis: Record<PowerBasis, number>;
  /** Sum over covered sites, in homes. Not a UK total. */
  totalHomes: number;
  /** Capacity figures only (MW, including MVA read as MW). */
  totalMw: number;
  top: HomesSite[];
  /** Every covered site, in the same order as `top` (the leaderboard table). */
  ranked: HomesSite[];
  rows: ChartRow[];
}

export function buildHomesLeaderboard(sites: readonly HomesSite[], visible: number, limit = 20): HomesSummary {
  const ranked = [...sites].sort((a, b) => b.power.homes - a.power.homes || a.name.localeCompare(b.name, "en-GB"));
  const top = ranked.slice(0, limit);
  const max = Math.max(0, ...top.map(site => site.power.homes));
  const byBasis: Record<PowerBasis, number> = { "it-power": 0, "site-power": 0, "grid-supply": 0, metered: 0 };
  for (const site of sites) byBasis[site.power.basis] += 1;
  return {
    visible, covered: sites.length, byBasis,
    totalHomes: sites.reduce((sum, site) => sum + site.power.homes, 0),
    totalMw: sites.reduce((sum, site) => sum + (site.power.mw ?? 0), 0),
    top,
    ranked,
    rows: top.map(site => ({
      label: site.name,
      value: site.power.homes,
      share: max > 0 ? site.power.homes / max : 0,
      valueLabel: `${site.power.ceiling ? "up to " : ""}${formatCount(roundHomes(site.power.homes))}`,
      note: `${basisLabel[site.power.basis]}: ${site.power.published}`,
    })),
  };
}
