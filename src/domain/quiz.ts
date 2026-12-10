/** "How foreign is your internet?": the services a reader picks, the hosting providers public sources link them to
 * (src/data/quiz/services.json, a copy of research/services.json), and who owns those providers' UK sites in the Atlas.
 * Ownership is not classified here: each site goes through siteOwnership() in ownership.ts, the same classification
 * as the "Who owns the UK's internet" story. The claim stops at the provider: "runs on AWS; AWS operates N UK sites in
 * the Atlas", never "your data is in building X". */
import { isForeign, NO_CONTROLLER, siteOwnership, type OwnershipSnapshot } from "./ownership";

export type QuizConfidence = "high" | "medium" | "low";
export const quizCategories = ["streaming", "banking", "retail", "government", "social", "messaging"] as const;
export type QuizCategory = (typeof quizCategories)[number];
export const categoryLabels: Record<QuizCategory, string> = {
  streaming: "Streaming", banking: "Banking", retail: "Shopping", government: "Government", social: "Social", messaging: "Messaging",
};

export interface QuizSource { url: string; note: string }
export interface QuizHosting { provider: string; confidence: QuizConfidence; claim: string; sources: QuizSource[] }
export interface QuizService { id: string; name: string; category: QuizCategory; confidence: QuizConfidence; hosting: QuizHosting[]; note: string }
export interface QuizProviderSite { id: string; name: string; path: string; status: string | null }
export interface QuizProvider { name: string; kind: "cloud" | "own-data-centres"; atlasOperators: string[]; footprint: QuizSource[]; sites: QuizProviderSite[]; note: string }
export interface QuizData {
  title: string;
  retrieved: string;
  method: string[];
  confidence: Record<QuizConfidence, string>;
  providers: Record<string, QuizProvider>;
  services: QuizService[];
}

/** A provider whose Atlas sites are all missing from the ownership snapshot. */
export const NOT_TRACED = "Owner not traced";
/** A provider with no site in the Atlas (its data centres are outside the UK, or unnamed). */
export const NO_UK_SITE = "No UK site in the Atlas";

/** The headline groups. "uk" and "foreign" follow isForeign(); the rest are kept apart, as in the ownership story. */
export type OwnershipClass = "foreign" | "uk" | "no-controller" | "shared" | "not-stated" | "not-traced" | "no-uk-site";
export const classOrder: readonly OwnershipClass[] = ["foreign", "uk", "no-controller", "shared", "not-stated", "not-traced", "no-uk-site"];
export const classLabels: Record<OwnershipClass, string> = {
  foreign: "Foreign-owned", uk: "UK-owned", "no-controller": NO_CONTROLLER, shared: "Shared control",
  "not-stated": "Owner's country not stated", "not-traced": NOT_TRACED, "no-uk-site": NO_UK_SITE,
};

export function ownershipClass(country: string): OwnershipClass {
  if (country === NO_UK_SITE) return "no-uk-site";
  if (country === NOT_TRACED) return "not-traced";
  if (country === "United Kingdom") return "uk";
  if (country === NO_CONTROLLER) return "no-controller";
  if (country === "Shared control") return "shared";
  if (country === "Not stated") return "not-stated";
  return isForeign(country) ? "foreign" : "not-stated";
}

/** One slice of a provider: an owner and the country bucket of the site it owns, with its share of the provider (slices sum to 1). */
export interface ProviderPart { owner: string; ownerCountry: string; ownerUrl: string | null; country: string; weight: number }
export interface ProviderOwnership {
  id: string;
  name: string;
  sites: QuizProviderSite[];
  tracedSites: number;
  operatingCompanies: string[];
  parts: ProviderPart[];
}

/** Who owns a provider's Atlas sites. Each traced site counts equally; a site under shared control splits between its
 * owners, but its country bucket stays "Shared control" (siteOwnership's own bucket). Untraced sites are left out
 * when at least one site is traced. */
export function providerOwnership(id: string, provider: QuizProvider, snapshot: OwnershipSnapshot): ProviderOwnership {
  const traced = provider.sites.flatMap(site => { const o = siteOwnership(site.id, snapshot); return o ? [o] : []; });
  const base = { id, name: provider.name, sites: provider.sites, tracedSites: traced.length, operatingCompanies: [...new Set(traced.map(o => o.operatingCompany))] };
  if (!provider.sites.length) return { ...base, parts: [{ owner: NO_UK_SITE, ownerCountry: NO_UK_SITE, ownerUrl: null, country: NO_UK_SITE, weight: 1 }] };
  if (!traced.length) return { ...base, parts: [{ owner: NOT_TRACED, ownerCountry: NOT_TRACED, ownerUrl: null, country: NOT_TRACED, weight: 1 }] };
  const parts = new Map<string, ProviderPart>();
  for (const site of traced) {
    for (const owner of site.owners) {
      const key = `${owner.name.toLowerCase()}|${owner.country}|${site.country}`;
      const part = parts.get(key) ?? { owner: owner.name, ownerCountry: owner.country, ownerUrl: owner.url, country: site.country, weight: 0 };
      part.weight += 1 / traced.length / site.owners.length;
      parts.set(key, part);
    }
  }
  return { ...base, parts: [...parts.values()].sort((a, b) => b.weight - a.weight || a.owner.localeCompare(b.owner, "en-GB")) };
}

export function quizProviders(data: QuizData, snapshot: OwnershipSnapshot): Record<string, ProviderOwnership> {
  return Object.fromEntries(Object.entries(data.providers).map(([id, provider]) => [id, providerOwnership(id, provider, snapshot)]));
}

/** A link counts towards the shares unless it is low confidence and low links are switched off. */
export const linkCounts = (hosting: QuizHosting, includeLow: boolean) => includeLow || hosting.confidence !== "low";

export interface QuizShare { weight: number; share: number }
export interface QuizResult {
  selected: QuizService[];
  /** Selected services with at least one counted link: the denominator. */
  counted: QuizService[];
  /** Selected services whose every link is low confidence (only when low links are off). */
  uncounted: QuizService[];
  classes: ({ class: OwnershipClass; label: string } & QuizShare)[];
  foreignShare: number;
  ukShare: number;
  byOwner: ({ name: string; country: string; services: string[] } & QuizShare)[];
  byCountry: ({ country: string; class: OwnershipClass } & QuizShare)[];
  /** Counted providers, with the services that reach them. */
  providers: { id: string; name: string; services: string[] }[];
}

/** Each counted service weighs 1, split equally across its counted hosting links; each link passes its weight to the
 * provider's owners (providerOwnership's parts). Shares are of the counted services, so they sum to 1. */
export function scoreQuiz(data: QuizData, providers: Readonly<Record<string, ProviderOwnership>>, selectedIds: readonly string[], includeLow = false): QuizResult {
  const wanted = new Set(selectedIds);
  const selected = data.services.filter(service => wanted.has(service.id));
  const counted: QuizService[] = [], uncounted: QuizService[] = [];
  const classes = new Map<OwnershipClass, number>();
  const byOwner = new Map<string, { name: string; country: string; weight: number; services: Set<string> }>();
  const byCountry = new Map<string, number>();
  const byProvider = new Map<string, Set<string>>();
  for (const service of selected) {
    const links = service.hosting.filter(link => linkCounts(link, includeLow) && providers[link.provider]);
    if (!links.length) { uncounted.push(service); continue; }
    counted.push(service);
    for (const link of links) {
      byProvider.set(link.provider, (byProvider.get(link.provider) ?? new Set()).add(service.name));
      for (const part of providers[link.provider].parts) {
        const weight = part.weight / links.length;
        const cls = ownershipClass(part.country);
        classes.set(cls, (classes.get(cls) ?? 0) + weight);
        byCountry.set(part.country, (byCountry.get(part.country) ?? 0) + weight);
        const key = `${part.owner.toLowerCase()}|${part.ownerCountry}`;
        const owner = byOwner.get(key) ?? { name: part.owner, country: part.ownerCountry, weight: 0, services: new Set<string>() };
        owner.weight += weight;
        owner.services.add(service.name);
        byOwner.set(key, owner);
      }
    }
  }
  const total = counted.length;
  const share = (weight: number) => total ? weight / total : 0;
  const byWeight = <T extends { weight: number }>(key: (item: T) => string) => (a: T, b: T) => b.weight - a.weight || key(a).localeCompare(key(b), "en-GB");
  return {
    selected, counted, uncounted,
    classes: classOrder.filter(cls => classes.has(cls)).map(cls => ({ class: cls, label: classLabels[cls], weight: classes.get(cls)!, share: share(classes.get(cls)!) })),
    foreignShare: share(classes.get("foreign") ?? 0),
    ukShare: share(classes.get("uk") ?? 0),
    byOwner: [...byOwner.values()].map(owner => ({ name: owner.name, country: owner.country, weight: owner.weight, share: share(owner.weight), services: [...owner.services] }))
      .sort(byWeight(owner => owner.name)),
    byCountry: [...byCountry.entries()].map(([country, weight]) => ({ country, class: ownershipClass(country), weight, share: share(weight) }))
      .sort(byWeight(row => row.country)),
    providers: [...byProvider.entries()].map(([id, services]) => ({ id, name: providers[id].name, services: [...services] })),
  };
}

/** Selected ids from the `s` query parameter ("netflix,monzo", or repeated): known ids only, in the data's order, once each. */
export function parseSelection(value: string | string[] | undefined | null, services: readonly Pick<QuizService, "id">[]): string[] {
  const raw = (Array.isArray(value) ? value : [value ?? ""]).flatMap(part => part.split(",")).map(id => id.trim().toLowerCase()).filter(Boolean);
  const wanted = new Set(raw);
  return services.filter(service => wanted.has(service.id)).map(service => service.id);
}

export const parseIncludeLow = (value: string | string[] | undefined | null) => (Array.isArray(value) ? value[0] : value) === "1";

/** The query string for a selection ("s=netflix,monzo&low=1"), empty for no selection. Ids keep the data's order. */
export function selectionQuery(ids: readonly string[], services: readonly Pick<QuizService, "id">[], includeLow = false): string {
  const known = parseSelection(ids.join(","), services);
  const parts = [...(known.length ? [`s=${known.map(encodeURIComponent).join(",")}`] : []), ...(includeLow ? ["low=1"] : [])];
  return parts.join("&");
}

export const quizPath = (ids: readonly string[], services: readonly Pick<QuizService, "id">[], includeLow = false) => {
  const query = selectionQuery(ids, services, includeLow);
  return query ? `/quiz?${query}` : "/quiz";
};

export const formatShare = (share: number) => `${Math.round(share * 100)}%`;

/** The one-line result used in share text and the page description. */
export function resultSentence(result: QuizResult): string {
  if (!result.counted.length) return "Pick the online services you use and see who owns the UK data centres behind them.";
  const n = result.counted.length;
  return `${formatShare(result.foreignShare)} of my ${n} online ${n === 1 ? "service runs" : "services run"} on providers whose UK data centres are foreign-owned; ${formatShare(result.ukShare)} UK-owned.`;
}
