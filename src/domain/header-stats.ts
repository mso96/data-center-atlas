/** Header figures derived from public facility records and reviewed research facts.
 * Counts are never constants: pass the current visible set. */

export interface PowerSite {
  /** Megawatts already, from the facility record. Null when that record has no figure. */
  powerCapacityMw: number | null;
  glances: readonly { glance: string; value: string }[];
}

export interface HeaderFigure {
  id: string;
  /** Numeric value the strip can count up. External context figures do not animate. */
  value: number;
  /** Settled reading of the number, e.g. "509 MW" or "2%". */
  text: string;
  caption: string;
  title?: string;
  href?: string;
  animate: boolean;
  kind: "count" | "megawatts" | "percent";
}

export interface HeaderStatsModel {
  regionLabel: string;
  figures: HeaderFigure[];
}

/** Official context, not an Atlas sum. DESNZ, Energy Trends June 2026:
 * data centres used an estimated 4.5 TWh, 2% of electricity consumed from the
 * Great Britain grid in 2024. Enterprise sites are excluded; Northern Ireland is not covered. */
export const gbGridContext = {
  value: 2,
  text: "2%",
  caption: "GB grid · DESNZ 2024",
  href: "https://www.gov.uk/government/publications/energy-trends-june-2026-special-feature-article-data-centre-electricity-consumption-in-great-britain-2020-to-2024",
  title: "DESNZ estimates that in 2024 data centres used 4.5 TWh, 2% of the electricity consumed from the grid in Great Britain. Enterprise data centres are excluded, and Northern Ireland is not in this figure. Source: Energy Trends, June 2026.",
} as const;

const powerToken = /(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(kVA|MVA|kW|MW|W)\b/gi;

/** One published power figure, in megawatts. kW and W are converted.
 * Null when the text is not a single site total: densities, per-rack ratings,
 * apparent power (kVA/MVA), a total spread across several sites, or two different figures. */
export function publishedPowerMw(value: string): number | null {
  if (/\bper\s+(?:rack|cabinet|suite|building)\b|\/\s*m[²2]|kw\s*\/\s*m/i.test(value)) return null;
  if (/\bacross\b[^.]{0,48}\b(?:facilities|facility|buildings|building|sites|site|campuses|campus|halls|hall)\b/i.test(value)) return null;
  const quantities = [...value.matchAll(powerToken)].map(match => ({
    amount: Number(match[1].replaceAll(",", "")),
    unit: match[2].toUpperCase(),
  }));
  if (!quantities.length || quantities.some(quantity => quantity.unit === "KVA" || quantity.unit === "MVA")) return null;
  const megawatts = quantities.map(quantity => {
    if (quantity.unit === "MW") return quantity.amount;
    if (quantity.unit === "KW") return quantity.amount / 1_000;
    if (quantity.unit === "W") return quantity.amount / 1_000_000;
    return Number.NaN;
  });
  if (megawatts.some(mw => !Number.isFinite(mw) || mw < 0)) return null;
  const first = megawatts[0];
  const sameFigure = megawatts.every(mw => Math.abs(mw - first) <= Math.max(0.01, Math.abs(first) * 0.02));
  return sameFigure ? first : null;
}

/** A reviewed carrier-neutral fact. Silence, and any wording that is not a yes or a no, is unknown. */
export function carrierNeutralAnswer(value: string): "yes" | "no" | null {
  const text = value.trim().toLowerCase();
  if (/^(?:no|not)\b/.test(text)) return "no";
  if (/^(?:yes|carrier-neutral|carrier-agnostic|carrier neutral)\b/.test(text)) return "yes";
  return null;
}

export function publishedCarrierNeutral(value: string): boolean {
  return carrierNeutralAnswer(value) === "yes";
}

export function megawattDigits(mw: number): number {
  if (!Number.isFinite(mw) || Math.abs(mw) >= 100) return 0;
  return Math.abs(mw - Math.round(mw)) < 1e-6 ? 0 : 1;
}

export function formatCount(value: number): string {
  return new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 }).format(value);
}

export function formatMegawatts(mw: number, digits = megawattDigits(mw)): string {
  return `${new Intl.NumberFormat("en-GB", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(mw)} MW`;
}

export interface PowerSummary {
  /** Sum of included figures, in MW, before display rounding. */
  mw: number;
  /** Sites that contributed a single power figure. */
  sites: number;
}

/** IT power from a verified `itPower` fact when the site has one, otherwise the record's MW field.
 * An itPower fact that is not a single figure is left out rather than replaced with another measure. */
export function summarizeItPower(sites: readonly PowerSite[]): PowerSummary {
  let mw = 0;
  let counted = 0;
  for (const site of sites) {
    const itPower = site.glances.find(glance => glance.glance === "itPower");
    const fromFact = itPower ? publishedPowerMw(itPower.value) : null;
    const fromRecord = !itPower && typeof site.powerCapacityMw === "number" && Number.isFinite(site.powerCapacityMw) && site.powerCapacityMw >= 0
      ? site.powerCapacityMw : null;
    const power = itPower ? fromFact : fromRecord;
    if (power === null) continue;
    mw += power;
    counted += 1;
  }
  return { mw, sites: counted };
}

export function countCarrierNeutral(sites: readonly PowerSite[]): number {
  return sites.filter(site => site.glances.some(glance => glance.glance === "carrierNeutral" && publishedCarrierNeutral(glance.value))).length;
}

export function buildHeaderStats(input: {
  sites: readonly PowerSite[];
  operators: number;
  places: number;
  /** Set for a single-country atlas, e.g. "United Kingdom". */
  countryName: string | null;
  includeGrid: boolean;
}): HeaderStatsModel {
  const total = input.sites.length;
  const power = summarizeItPower(input.sites);
  const carrierNeutral = countCarrierNeutral(input.sites);
  const place = input.countryName === "United Kingdom" ? "UK" : null;
  const figures: HeaderFigure[] = [{
    id: "sites",
    value: total,
    text: formatCount(total),
    caption: place ? `${place} sites` : "sites",
    title: place ? `Mapped data centres in the ${input.countryName}` : "Mapped data centres",
    animate: true,
    kind: "count",
  }];
  if (power.sites > 0) {
    const digits = megawattDigits(power.mw);
    const rounded = Number(power.mw.toFixed(digits));
    figures.push({
      id: "power",
      value: rounded,
      text: formatMegawatts(rounded, digits),
      caption: `IT power · ${formatCount(power.sites)} of ${formatCount(total)} sites`,
      title: "Sum of published IT power for sites that state a single figure. Kilowatts and watts are converted to megawatts. Campus totals covering more than one site, and sites with no single figure, are not included. This is not a national total.",
      animate: true,
      kind: "megawatts",
    });
  }
  figures.push(
    { id: "operators", value: input.operators, text: formatCount(input.operators), caption: "operators", title: "Operators of the mapped sites", animate: true, kind: "count" },
    { id: "places", value: input.places, text: formatCount(input.places), caption: "towns & cities", title: "Towns and cities with a mapped site", animate: true, kind: "count" },
  );
  if (carrierNeutral > 0) figures.push({
    id: "carrier-neutral",
    value: carrierNeutral,
    text: formatCount(carrierNeutral),
    caption: "carrier-neutral",
    title: `Sites published as carrier-neutral. ${formatCount(total - carrierNeutral)} of ${formatCount(total)} sites do not state it, so they are not counted as no.`,
    animate: true,
    kind: "count",
  });
  if (input.includeGrid) figures.push({
    id: "grid",
    value: gbGridContext.value,
    text: gbGridContext.text,
    caption: gbGridContext.caption,
    title: gbGridContext.title,
    href: gbGridContext.href,
    animate: false,
    kind: "percent",
  });
  return { regionLabel: input.countryName ? `${input.countryName} data centres` : "Data centers", figures };
}
