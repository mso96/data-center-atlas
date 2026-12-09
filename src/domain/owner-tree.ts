/** The ownership tree for one site: its operating company, then each active controller on the Companies House
 * PSC register, followed up the same way `resolveOwners` walks it. Every link comes from the snapshot
 * (src/data/insights/snapshots/ownership.json) or LISTED_UK_COMPANIES; nothing is inferred. Where the register
 * stops, the node says why (no controller named, listed plc, protected PSC, registered outside the UK). */
import { LISTED_UK_COMPANIES, type ListedUkCompany } from "./listed-uk-companies";
import { countryFromIso, displayName, normaliseCountry, type OwnershipCompany, type OwnershipPsc, type OwnershipSnapshot } from "./ownership";

export type OwnerNodeKind =
  /** UK company (or registered overseas entity) on the register, with its PSC entries read. */
  | "company"
  /** Top of the chain: a UK company listed on the LSE Main Market, outside the PSC rules. Counted as UK-owned. */
  | "listed"
  /** Top of the chain: a UK company naming no controller, with no GLEIF parent. */
  | "no-controller"
  /** Top of the chain: a company registered outside the UK, as named on the register. */
  | "foreign"
  /** Top of the chain: GLEIF's reported ultimate parent of a company that names no controller. */
  | "gleif"
  /** Individuals, grouped and never named. */
  | "individuals"
  /** A PSC whose details Companies House withholds. */
  | "protected"
  /** A UK company named as a PSC without a number the register lets us follow. */
  | "unfollowed";

export interface OwnerNode {
  name: string;
  /** Null when the register names no country. */
  country: string | null;
  /** UK company number (Companies House), where one exists. */
  companyNumber: string | null;
  kind: OwnerNodeKind;
  /** How this node controls the company below it, in short words ("75% or more of shares"). Empty for the operating company. */
  control: string[];
  /** Plain-language labels for the reader ("Registered overseas entity", "Listed on the LSE Main Market"). */
  notes: string[];
  url: string | null;
  /** Controllers of this node. Two or more is shared control. */
  controllers: OwnerNode[];
  /** A company reached a second time by another route: its controllers are shown at its first appearance. */
  seeAbove?: boolean;
}

export interface OwnerTree {
  root: OwnerNode;
  /** True when the chain ends at more than one owner. */
  shared: boolean;
  /** Companies from the operating company to the deepest top, counting both ends. */
  depth: number;
  /** Tops of the tree (nodes with no controllers), first-seen order, one per name. */
  tops: OwnerNode[];
}

const register = (number: string) => `https://find-and-update.company-information.service.gov.uk/company/${number}`;

const bands: [RegExp, string][] = [
  [/75% or more/i, "75% or more"],
  [/more than 50% but less than 75%/i, "50–75%"],
  [/more than 25% but not more than 50%/i, "25–50%"],
  [/more than 25%/i, "more than 25%"],
];

/** Short wording for one PSC nature-of-control line. Unrecognised lines are kept as written. */
export function shortControl(line: string): string {
  const band = bands.find(([pattern]) => pattern.test(line))?.[1];
  const how = /as (?:a )?(?:member of a firm|firm)/i.test(line) ? " (as a firm)" : /as (?:a )?trust/i.test(line) ? " (as a trust)" : "";
  if (/^ownership of shares/i.test(line) && band) return `${band} of shares${how}`;
  if (/^ownership of voting rights/i.test(line) && band) return `${band} of votes${how}`;
  if (/^right to surplus assets/i.test(line) && band) return `${band} of surplus assets${how}`;
  if (/appoint or remove (?:the )?(?:majority of the board of )?directors/i.test(line)) return `Appoints directors${how}`;
  if (/appoint or remove (?:the )?members/i.test(line)) return `Appoints members${how}`;
  if (/significant influence or control/i.test(line)) return `Significant influence or control${how}`;
  return line;
}

function controlOf(psc: OwnershipPsc): string[] {
  return [...new Set(psc.natureOfControl.map(shortControl))];
}

function companyNotes(number: string, company: OwnershipCompany): string[] {
  return company.profile?.type === "registered-overseas-entity" || number.startsWith("OE")
    ? ["Registered overseas entity: an entity formed outside the UK that owns UK land, on the Companies House Register of Overseas Entities"]
    : [];
}

function companyCountry(number: string, company: OwnershipCompany): string | null {
  // An overseas entity's own country is not in the snapshot; a UK-registered company is in the UK.
  if (company.profile?.type === "registered-overseas-entity" || number.startsWith("OE")) return null;
  return "United Kingdom";
}

function noControllerNote(company: OwnershipCompany): string {
  const statement = company.statements.find(s => s.active && /no registrable person|not yet completed/i.test(s.text));
  return statement ? `No controller named. The company's statement: "${statement.text}"` : "No controller named on the register";
}

function walk(number: string, snapshot: OwnershipSnapshot, listed: Readonly<Record<string, ListedUkCompany>>, path: string[], control: string[]): OwnerNode {
  const company = snapshot.companies[number];
  if (!company) {
    return { name: number, country: null, companyNumber: number, kind: "no-controller", control, notes: ["Not in the ownership snapshot"], url: register(number), controllers: [] };
  }
  const name = company.name ? displayName(company.name) : number;
  const base = { name, country: companyCountry(number, company), companyNumber: number, control, url: company.pscUrl, notes: companyNotes(number, company) };
  if (path.includes(number)) return { ...base, kind: "company", notes: [...base.notes, "Already shown further down this chain"], controllers: [] };
  const active = company.pscs.filter(psc => psc.active);
  if (!active.length) {
    const plc = listed[number];
    if (plc) return { ...base, name: plc.name, kind: "listed", url: plc.sources[0].url,
      notes: [...base.notes, `Listed on the ${plc.market} (${plc.ticker}): outside the PSC rules, counted as UK-owned`], controllers: [] };
    const parent = company.gleif.ultimateParent;
    const notes = [...base.notes, noControllerNote(company)];
    if (parent) return { ...base, kind: "company", notes, controllers: [{
      name: displayName(parent.name), country: countryFromIso(parent.country), companyNumber: null, kind: "gleif", control: [],
      notes: ["Ultimate parent reported to GLEIF (LEI register). Any companies in between are not recorded here"], url: parent.url, controllers: [],
    }] };
    return { ...base, kind: "no-controller", notes, controllers: [] };
  }
  const next = [...path, number];
  const controllers: OwnerNode[] = [];
  for (const psc of active) {
    const pscControl = controlOf(psc);
    if (psc.kind === "individual") {
      controllers.push({ name: "Individuals", country: normaliseCountry(psc.countryOfResidence), companyNumber: null, kind: "individuals", control: pscControl,
        notes: ["Private individuals: this atlas does not store or show their names"], url: company.pscUrl, controllers: [] });
    } else if (psc.kind === "other") {
      controllers.push({ name: psc.name ?? "Protected person with significant control", country: null, companyNumber: null, kind: "protected", control: pscControl,
        notes: ["Protected PSC: Companies House withholds this controller's details"], url: company.pscUrl, controllers: [] });
    } else if (psc.ukCompanyNumber && snapshot.companies[psc.ukCompanyNumber]) {
      controllers.push(walk(psc.ukCompanyNumber, snapshot, listed, next, pscControl));
    } else {
      const country = normaliseCountry(psc.countryRegistered) ?? normaliseCountry(psc.legalAuthority) ?? normaliseCountry(psc.placeRegistered);
      const pscName = psc.name ? displayName(psc.name) : "Not named";
      if (country === "United Kingdom") {
        controllers.push({ name: pscName, country, companyNumber: null, kind: "unfollowed", control: pscControl,
          notes: ["UK company named without a company number the register lets us follow"], url: company.pscUrl, controllers: [] });
      } else {
        controllers.push({ name: pscName, country, companyNumber: null, kind: "foreign", control: pscControl,
          notes: [country ? "Registered outside the UK: the UK register goes no further" : "Registered outside the UK register; no country stated"], url: company.pscUrl, controllers: [] });
      }
    }
  }
  return { ...base, kind: "company", controllers: merge(controllers) };
}

/** The same controller named twice (two share classes, or individuals in one country) is shown once, with both controls. */
function merge(nodes: OwnerNode[]): OwnerNode[] {
  const unique = new Map<string, OwnerNode>();
  for (const node of nodes) {
    const key = node.kind === "individuals" ? `individuals|${node.country}` : node.companyNumber ?? `${node.kind}|${node.name.toLowerCase()}`;
    const existing = unique.get(key);
    if (existing) existing.control = [...new Set([...existing.control, ...node.control])];
    else unique.set(key, node);
  }
  return [...unique.values()];
}

function tops(node: OwnerNode): OwnerNode[] {
  return node.controllers.length ? node.controllers.flatMap(tops) : [node];
}

function depth(node: OwnerNode): number {
  return 1 + Math.max(0, ...node.controllers.map(depth));
}

/** Show each company's controllers once: a company reached again by another route (A → B → D and A → C → D)
 * keeps its card, marked "see above", without repeating everything above it. Depth-first, in register order. */
function pruneRepeats(node: OwnerNode, shown = new Set<string>()): OwnerNode {
  if (node.companyNumber && node.controllers.length) {
    if (shown.has(node.companyNumber)) return { ...node, controllers: [], seeAbove: true, notes: [...node.notes, "Also reached by another route: its owners are shown above"] };
    shown.add(node.companyNumber);
  }
  return { ...node, controllers: node.controllers.map(child => pruneRepeats(child, shown)) };
}

/** The tree from a UK company number. */
export function buildOwnerTree(companyNumber: string, snapshot: OwnershipSnapshot, listed: Readonly<Record<string, ListedUkCompany>> = LISTED_UK_COMPANIES): OwnerTree {
  const full = walk(companyNumber, snapshot, listed, [], []);
  const seen = new Set<string>();
  const unique = tops(full).filter(node => {
    const key = node.kind === "individuals" ? `individuals|${node.country}` : node.name.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { root: pruneRepeats(full), shared: unique.length > 1, depth: depth(full), tops: unique };
}

/** Distinct companies between the operating company and the owners (each counted once, however many routes reach it). */
export function intermediateCount(tree: OwnerTree): number {
  const numbers = new Set<string>();
  const visit = (node: OwnerNode) => {
    if (node !== tree.root && node.companyNumber && (node.controllers.length || node.seeAbove)) numbers.add(node.companyNumber);
    node.controllers.forEach(visit);
  };
  visit(tree.root);
  return numbers.size;
}

/** The tree for a site, or null when the site has no operating company in the snapshot. */
export function siteOwnerTree(siteId: string, snapshot: OwnershipSnapshot, listed: Readonly<Record<string, ListedUkCompany>> = LISTED_UK_COMPANIES): (OwnerTree & { basis: "named" | "name" }) | null {
  const site = snapshot.sites[siteId];
  return site ? { ...buildOwnerTree(site.companyNumber, snapshot, listed), basis: site.basis } : null;
}

/** Is this node where the readable chain ends, and why: for labels on the page and the share card. */
export function topLabel(node: OwnerNode): string {
  switch (node.kind) {
    case "listed": return "Listed UK plc · counted as UK-owned";
    case "no-controller": return "No controller named";
    case "foreign": return node.country ? "Registered outside the UK" : "Outside the UK · no country stated";
    case "gleif": return "Ultimate parent (GLEIF)";
    case "individuals": return "Names not shown";
    case "protected": return "Protected PSC · details withheld";
    case "unfollowed": return "UK company · not followed further";
    default: return node.controllers.length || node.seeAbove ? "" : "Top of the chain";
  }
}

/** One line naming the tops: "Golden Zuul, LLC (United States) and UBS Group AG (Switzerland): shared control". */
export function ownerTreeSummary(tree: OwnerTree): string {
  const names = tree.tops.map(node => `${node.name}${node.country ? ` (${node.country})` : ""}`);
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
  return `${list}${tree.shared ? ": shared control" : ""}`;
}

/** Path of the static share card for an operating company (rendered by scripts/owner-tree-og-images.mts). */
export function ownerTreeImagePath(companyNumber: string): string {
  return `/og/owners/${companyNumber.toLowerCase()}.png`;
}
