/** "Who owns the UK's internet": walk each site's operating company up the Companies House register of
 * persons with significant control (PSC) to the first controller that is not a UK company, and use GLEIF's
 * reported ultimate parent where the register names no controller. Everything comes from
 * src/data/insights/snapshots/ownership.json; nothing is inferred from brand names. */
import countries from "i18n-iso-countries";
import en from "i18n-iso-countries/langs/en.json";
import { formatCount } from "./header-stats";
import type { ChartRow } from "./insights";
import { LISTED_UK_COMPANIES, type ListedUkCompany } from "./listed-uk-companies";

countries.registerLocale(en);

export interface OwnershipPsc {
  kind: "corporate" | "individual" | "other";
  /** Null for individuals: their names are not stored. */
  name: string | null;
  active: boolean;
  countryRegistered: string | null;
  placeRegistered: string | null;
  legalAuthority: string | null;
  legalForm: string | null;
  registrationNumber: string | null;
  countryOfResidence: string | null;
  natureOfControl: string[];
  ukCompanyNumber: string | null;
  /** Set when the register gave no number and the company was found by its exact, unique name on the register. */
  ukCompanyNumberFrom?: "register-name";
}
export interface OwnershipCompany {
  name: string | null;
  url: string;
  pscUrl: string;
  found: boolean;
  /** Company profile from the Companies House API (absent in snapshots read from the public pages). */
  profile?: { status: string | null; statusDetail: string | null; type: string | null; jurisdiction: string | null; created: string | null; ceased: string | null; previousNames: { name: string; from: string | null; to: string | null }[] } | null;
  pscs: OwnershipPsc[];
  statements: { text: string; active: boolean }[];
  gleif: { lei: string | null; ultimateParent: { lei: string; name: string; country: string; jurisdiction: string | null; url: string } | null; exception: string | null };
}
export interface OwnershipSnapshot {
  retrieved: string;
  sources: { companiesHouse: { name: string; url: string; api?: string; licence: string; attribution: string }; gleif: { name: string; url: string; api: string; licence: string } };
  coverage: { visibleSites: number; sitesWithCompany: number; companies: number };
  sites: Record<string, { companyNumber: string; basis: "named" | "name" }>;
  companies: Record<string, OwnershipCompany>;
}

/** How the owner was found. "listed": the chain stops at a UK company listed on a regulated market (see listed-uk-companies.ts). */
export type OwnerSource = "psc-foreign" | "psc-individual" | "gleif" | "listed" | "uk-top";

export interface Owner {
  /** Display name. Individuals are grouped, never named. */
  name: string;
  country: string;
  source: OwnerSource;
  /** Companies walked, operating company first. */
  chain: string[];
  /** Link for the controller: the PSC page that names it, or the GLEIF record. */
  url: string;
}

export interface SiteOwnership {
  operatingCompany: string;
  /** One owner, or several when control is shared and they lead to different places. */
  owners: Owner[];
  /** Country bucket for charts: the owners' shared country, or "Shared control" when they differ. */
  country: string;
  basis: "named" | "name";
}

/** Bucket for a chain that stops at a UK company naming no controller (or one the register does not let us follow). */
export const NO_CONTROLLER = "UK company, no controller named";

const ukName = /^(england|wales|scotland|northern ireland|united kingdom|uk|great britain|england (?:and|&) wales)\b|^companies act(?: 2006)?$/i;
const usName = /^(united states|usa|u\.s\.a?\.?|united states of america|us law)\b|\b(delaware|nevada|california|maryland|new york|nyse)\b/i;
const bviName = /^(bvi\b|british virgin islands)/i;

/** A country name from the register's free text ("United States", "Delaware, Usa", "England And Wales",
 * or a governing law such as "Us Law", "Bvi Bc Act 2004", "Companies Act 2006"). Null when no country is named. */
export function normaliseCountry(value: string | null): string | null {
  if (!value) return null;
  const text = value.trim();
  if (!text) return null;
  if (ukName.test(text)) return "United Kingdom";
  if (usName.test(text)) return "United States";
  if (bviName.test(text)) return "British Virgin Islands";
  if (/\b(trust|deed|agreement|law|act)\b/i.test(text) && !countries.getAlpha2Code(text, "en")) return null;
  const code = countries.getAlpha2Code(text, "en") ?? countries.getAlpha2Code(text.replace(/\b\w/g, c => c.toUpperCase()).replace(/\bOf\b/g, "of").replace(/\bAnd\b/g, "and"), "en");
  if (code) return countries.getName(code, "en", { select: "official" }) === "United Kingdom of Great Britain and Northern Ireland" ? "United Kingdom" : countries.getName(code, "en") ?? text;
  return text.replace(/\b\w/g, c => c.toUpperCase()).replace(/\B\w+/g, w => w.toLowerCase());
}

export function countryFromIso(code: string | null): string | null {
  if (!code) return null;
  if (code.toUpperCase() === "GB") return "United Kingdom";
  if (code.toUpperCase() === "US") return "United States";
  return countries.getName(code.toUpperCase(), "en") ?? code;
}

const titleCase = (name: string) => name.replace(/\b([A-Z])([A-Z']*)\b/g, (_, first: string, rest: string) => first + rest.toLowerCase())
  .replace(/\b(Ltd|Llc|Plc|Inc|Bv|Gmbh|Sa|Sarl|Spa|Ag|Nv|Lp)\b/gi, word => ({ ltd: "Ltd", llc: "LLC", plc: "plc", inc: "Inc", bv: "B.V.", gmbh: "GmbH", sa: "S.A.", sarl: "S.à r.l.", spa: "S.p.A.", ag: "AG", nv: "N.V.", lp: "LP" })[word.toLowerCase()] ?? word)
  .replace(/\bUk\b/g, "UK");

/** Readable name: register pages are often capitals. Mixed-case names are kept as written. */
export function displayName(name: string): string {
  return name === name.toUpperCase() ? titleCase(name) : name;
}

/** Walk from a UK company to its controllers. Several active PSCs are each followed. A company reached by two
 * routes (A → B → D and A → C → D) is followed on both; only a loop back into the current chain stops the walk.
 * A chain that stops at a company in `listed` (no active PSC; listed on a UK regulated market, so outside the
 * PSC rules) ends there: that company is the owner, in the United Kingdom. Any other UK company with no PSC stays
 * "no controller named". */
export function resolveOwners(number: string, snapshot: OwnershipSnapshot, chain: string[] = [], listed: Readonly<Record<string, ListedUkCompany>> = LISTED_UK_COMPANIES): Owner[] {
  const company = snapshot.companies[number];
  const path = [...chain, number];
  const label = company?.name ? displayName(company.name) : number;
  const atTop = (): Owner[] => {
    const parent = company?.gleif.ultimateParent;
    if (parent) {
      const country = countryFromIso(parent.country) ?? "Unknown";
      // GLEIF names the company itself as its own ultimate parent only by omission, so any parent here is a real one.
      return [{ name: displayName(parent.name), country, source: "gleif", chain: path, url: parent.url }];
    }
    return [{ name: label, country: NO_CONTROLLER, source: "uk-top", chain: path, url: company?.pscUrl ?? `https://find-and-update.company-information.service.gov.uk/company/${number}/persons-with-significant-control` }];
  };
  if (!company || chain.includes(number)) return atTop();
  const active = company.pscs.filter(psc => psc.active);
  if (!active.length) {
    const plc = listed[number];
    if (plc) return [{ name: plc.name, country: "United Kingdom", source: "listed", chain: path, url: plc.sources[0].url }];
    return atTop();
  }
  const owners: Owner[] = [];
  for (const psc of active) {
    if (psc.kind === "individual") {
      owners.push({ name: "Individuals", country: normaliseCountry(psc.countryOfResidence) ?? "Not stated", source: "psc-individual", chain: path, url: company.pscUrl });
      continue;
    }
    if (psc.ukCompanyNumber && snapshot.companies[psc.ukCompanyNumber]) {
      owners.push(...resolveOwners(psc.ukCompanyNumber, snapshot, path, listed));
      continue;
    }
    const country = normaliseCountry(psc.countryRegistered) ?? normaliseCountry(psc.legalAuthority) ?? normaliseCountry(psc.placeRegistered) ?? "Not stated";
    if (country === "United Kingdom") {
      // A UK company the register does not let us follow (no usable number): it is the top of what can be read.
      owners.push({ name: psc.name ? displayName(psc.name) : label, country: NO_CONTROLLER, source: "uk-top", chain: path, url: company.pscUrl });
      continue;
    }
    owners.push({ name: psc.name ? displayName(psc.name) : "Not named", country, source: "psc-foreign", chain: path, url: company.pscUrl });
  }
  // The same owner reached twice (two share classes, two routes) counts once.
  // Companies are merged by name, preferring a route that names a country over one that stops with no controller.
  // Individuals are merged by place of residence.
  const unique = new Map<string, Owner>();
  for (const owner of owners) {
    const key = owner.source === "psc-individual" ? `individuals|${owner.country}` : owner.name.toLowerCase();
    const existing = unique.get(key);
    if (!existing || (existing.country === NO_CONTROLLER && owner.country !== NO_CONTROLLER)) unique.set(key, owner);
  }
  return [...unique.values()];
}

export function siteOwnership(siteId: string, snapshot: OwnershipSnapshot): SiteOwnership | null {
  const site = snapshot.sites[siteId];
  if (!site) return null;
  const owners = resolveOwners(site.companyNumber, snapshot);
  const countrySet = new Set(owners.map(owner => owner.country));
  return {
    operatingCompany: snapshot.companies[site.companyNumber]?.name ? displayName(snapshot.companies[site.companyNumber].name!) : site.companyNumber,
    owners,
    country: countrySet.size === 1 ? [...countrySet][0] : "Shared control",
    basis: site.basis,
  };
}

export interface OwnershipSite { id: string; operator: string | null; mw: number | null; name?: string; path?: string | null }

/** One traced site, for the ownership table. Individuals stay grouped as "Individuals", never named. */
export interface OwnershipSiteRow { id: string; name: string; path: string | null; operatingCompany: string; owner: string; country: string; mw: number | null }

export interface OwnershipSummary {
  visible: number;
  covered: number;
  coveredNamed: number;
  /** Sites whose owner is a UK company at the top of the register with no controller named and no GLEIF parent. */
  ukTopNoController: number;
  byCountry: { country: string; sites: number; share: number; mw: number; mwSites: number }[];
  countryRows: ChartRow[];
  mwRows: ChartRow[];
  mwSites: number;
  mwTotal: number;
  /** Every owner company (individuals excluded), most sites first. A shared-control site counts under each owner. */
  owners: { name: string; country: string; sites: number; source: OwnerSource; url: string }[];
  topOwners: { name: string; country: string; sites: number; source: OwnerSource; url: string }[];
  ownerRows: ChartRow[];
  /** Share of covered sites whose owner is outside the UK (shared control counted separately). */
  foreignShare: number;
  foreignSites: number;
  sites: OwnershipSiteRow[];
}

/** A named country other than the UK. Shared control, "Not stated" and the no-controller bucket are not counted as foreign. */
export function isForeign(country: string): boolean {
  return !["United Kingdom", "Shared control", "Not stated", NO_CONTROLLER].includes(country);
}

function withShare(rows: Omit<ChartRow, "share">[]): ChartRow[] {
  const max = Math.max(0, ...rows.map(row => row.value));
  return rows.map(row => ({ ...row, share: max > 0 ? row.value / max : 0 }));
}

const pct = (value: number) => `${new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 }).format(value * 100)}%`;

export function buildOwnership(sites: readonly OwnershipSite[], snapshot: OwnershipSnapshot, limit = 10): OwnershipSummary {
  const resolved = sites.flatMap(site => {
    const ownership = siteOwnership(site.id, snapshot);
    return ownership ? [{ site, ownership }] : [];
  });
  const byCountry = new Map<string, { sites: number; mw: number; mwSites: number }>();
  const byOwner = new Map<string, { name: string; country: string; sites: number; source: OwnerSource; url: string }>();
  let ukTop = 0;
  for (const { site, ownership } of resolved) {
    const bucket = byCountry.get(ownership.country) ?? { sites: 0, mw: 0, mwSites: 0 };
    bucket.sites += 1;
    if (site.mw !== null) { bucket.mw += site.mw; bucket.mwSites += 1; }
    byCountry.set(ownership.country, bucket);
    if (ownership.owners.length === 1 && ownership.owners[0].source === "uk-top") ukTop += 1;
    for (const owner of ownership.owners) {
      const key = `${owner.name.toLowerCase()}|${owner.country}`;
      const entry = byOwner.get(key) ?? { name: owner.name, country: owner.country, sites: 0, source: owner.source, url: owner.url };
      entry.sites += 1;
      byOwner.set(key, entry);
    }
  }
  const covered = resolved.length;
  const countryList = [...byCountry.entries()].map(([country, value]) => ({ country, ...value, share: covered ? value.sites / covered : 0 }))
    .sort((a, b) => b.sites - a.sites || a.country.localeCompare(b.country, "en-GB"));
  const mwList = countryList.filter(row => row.mwSites > 0).sort((a, b) => b.mw - a.mw || a.country.localeCompare(b.country, "en-GB"));
  const mwTotal = mwList.reduce((sum, row) => sum + row.mw, 0);
  const owners = [...byOwner.values()].filter(owner => owner.name !== "Individuals")
    .sort((a, b) => b.sites - a.sites || a.name.localeCompare(b.name, "en-GB"));
  const foreignSites = countryList.filter(row => isForeign(row.country)).reduce((sum, row) => sum + row.sites, 0);
  return {
    visible: sites.length,
    covered,
    coveredNamed: resolved.filter(r => r.ownership.basis === "named").length,
    ukTopNoController: ukTop,
    byCountry: countryList,
    countryRows: withShare(countryList.map(row => ({ label: row.country, value: row.sites, valueLabel: `${formatCount(row.sites)} · ${pct(row.share)}` }))),
    mwRows: withShare(mwList.map(row => ({ label: row.country, value: row.mw, valueLabel: `${new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 }).format(row.mw)} MW · ${pct(mwTotal ? row.mw / mwTotal : 0)}`, note: `${formatCount(row.mwSites)} ${row.mwSites === 1 ? "site" : "sites"} with a figure` }))),
    mwSites: mwList.reduce((sum, row) => sum + row.mwSites, 0),
    mwTotal,
    owners,
    topOwners: owners.slice(0, limit),
    ownerRows: withShare(owners.slice(0, limit).map(owner => ({ label: owner.name, value: owner.sites, valueLabel: formatCount(owner.sites), note: owner.country }))),
    foreignShare: covered ? foreignSites / covered : 0,
    foreignSites,
    sites: resolved.map(({ site, ownership }) => ({
      id: site.id, name: site.name ?? site.id, path: site.path ?? null,
      operatingCompany: ownership.operatingCompany,
      owner: ownership.owners.map(owner => owner.name).join(" · "),
      country: ownership.country, mw: site.mw,
    })).sort((a, b) => a.name.localeCompare(b.name, "en-GB")),
  };
}

/** The two ownership cards in "From the Atlas" on /insights: the same summary the story uses, with the long tail
 * folded into one "All other" row so a card stays short. Every traced site is in exactly one country row. */
export interface AtlasOwnershipCards {
  ownerRows: ChartRow[];
  /** Owner companies (individuals excluded). */
  ownerCount: number;
  /** Distinct operating companies the traced sites were matched to. */
  operatingCompanies: number;
  countryRows: ChartRow[];
  countryCount: number;
}

/** The first `limit` items, then one row for the rest (only when the rest is more than one item). */
function folded<T>(items: readonly T[], limit: number, row: (item: T) => Omit<ChartRow, "share">, rest: (items: T[]) => Omit<ChartRow, "share">): ChartRow[] {
  const split = items.length > limit + 1;
  return withShare([...(split ? items.slice(0, limit) : items).map(row), ...(split ? [rest(items.slice(limit))] : [])]);
}

const total = (values: number[]) => values.reduce((sum, value) => sum + value, 0);

export function atlasOwnershipCards(summary: OwnershipSummary, limit = 8): AtlasOwnershipCards {
  const ownerRows = folded(summary.owners, limit,
    owner => ({ label: owner.name, value: owner.sites, valueLabel: formatCount(owner.sites), note: owner.country }),
    rest => {
      const sites = total(rest.map(owner => owner.sites));
      return { label: "All other owners", value: sites, valueLabel: formatCount(sites), note: `${formatCount(rest.length)} owners` };
    });
  const countryRows = folded(summary.byCountry, limit,
    row => ({ label: row.country, value: row.sites, valueLabel: `${formatCount(row.sites)} · ${pct(row.share)}` }),
    rest => {
      const sites = total(rest.map(row => row.sites));
      return { label: "All other countries", value: sites, valueLabel: `${formatCount(sites)} · ${pct(summary.covered ? sites / summary.covered : 0)}`, note: rest.map(row => row.country).join(", ") };
    });
  return {
    ownerRows, ownerCount: summary.owners.length,
    operatingCompanies: new Set(summary.sites.map(site => site.operatingCompany)).size,
    countryRows, countryCount: summary.byCountry.length,
  };
}
