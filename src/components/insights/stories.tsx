import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";
import { BarList } from "@/components/insights/charts";
import { Methodology } from "@/components/insights/story-page";
import type { Stories } from "@/data/stories";
import { comparisonFactors as factors, ownershipSnapshot } from "@/data/stories";
import { networkSnapshot } from "@/data/energy";
import { formatCount } from "@/domain/header-stats";
import type { BarRow } from "@/components/insights/charts";
import type { GridColumn, GridRow } from "@/components/insights/grid-types";
import { AreasExplorer, HomesExplorer, OwnershipExplorer } from "@/components/insights/story-explorers";
import { localAuthorityRows } from "@/domain/energy";
import { basisLabel, roundHomes } from "@/domain/homes";
import { isForeign, NO_CONTROLLER } from "@/domain/ownership";
import { LISTED_UK_COMPANIES, PSC_EXEMPTION_URL } from "@/domain/listed-uk-companies";

/** Listed UK plcs that end a traced chain, by name, for the ownership methodology. */
const listedPlcs = Object.values(LISTED_UK_COMPANIES).sort((a, b) => a.name.localeCompare(b.name, "en-GB"));

export const storyPaths = { queue: "/insights/ai-power", homes: "/insights/homes", ownership: "/insights/who-owns-uk-internet" } as const;

const formatDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const external = (href: string, label: string) => <a href={href} target="_blank" rel="noreferrer">{label}<ArrowUpRight size={12} aria-hidden="true" /></a>;
const one = (value: number) => new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1, minimumFractionDigits: 1 }).format(value);
const whole = (value: number) => new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 }).format(value);
const pct = (value: number) => `${whole(value * 100)}%`;
/** 25,912,345 → "25.9 million"; below a million, rounded homes. */
export function homesWords(homes: number): string {
  return homes >= 1e6 ? `${one(homes / 1e6)} million` : formatCount(roundHomes(homes));
}

/** Titles and share descriptions, with the headline numbers, for metadata and OG cards. */
export function storyCopy(stories: Stories) {
  const q = stories.queue, h = stories.homes, o = stories.ownership;
  return {
    queue: {
      title: "The AI power queue",
      description: `UK Power Networks has agreed ${whole(q.knownDataCentres.pipelineMva)} MVA of new data-centre connections, ${q.knownDataCentres.ratio !== null ? `${one(q.knownDataCentres.ratio)} times` : "more than"} the ${whole(q.knownDataCentres.operationalMva)} MVA connected today: up to ${pct(q.headline.peakShare)} of UK winter peak demand, or ${one(q.headline.stations)} Hinkley Point Cs. Every figure sourced.`,
    },
    homes: {
      title: "How many homes? UK data centres in household electricity",
      description: `The ${formatCount(h.covered)} UK data centres that publish a power figure could use as much electricity as up to ${homesWords(h.totalHomes)} homes (Ofgem typical home, ${formatCount(factors.home.kwhPerYear)} kWh a year). Top 20 ranked, each with its source.`,
    },
    ownership: {
      title: "Who owns the UK’s internet?",
      description: `At least ${pct(o.foreignShare)} of ${formatCount(o.covered)} UK data centres traced through Companies House answer to an owner registered outside the UK. By country, by megawatts, and the top owners.`,
    },
  };
}

/** One card per story for /insights: the big number and one plain sentence. */
export function storyTeasers(stories: Stories) {
  const q = stories.queue, h = stories.homes, o = stories.ownership;
  return [
    { path: storyPaths.queue, eyebrow: "The AI power queue", figure: q.knownDataCentres.ratio !== null ? `${one(q.knownDataCentres.ratio)}×` : `${whole(q.knownDataCentres.pipelineMva)} MVA`,
      sentence: "Data centres waiting to connect to the grid in London and the East need this many times the power of the ones already running." },
    { path: storyPaths.homes, eyebrow: "How many homes?", figure: homesWords(h.totalHomes),
      sentence: `The ${formatCount(h.covered)} UK data centres that publish their power could use as much electricity as up to this many homes.` },
    { path: storyPaths.ownership, eyebrow: "Who owns the UK’s internet?", figure: pct(o.foreignShare),
      sentence: "Share of the UK data centres we could trace that are controlled by an owner outside the UK. At least." },
  ];
}

/** The homes leaderboard's other view: the 20 largest published power figures, in MW (an MVA supply read as at most that many MW). */
export function homesMwRows(stories: Stories, limit = 20): BarRow[] {
  const sites = stories.homes.ranked.filter(site => site.power.mw !== null)
    .sort((a, b) => b.power.mw! - a.power.mw! || a.name.localeCompare(b.name, "en-GB")).slice(0, limit);
  const max = Math.max(0, ...sites.map(site => site.power.mw!));
  return sites.map(site => ({
    label: site.name, value: site.power.mw!, share: max > 0 ? site.power.mw! / max : 0,
    valueLabel: `${new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 }).format(site.power.mw!)} MW`,
    note: `${basisLabel[site.power.basis]}: ${site.power.published}`, href: site.path,
  }));
}

/** Table rows and columns for each story, built on the server and handed to the client grid. */
export function storyTables(stories: Stories) {
  const homes: GridRow[] = stories.homes.ranked.map((site, index) => ({
    rank: index + 1, name: site.name, path: site.path, operator: site.operator,
    homes: roundHomes(site.power.homes), homesPrefix: site.power.ceiling ? "up to " : "",
    mw: site.power.mw, basis: basisLabel[site.power.basis], published: site.power.published,
  }));
  // Each traced site links straight to its owner tree on the site page.
  const ownership: GridRow[] = stories.ownership.sites.map(site => ({ ...site, path: site.path ? `${site.path}#ownership` : null }));
  const areas: GridRow[] = networkSnapshot.dataCentresByLocalAuthority.map(row => ({
    area: row.localAuthority, county: row.county, operational: row.operationalMva, pipeline: row.pipelineMva,
  }));
  return { homes, ownership, areas };
}

export const tableColumns = {
  homes: [
    { field: "rank", header: "#", format: "count", flex: 0.5, minWidth: 64 },
    { field: "name", header: "Data centre", linkField: "path", flex: 2.4, minWidth: 190 },
    { field: "operator", header: "Operator", minWidth: 140 },
    { field: "homes", header: "Homes", format: "count", prefixField: "homesPrefix", minWidth: 130 },
    { field: "mw", header: "MW", format: "decimal", minWidth: 90 },
    { field: "basis", header: "Based on", minWidth: 140 },
    { field: "published", header: "Published figure", minWidth: 150 },
  ],
  ownership: [
    { field: "name", header: "Data centre", linkField: "path", flex: 2.4, minWidth: 190 },
    { field: "operatingCompany", header: "Operating company", minWidth: 180 },
    { field: "owner", header: "Ultimate owner", minWidth: 180 },
    { field: "country", header: "Owner’s country", minWidth: 150 },
    { field: "mw", header: "MW", format: "decimal", minWidth: 90 },
  ],
  areas: [
    { field: "area", header: "Council area", flex: 2, minWidth: 170 },
    { field: "county", header: "County", minWidth: 140 },
    { field: "operational", header: "Connected today (MVA)", format: "count", minWidth: 150 },
    { field: "pipeline", header: "Waiting to connect (MVA)", format: "count", minWidth: 160 },
  ],
} satisfies Record<string, GridColumn[]>;

/** The story body: headline, big number, one-sentence explanation, then charts and tables. */
function Story({ id, eyebrow, headline, figure, figureNote, children }: {
  id: string; eyebrow: string; headline: string; figure: string; figureNote: ReactNode; children: ReactNode;
}) {
  return <section className="story story-standalone" aria-labelledby={`${id}-heading`} id={id}>
    <p className="eyebrow">{eyebrow}</p>
    <h1 id={`${id}-heading`} className="story-headline">{headline}</h1>
    <div className="story-figure-row">
      <p className="story-figure">{figure}</p>
      <p className="story-figure-note">{figureNote}</p>
    </div>
    {children}
  </section>;
}

function FactorList({ items }: { items: ("home" | "peak" | "station")[] }) {
  return <ul className="story-factors">
    {items.includes("home") && <li><strong>{formatCount(factors.home.kwhPerYear)} kWh a year</strong> for a typical home: {factors.home.label}. {external(factors.home.url, factors.home.source)}, published {formatDate(factors.home.published)}, in use from {formatDate(factors.home.inForceFrom)}. {factors.home.licence}.</li>}
    {items.includes("peak") && <li><strong>{whole(factors.ukPeak.mw)} MW</strong> UK winter peak demand, {factors.ukPeak.year}: “{factors.ukPeak.quote}” {external(factors.ukPeak.url, factors.ukPeak.source)}, published {formatDate(factors.ukPeak.published)}. {factors.ukPeak.licence}.</li>}
    {items.includes("station") && <li><strong>{whole(factors.powerStation.mw)} MW</strong> for {factors.powerStation.name}: “{factors.powerStation.quote}” {external(factors.powerStation.url, factors.powerStation.source)}, last updated {formatDate(factors.powerStation.updated ?? factors.powerStation.published)}. {factors.powerStation.licence}.</li>}
    <li>A year is {formatCount(factors.hoursPerYear)} hours (365 × 24). Factors retrieved {formatDate(factors.retrieved)}.</li>
  </ul>;
}

/** Plain-English definitions shown first in the collapsed section. */
function Glossary({ terms }: { terms: [string, ReactNode][] }) {
  return <dl className="methodology-terms">{terms.map(([term, meaning]) => <div key={term}><dt>{term}</dt><dd>{meaning}</dd></div>)}</dl>;
}

const terms = {
  mva: ["MVA", "Megavolt-amperes: how grid companies size a connection. 1 MVA delivers at most 1 MW (megawatt) of power."] as [string, ReactNode],
  mw: ["MW", `Megawatt: a million watts. One MW running all year is the electricity of ${formatCount(factors.hoursPerYear * 1000 / factors.home.kwhPerYear)} typical homes.`] as [string, ReactNode],
  ukpn: ["UK Power Networks", "The company that runs the local electricity grid in London, the South East and the East of England."] as [string, ReactNode],
};

export function AiPowerStory({ stories }: { stories: Stories }) {
  const q = stories.queue;
  const ratio = q.knownDataCentres.ratio;
  const la = networkSnapshot.sources.dataCentresByLocalAuthority, ld = networkSnapshot.sources.largeDemand;
  return <>
    <Story id="ai-power" eyebrow="THE AI POWER QUEUE"
      headline={ratio !== null ? `Data centres waiting to plug in to the grid in London and the East need ${one(ratio)} times the power of the ones already running` : "Data centres are queuing for the grid in London and the East"}
      figure={`${whole(q.knownDataCentres.pipelineMva)} MVA`}
      figureNote={<>of grid connections promised to new data centres in London, the South East and the East of England, but not switched on yet. The data centres already connected there have {whole(q.knownDataCentres.operationalMva)} MVA.</>}>
      <div className="insight-stats">
        <div><strong>up to {homesWords(q.headline.homes)}</strong><span>homes’ worth of electricity in a year, if it all ran flat out</span></div>
        <div><strong>up to {pct(q.headline.peakShare)}</strong><span>of everything the UK used at its busiest moment in winter {factors.ukPeak.year}</span></div>
        <div><strong>{one(q.headline.stations)}×</strong><span>the output of {factors.powerStation.name}, the new nuclear power station</span></div>
      </div>
      <h2 className="story-subhead">The queue, with a power station for scale</h2>
      <BarList rows={q.rows} label="Data-centre and large-demand capacity in the UK Power Networks area, with Hinkley Point C for scale" />
      <p className="insight-callout">On our map, {formatCount(q.atlas.planned)} sites are planned and {formatCount(q.atlas.building)} are being built. {q.atlas.withFigure.length > 0
        ? <>{formatCount(q.atlas.withFigure.length)} of them say how much power they will use, {whole(q.atlas.mw)} MW in total: {q.atlas.withFigure.map((site, index) => <span key={site.id}>{index > 0 ? ", " : ""}{site.path ? <Link href={site.path}>{site.name}</Link> : site.name} ({site.published})</span>)}.</>
        : "None of them says how much power it will use."}</p>
      <h2 className="story-subhead">Where the queue is</h2>
      <AreasExplorer waitingRows={localAuthorityRows(networkSnapshot, "pipelineMva", 10)} connectedRows={localAuthorityRows(networkSnapshot, "operationalMva", 10)}
        rows={storyTables(stories).areas} columns={tableColumns.areas} />
    </Story>
    <Methodology dataset="ukpn-local-authorities">
      <Glossary terms={[terms.mva, terms.ukpn, ["Pipeline", "A connection the customer has accepted an offer for, but which is not connected yet."]]} />
      <p>The big number is UK Power Networks’ own data-centre table: every local authority’s pipeline capacity added up, and the same for operational capacity. It covers UKPN’s area only (London, the South East and the East of England), so it is not a UK total. UKPN aggregates it so no single site can be identified.</p>
      <p>UKPN’s Large Demand List is different: every committed project of 5 MVA or more, of any kind. It holds {formatCount(q.allLargeDemand.projects)} projects ({whole(q.allLargeDemand.mva)} MVA, up to {pct(q.allDemand.peakShare)} of the UK winter peak). It is anonymised and has no data-centre flag, so it is shown as “all large demand”, not as data centres. Some are data centres; the list does not say which.</p>
      <p>The comparisons treat 1 MVA as at most 1 MW (real power can’t exceed apparent power) and assume the capacity runs flat out all year, so they are ceilings, not forecasts: homes = MW × 1,000 × {formatCount(factors.hoursPerYear)} ÷ {formatCount(factors.home.kwhPerYear)} kWh; peak share = MW ÷ {whole(factors.ukPeak.mw)} MW; power stations = MW ÷ {whole(factors.powerStation.mw)} MW.</p>
      <p>Map sites: a planned or under-construction site counts when its reviewed profile publishes one IT or site power figure. The rest publish a range, a campus total, or nothing.</p>
      <FactorList items={["home", "peak", "station"]} />
      <p className="story-credit">{external(la.url, `UK Power Networks, ${la.title}`)}, updated {formatDate(la.modified)}; {external(ld.url, `UK Power Networks, ${ld.title}`)}, updated {formatDate(ld.modified)}. Contains data from UK Power Networks, CC BY 4.0, retrieved {formatDate(networkSnapshot.retrieved)}.</p>
    </Methodology>
  </>;
}

export function HomesStory({ stories }: { stories: Stories }) {
  const h = stories.homes;
  const leader = h.top[0];
  return <>
    <Story id="homes" eyebrow="HOW MANY HOMES?"
      headline={`The ${formatCount(h.covered)} UK data centres that publish their power could use as much electricity as up to ${homesWords(h.totalHomes)} homes`}
      figure={homesWords(h.totalHomes)}
      figureNote={<>homes at most, if every one of these sites ran flat out all year. Only {formatCount(h.covered)} of the {formatCount(h.visible)} sites on the map publish a figure, so this is not a UK total.{leader ? <> The biggest, {leader.name}, matches up to {homesWords(leader.power.homes)} homes on its own.</> : null}</>}>
      <h2 className="story-subhead">The {formatCount(h.top.length)} biggest</h2>
      <HomesExplorer homesRows={h.rows.map((row, index) => ({ ...row, href: h.top[index]?.path ?? null }))} mwRows={homesMwRows(stories)}
        rows={storyTables(stories).homes} columns={tableColumns.homes} />
    </Story>
    <Methodology dataset="facilities">
      <Glossary terms={[terms.mw, ["IT power", "The power for the computers alone. Site power adds cooling and lighting."], ["Display energy certificate", "A public certificate showing a building’s metered electricity use for a year."]]} />
      <p>Each site gets one figure, from its own reviewed facts, in this order: published IT power in MW; published site power in MW; a single grid-supply figure in MVA, read as at most that many MW; or metered electricity on a display energy certificate. A range, two different figures, a per-rack figure, an open-ended figure (“148 MW+”, “more than”), or a campus total shared with other Atlas sites is left out. Sites with no figure are not counted, so this is not a UK total.</p>
      <p>Capacity becomes yearly electricity as MW × 1,000 × {formatCount(factors.hoursPerYear)} hours, which assumes the site runs at that power all year: a ceiling. UK Power Networks’ metered data centres use far less than their connection on average, which is why the figures say “up to”. Homes = kWh ÷ {formatCount(factors.home.kwhPerYear)}. Metered certificates are a measurement for the certificate’s building and year, not a ceiling.</p>
      <p>Coverage: {formatCount(h.byBasis["it-power"])} IT power, {formatCount(h.byBasis["site-power"])} site power, {formatCount(h.byBasis["grid-supply"])} grid supply, {formatCount(h.byBasis.metered)} metered. Every site with a figure shows it on its own page, with the source.</p>
      <FactorList items={["home"]} />
    </Methodology>
  </>;
}

export function OwnershipStory({ stories }: { stories: Stories }) {
  const o = stories.ownership;
  const s = ownershipSnapshot.sources;
  const leader = o.byCountry.find(row => isForeign(row.country));
  const uk = o.byCountry.find(row => row.country === "United Kingdom");
  return <>
    <Story id="who-owns" eyebrow="WHO OWNS THE UK’S INTERNET"
      headline={`At least ${pct(o.foreignShare)} of the UK data centres we could trace are controlled from outside the UK`}
      figure={pct(o.foreignShare)}
      figureNote={<>{formatCount(o.foreignSites)} of {formatCount(o.covered)} sites lead to an owner abroad{leader ? <>, most often in {leader.country} ({formatCount(leader.sites)})</> : null}. Only {formatCount(uk?.sites ?? 0)} lead to a named owner in the UK.</>}>
      <h2 className="story-subhead">Who owns them</h2>
      <OwnershipExplorer countryRows={o.countryRows} mwRows={o.mwRows} ownerRows={o.ownerRows} rows={storyTables(stories).ownership} columns={tableColumns.ownership} />
    </Story>
    <Methodology dataset="ownership">
      <Glossary terms={[["Companies House", "The UK’s official register of companies."], ["Person with significant control", "Whoever the register says owns or controls more than 25% of a company. It can be another company."], ["Global LEI Index", "A public worldwide list of companies and their parent companies."], ["“" + NO_CONTROLLER + "”", "The register stops at a UK company that names no one above it, and that company is not listed on a stock market. These are counted as neither UK-owned nor foreign."]]} />
      <p>Each site’s operating company was matched to Companies House in an earlier review ({formatCount(o.coveredNamed)} of {formatCount(o.covered)} from the operator’s own legal notice or a government permit; the rest by register name, a weaker match). From that company we follow the register of persons with significant control upwards: a UK company that controls it is followed in turn, until we reach a company registered outside the UK, an individual, or a UK company that names no controller.</p>
      <p>The country is where that controller is incorporated (for an individual, their stated country of residence; names of individuals are not shown). Holding companies in Luxembourg, Jersey or the Netherlands are counted as those places: the UK register does not show who owns them. Where a UK company names no controller, we use the ultimate parent it reports to the Global LEI Index, if any. {formatCount(o.ukTopNoController)} {o.ukTopNoController === 1 ? "site stops" : "sites stop"} at a UK company with neither (often a holding company owned by funds, none above 25%). They are shown as “{NO_CONTROLLER}”, not as UK-owned and not as foreign, which is why the headline says “at least”. “Shared control” means two or more controllers that lead to different places. {formatCount(o.visible - o.covered)} of {formatCount(o.visible)} mapped sites have no matched operating company and are left out.</p>
      <p>One exception: a company whose shares trade on a regulated market, such as the London Stock Exchange’s Main Market, does not have to keep a register of persons with significant control ({external(PSC_EXEMPTION_URL, "Companies Act 2006, section 790B")}); its big shareholders are disclosed to the market instead. When a chain stops at such a UK company, that company is the owner and the site counts as UK-owned. This applies to {listedPlcs.map((plc, index) => <span key={plc.name}>{index === 0 ? "" : index === listedPlcs.length - 1 ? " and " : ", "}{external(plc.sources[0].url, plc.name)}</span>)}, each checked against a public listing notice. Any other UK company that names no controller stays “{NO_CONTROLLER}”.</p>
      <h3>Known gaps</h3>
      <p><strong>Datatech Alvechurch.</strong> Its operating company, Datatech UK Ltd, has been in creditors’ voluntary liquidation since 19 July 2022. It is shown as the register has it. We don’t know whether the site has closed or is run by someone else.</p>
      <p><strong>Names that don’t match exactly.</strong> When the register names a controlling UK company without a company number, we follow it only if exactly one company on the register has that exact name. Six Degrees Studley stops at “Six Degrees Investment Limited”: the register’s closest name is Six Degrees Investments Limited, which is not an exact match, so it is not followed.</p>
      <p><strong>Colt.</strong> Colt’s data centres lead to two separate companies, Colt Data Centre Services UK Limited and Colt Group Holdings Limited. They are shown apart, because no public source we found joins them.</p>
      <p><strong>Microsoft Newport.</strong> The operating company, MSFT MCIO Limited, tells the register it has no registrable person, and reports no parent to the Global LEI Index, so the site shows no controller.</p>
      <p><strong>Protected persons.</strong> The register can hide a controller’s details to protect them. One of Ark Data Centres’ controllers is hidden this way and is shown as “Protected person with significant control”, with no country.</p>
      <p><strong>Overseas entities.</strong> Redhill Data Centre’s operator is an overseas entity. The register shows its owners’ nationality but not where they live, so the owner’s country is “Not stated”.</p>
      <p>Megawatts use the same published IT or site power figure as the homes story, for the {formatCount(o.mwSites)} traced sites that have one.</p>
      <p className="story-credit">{external(s.companiesHouse.url, s.companiesHouse.name)}, read {formatDate(ownershipSnapshot.retrieved)}. {s.companiesHouse.attribution} {external(s.gleif.url, s.gleif.name)}, {s.gleif.licence}.</p>
    </Methodology>
  </>;
}
