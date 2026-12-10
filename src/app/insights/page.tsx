import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, Globe2 } from "lucide-react";
import { SiteNav } from "@/components/layout/site-nav";
import type { ReactNode } from "react";
import { BarList, ColumnList, SplitBar } from "@/components/insights/charts";
import { ChartOrTable } from "@/components/insights/chart-or-table";
import { DataGrid } from "@/components/insights/data-grid";
import { areaTableRows, desnzAreaTableRows, desnzYearTableRows, ltdsTableRows, nesoTableRows, operatorPowerTableRows, ownerTableRows, queueTableRows, tableColumns } from "@/components/insights/insight-tables";
import type { GridColumn } from "@/components/insights/grid-types";
import { storyPaths, storyTeasers } from "@/components/insights/stories";
import { Methodology } from "@/components/insights/story-page";
import { loadStories, ownershipSnapshot } from "@/data/stories";
import { openRepository } from "@/data";
import { loadInsightsPage } from "@/data/insights";
import cca from "@/data/insights/snapshots/cca-data-centres.json";
import desnz from "@/data/insights/snapshots/desnz-gb-electricity.json";
import neso from "@/data/insights/snapshots/neso-data-centre-demand.json";
import { certificateSnapshot, demandProfile, networkSnapshot, siteGridSnapshot } from "@/data/energy";
import type { AtlasInsights } from "@/domain/insights";
import { carbonRows, demandHourRows, demandSwing, demandYearRows, energyCoverage, epcBandRows, formatCarbon, formatMva, formatPercent, gspUtilisationRows, largeDemandRows, largeDemandSummary, localAuthorityRows, localAuthorityTotals, ltdsRows, queueRows, windowLabel } from "@/domain/energy";
import { ccaTargetRows, desnzAreaRows, desnzYearRows, formatGridShare, formatTwh, nesoDemandRows } from "@/domain/official-figures";
import { formatCount, formatMegawatts, megawattDigits } from "@/domain/header-stats";
import { atlasOwnershipCards, isForeign, NO_CONTROLLER } from "@/domain/ownership";
import { ogImages, siteName } from "@/lib/site";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const title = "UK data centre insights";
const description = "Three data stories (the AI power queue, how many homes, who owns the UK's internet), charts of the UK data centres on the Atlas, official figures from DESNZ, NESO and the Environment Agency's Climate Change Agreements, UK Power Networks grid data and matched energy certificates.";
export const metadata: Metadata = {
  title, description, alternates: { canonical: "/insights" },
  openGraph: { type: "website", siteName, locale: "en_GB", url: "/insights", title: `${title} | ${siteName}`, description, images: [ogImages.home] },
};

const formatDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const external = (href: string, label: string) => <a href={href} target="_blank" rel="noreferrer">{label}<ArrowUpRight size={12} aria-hidden="true" /></a>;

function docklandsSentence(atlas: AtlasInsights): string | null {
  if (atlas.docklands === 0) return null;
  const verb = atlas.docklands === 1 ? "publishes" : "publish";
  if (atlas.docklandsInLondon === atlas.docklands && atlas.london > 0) {
    return `${formatCount(atlas.docklands)} of the ${formatCount(atlas.london)} sites recorded as London ${verb} an E14 postcode, the Docklands and Canary Wharf district.`;
  }
  return `${formatCount(atlas.docklands)} mapped ${atlas.docklands === 1 ? "site publishes" : "sites publish"} an E14 postcode, the Docklands and Canary Wharf district. ${formatCount(atlas.docklandsInLondon)} of them are recorded as London.`;
}

const gspColumns: GridColumn[] = [
  { field: "name", header: "Grid supply point", flex: 2, minWidth: 190 },
  { field: "sites", header: "Atlas sites", format: "count", minWidth: 100 },
  { field: "used", header: "Import used (%)", format: "count", minWidth: 130 },
  { field: "peak", header: "Peak (MW)", format: "decimal", minWidth: 110 },
  { field: "limit", header: "Asset limit (MW)", format: "decimal", minWidth: 130 },
  { field: "limits", header: "Technical limits", minWidth: 130 },
  { field: "projects", header: "Large projects", format: "count", minWidth: 120 },
  { field: "demandMva", header: "Large demand (MVA)", format: "decimal", minWidth: 150 },
  { field: "forecastFirst", header: "GB peak forecast, first year (MW)", format: "decimal", minWidth: 200 },
  { field: "forecastLast", header: "GB peak forecast, last year (MW)", format: "decimal", minWidth: 200 },
  { field: "carbon", header: "Carbon (gCO₂/kWh)", format: "count", minWidth: 150 },
];

/** A chart card:a heading, one plain sentence, the chart. Its sources go in the collapsed section at the bottom. */
function Card({ title, deck, wide, more, children }: { title: string; deck: ReactNode; wide?: boolean; more?: { href: string; label: string }; children?: ReactNode }) {
  return <article className={wide ? "insight-card wide" : "insight-card"}>
    <h3>{title}</h3>
    <p className="insight-deck">{deck}</p>
    {children}
    {more && <p className="insight-callout"><Link className="story-teaser-link" href={more.href}>{more.label} <ArrowRight size={14} aria-hidden="true" /></Link></p>}
  </article>;
}

export default async function InsightsPage() {
  const context = openRepository();
  try {
    const { atlas, visibleIds } = await loadInsightsPage(context.repository);
    const stories = await loadStories(context.repository);
    const profile = demandProfile, network = networkSnapshot, certs = certificateSnapshot;
    const swing = demandSwing(profile);
    const energy = energyCoverage(visibleIds, siteGridSnapshot, network, certs);
    const demandTotals = largeDemandSummary(network);
    const laTotals = localAuthorityTotals(network);
    const bands = epcBandRows(certs, new Set(visibleIds));
    const ukpnCredit = <>Contains data from {external("https://ukpowernetworks.opendatasoft.com/", "UK Power Networks")} Open Data Portal, licensed under CC BY 4.0. Retrieved {formatDate(network.retrieved)}.</>;
    const hour = (h: number) => `${String(h).padStart(2, "0")}:00`;
    const demo = context.mode === "demo";
    const years = desnzYearRows(desnz.greatBritain);
    const areas = desnzAreaRows(desnz.areas2024);
    const demand = nesoDemandRows(neso.demand);
    const targets = ccaTargetRows(cca.target.improvement);
    const first = desnz.greatBritain[0];
    const latest = desnz.greatBritain[desnz.greatBritain.length - 1];
    const docklands = docklandsSentence(atlas);
    const owned = stories.ownership;
    const ownerCards = atlasOwnershipCards(owned);
    const foreignLeader = owned.byCountry.find(row => isForeign(row.country));
    const ownedPercent = (count: number) => `${new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 }).format(owned.covered ? count / owned.covered * 100 : 0)}%`;
    const ownershipStory = { href: storyPaths.ownership, label: "See the full story" };
    const ownershipSources = ownershipSnapshot.sources;
    const untraced = "None of the sites on this map has been traced to an owner yet.";
    const powerLabel =atlas.powerSites > 0 ? formatMegawatts(atlas.powerMw, megawattDigits(atlas.powerMw)) : null;
    return <div className="profile-page">
      <header className="atlas-header">
        <Link className="wordmark" href="/" aria-label="Data Center Atlas home"><Globe2 size={20} strokeWidth={1.4} /><span>Data Center <strong>Atlas</strong></span></Link>
        <SiteNav current="insights" map={{ href: "/" }} />
      </header>
      <main className="profile-main insights-main">
        <p className="eyebrow">UK DATA CENTRE INSIGHTS</p>
        <h1>What the map, and the official figures, actually say</h1>
        <p className="insights-lead">Three short stories, then the numbers behind them. Every figure has a source: open “How we calculated this” at the bottom of the page to see it, or <Link href="/data">download the data</Link>.</p>
        <p className="insight-callout"><Link className="story-teaser-link" href="/timeline">Watch UK data centres open, year by year since 2000 <ArrowRight size={14} aria-hidden="true" /></Link></p>
        <p className="insight-callout"><Link className="story-teaser-link" href="/quiz">How foreign is your internet? Pick the apps you use and see who owns the UK sites behind them <ArrowRight size={14} aria-hidden="true" /></Link></p>
        {demo && <p className="insight-demo">The Atlas charts on this page use the demo facilities, not the UK import. The government charts below are the published snapshots.</p>}

        <section className="story-teasers" aria-label="Stories">
          {storyTeasers(stories).map(teaser => <Link key={teaser.path} href={teaser.path} className="story-teaser">
            <p className="eyebrow">{teaser.eyebrow}</p>
            <p className="story-teaser-figure">{teaser.figure}</p>
            <p className="story-teaser-text">{teaser.sentence}</p>
            <span className="story-teaser-link">Read the story <ArrowRight size={14} aria-hidden="true" /></span>
          </Link>)}
        </section>

        <div className="insight-heroes">
          <article className="insight-hero">
            <p className="eyebrow">{demo ? "Demo map" : "On the map"}</p>
            <p className="insight-figure">{formatCount(atlas.total)}</p>
            <p className="insight-takeaway">{atlas.takeaway}</p>
          </article>
          <article className="insight-hero">
            <p className="eyebrow">Great Britain grid · {latest.year}</p>
            <p className="insight-figure"><a href={desnz.source.publicationUrl}>{desnz.articleHeadline.gridPercent}%</a></p>
            <p className="insight-takeaway">{desnz.articleHeadline.text}</p>
          </article>
        </div>

        <section className="insight-section" aria-labelledby="atlas-heading">
          <h2 id="atlas-heading">From the Atlas</h2>
          <div className="insight-grid">
            <Card title="Sites by status" deck="Whether each site on the map is running, planned or being built.">
              <BarList rows={atlas.status} label="Sites by status" />
            </Card>
            <Card title="Carrier-neutral" deck="Carrier-neutral sites let customers pick any network provider. We only count a site when its profile says so.">
              <SplitBar label="Carrier-neutral sites" segments={[
                { tone: "yes", count: atlas.carrierYes, label: "say carrier-neutral" },
                { tone: "no", count: atlas.carrierNo, label: "say they are not" },
                { tone: "unstated", count: atlas.carrierUnstated, label: "do not say" },
              ]} />
            </Card>
            <Card title="Operators" deck={`${formatCount(atlas.operatorCount)} companies run the sites on the map. Longer bars mean more sites, not more power.`}>
              <BarList rows={atlas.operators} label="Sites by operator" />
            </Card>
            <Card title="Owners" more={ownershipStory} deck={owned.covered === 0 ? untraced
              : `${formatCount(owned.covered)} of ${formatCount(owned.visible)} mapped sites were traced through Companies House. Their ${formatCount(ownerCards.operatingCompanies)} operating companies lead up to ${formatCount(ownerCards.ownerCount)} parent groups, because several operators can share one parent.`}>
              {ownerCards.ownerRows.length > 0 && <ChartOrTable label="Owners" rows={ownerTableRows(owned.owners)} columns={tableColumns.owners}>
                <BarList rows={ownerCards.ownerRows} label="Sites by ultimate owner" />
              </ChartOrTable>}
            </Card>
            <Card title="Owner’s home country" more={ownershipStory} deck={owned.covered === 0 ? untraced
              : `At least ${ownedPercent(owned.foreignSites)} of the ${formatCount(owned.covered)} traced sites (${formatCount(owned.foreignSites)}) are owned from outside the UK${foreignLeader ? `, most often from ${foreignLeader.country === "United States" ? "the United States" : foreignLeader.country}` : ""}. ${formatCount(owned.ukTopNoController)} stop at a UK company that names no controller, so their owner’s country is unknown.`}>
              {ownerCards.countryRows.length > 0 && <BarList rows={ownerCards.countryRows} label="Sites by owner’s home country" />}
            </Card>
            <Card title="Towns" deck={`${formatCount(atlas.townCount)} towns and cities. London and Slough are the big clusters.`}>
              <BarList rows={atlas.towns} label="Sites by town" />
              {docklands && <p className="insight-callout">{docklands}</p>}
            </Card>
            <Card title="Country of the postcode" deck="England, Scotland, Wales and Northern Ireland, worked out from each address’s postcode.">
              <BarList rows={atlas.nations} label="Sites by country of postcode" />
            </Card>
            <Card title="Opening year" deck={atlas.openingNote}>
              {atlas.openingTimeline && <ColumnList rows={atlas.openingTimeline} label="Sites by opening year" />}
            </Card>
            <Card wide title="Published IT power" deck={<>{powerLabel ? `${powerLabel} across the ${formatCount(atlas.powerSites)} of ${formatCount(atlas.total)} sites that say how much power their computers can draw.` : "No site publishes a single IT-power figure."}</>}>
              {atlas.power.length > 0 && <ChartOrTable label="Operators" rows={operatorPowerTableRows(atlas.powerByOperator)} columns={tableColumns.operatorPower}>
                <BarList rows={atlas.power} label="Published IT power by operator" />
              </ChartOrTable>}
            </Card>
          </div>
        </section>

        <section className="insight-section" aria-labelledby="official-heading">
          <h2 id="official-heading">Official figures</h2>
          <div className="insight-grid">
            <Card title="Electricity from the GB grid" deck="How much electricity data centres used each year, measured. The percentage is their share of all grid electricity.">
              <ChartOrTable label="Years" rows={desnzYearTableRows(desnz.greatBritain)} columns={tableColumns.desnzYears}>
                <ColumnList rows={years} label="Data centre electricity consumption in Great Britain" />
              </ChartOrTable>
            </Card>
            <Card title={`Where that electricity was used in ${latest.year}`} deck="By region of Great Britain.">
              <ChartOrTable label="Areas" rows={desnzAreaTableRows(desnz.areas2024)} columns={tableColumns.desnzAreas}>
                <BarList rows={areas} label={`Data centre electricity by area in ${latest.year}`} />
              </ChartOrTable>
            </Card>
            <Card title="NESO ten-year forecast" deck="What the grid operator expects data centres to use each year. A forecast, not a measurement.">
              <ChartOrTable label="Forecast years" rows={nesoTableRows(neso.demand)} columns={tableColumns.neso}>
                <BarList rows={demand} label="NESO data centre annual demand by financial year" />
              </ChartOrTable>
            </Card>
            <Card title="Climate Change Agreements" deck={`${formatCount(cca.facilities.currentlyInScheme)} data-centre sites have signed up to cut energy use in return for a tax discount. The bars are the targets they agreed.`}>
              <BarList rows={targets} label="Climate Change Agreement improvement targets for data centres" />
            </Card>
          </div>
        </section>

        <section className="insight-section" aria-labelledby="ukpn-heading">
          <h2 id="ukpn-heading">The grid in London and the South East</h2>
          <div className="insight-grid">
            <Card wide title="How hard data centres use their grid connection" deck={<>On average, data centres use about {formatPercent(profile.meanUtilisation)} of what their connection allows, and that barely changes through the day: the busiest hour, {hour(swing.high.hour)}, is only {new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 }).format(swing.points)} percentage points above the quietest, {hour(swing.low.hour)}.</>}>
              <div className="insight-stats">
                <div><strong>{formatCount(profile.sites)}</strong><span>data centres with meters, {formatCount(profile.sitesByType["Co-located"] ?? 0)} shared and {formatCount(profile.sitesByType["Enterprise"] ?? 0)} single-company</span></div>
                <div><strong>{formatPercent(profile.meanUtilisation)}</strong><span>of their connection in use, on average</span></div>
                <div><strong>{(profile.records / 1e6).toLocaleString("en-GB", { maximumFractionDigits: 2 })}m</strong><span>half-hour readings, {formatDate(profile.period.first)} to {formatDate(profile.period.last)}</span></div>
              </div>
              <ColumnList compact rows={demandHourRows(profile)} label="Mean data centre utilisation by hour of day" />
            </Card>
            <Card title="Year by year" deck={`The same average, by year. ${profile.byYear.at(-1)?.year} runs to ${formatDate(profile.period.last)}.`}>
              <BarList rows={demandYearRows(profile)} label="Mean data centre utilisation by year" />
            </Card>
            <Card title="Where new data centres want to connect" deck={`${formatMva(laTotals.pipelineMva * 1000)} waiting to connect, against ${formatMva(laTotals.operationalMva * 1000)} running today, across ${formatCount(laTotals.areas)} council areas.`}>
              <ChartOrTable label="Council areas" rows={areaTableRows(network)} columns={tableColumns.areas}>
                <BarList rows={localAuthorityRows(network, "pipelineMva")} label="Pipeline data centre capacity by local authority" />
              </ChartOrTable>
            </Card>
            <Card title="How busy the local grid is" deck={`${formatCount(energy.ukpn)} of ${formatCount(energy.visible)} mapped sites are fed by UK Power Networks, through ${formatCount(network.gsps.length)} big substations (grid supply points). The bars show how much of each one’s import capacity is used.`}>
              <BarList rows={gspUtilisationRows(network)} label="Import capacity utilisation by grid supply point" />
            </Card>
            <Card title="Other big projects waiting to connect" deck={`${formatCount(demandTotals.atlasProjects)} projects of 5 MVA or more, ${formatMva(demandTotals.atlasKva)} in total, wait behind the substations that feed our sites. Any kind of project, not only data centres.`}>
              <BarList rows={largeDemandRows(network)} label="Committed large demand by grid supply point" />
            </Card>
            <Card title="How clean the local electricity is" deck={`Average carbon per unit of electricity, ${windowLabel(network.carbonWindow)}. Lower is cleaner. ${formatCount(carbonRows(network).length)} of ${formatCount(network.gsps.length)} substations publish it.`}>
              <BarList rows={carbonRows(network)} label="Blended carbon intensity by grid supply point" />
            </Card>
            <Card title="The queue for new power generation" deck="Solar, wind and batteries waiting to connect in UK Power Networks’ area, and what has happened to them since the 2025 queue reform. Not data centres.">
              <ChartOrTable label="Queue statuses" rows={queueTableRows(network.queue)} columns={tableColumns.queue}>
                <BarList rows={queueRows(network)} label="UK Power Networks connections queue by status" />
              </ChartOrTable>
            </Card>
            <Card title="New requests to connect" deck="Applications for new demand at local substations, September 2025 to March 2026. Any customer, not only data centres.">
              <ChartOrTable label="Application statuses" rows={ltdsTableRows(network.ltds6Totals)} columns={tableColumns.ltds}>
                <BarList rows={ltdsRows(network)} label="LTDS Table 6 demand applications by status" />
              </ChartOrTable>
            </Card>
            <Card wide title="Every substation serving a site on the map" deck="One row per grid supply point. A dash means UK Power Networks publishes no value.">
              <DataGrid label="Substations" columns={gspColumns} rows={network.gsps.map(gsp => ({
                name: gsp.name,
                sites: gsp.atlasSites,
                used: gsp.overview?.importUtilisationPercent ?? null,
                peak: gsp.overview?.maxObservedMw ?? null,
                limit: gsp.overview?.assetImportLimitMw ?? null,
                limits: gsp.overview?.technicalLimitsAvailable?.toLowerCase() ?? null,
                projects: gsp.largeDemand.largeDemand.projects || null,
                demandMva: gsp.largeDemand.largeDemand.projects ? gsp.largeDemand.largeDemand.kva / 1000 : null,
                forecastFirst: gsp.gbPeakForecastMw?.first.mw ?? null,
                forecastLast: gsp.gbPeakForecastMw?.last.mw ?? null,
                carbon: gsp.carbon?.blendedMean ?? null,
              }))} />
            </Card>
          </div>
        </section>

        <section className="insight-section" aria-labelledby="epc-heading">
          <h2 id="epc-heading">Energy certificates</h2>
          <div className="insight-grid">
            <Card title="Matched to a certificate" deck="Buildings in England and Wales carry public energy certificates. We attached one only when it clearly belongs to the data centre building.">
              <div className="insight-stats">
                <div><strong>{formatCount(energy.certificates)}</strong><span>of {formatCount(energy.visible)} mapped sites matched</span></div>
                <div><strong>{formatCount(energy.certificateCount)}</strong><span>certificates attached</span></div>
                <div><strong>{formatCount(energy.decs)}</strong><span>{energy.decs === 1 ? "site has" : "sites have"} a display energy certificate</span></div>
              </div>
            </Card>
            <Card title="Energy rating of the building" deck="The most recent certificate for each matched site, from A (best) to G. It rates the building, not the computers inside.">
              <BarList rows={bands} label="Latest EPC band per matched site" />
            </Card>
          </div>
        </section>

        <Methodology>
          <h3>From the Atlas</h3>
          <p><strong>Status.</strong> {atlas.statusNote} Planned and under-construction sites are labelled; everything else on the map is listed as operating.</p>
          <p><strong>Carrier-neutral.</strong> Only a reviewed profile that says so is counted. Silence is not a no. {formatCount(atlas.carrierYes)} of {formatCount(atlas.total)} mapped sites have a reviewed carrier-neutral fact. The header uses the same count.</p>
          <p><strong>Operators.</strong> Operator names as published on the record, with placeholder names removed. {formatCount(atlas.operatorCount)} in total.</p>
          <p><strong>Owners.</strong> Each site’s operating company, matched to Companies House in an earlier review, is followed up the register of persons with significant control until the chain reaches a company registered outside the UK, an individual, or a UK company that names no controller. Where the register names none, the ultimate parent the company reports to the Global LEI Index is used. A UK company whose shares trade on a regulated market such as the London Stock Exchange’s Main Market is outside the register’s rules, so when a chain stops at one (for example NatWest Group or Vodafone) that company is the owner and the site counts as UK-owned. The bar is the company at the top. A site under shared control counts once under each owner, so the bars can add up to more than the sites. Individuals are not named or charted. {formatCount(owned.covered)} of {formatCount(owned.visible)} mapped sites have a matched operating company; the rest are left out. Same sites and rules as <Link href={storyPaths.ownership}>Who owns the UK’s internet?</Link> Its “How we calculated this” section also lists the known gaps.</p>
          <p><strong>Owner’s home country.</strong> Where the owner is incorporated; for an individual, their stated country of residence. Holding companies in Luxembourg, Jersey or the Netherlands count as those places: the UK register does not show who owns them. “Shared control” means two or more controllers in different places. “{NO_CONTROLLER}” is counted as neither UK-owned nor foreign ({formatCount(owned.ukTopNoController)} {owned.ukTopNoController === 1 ? "site" : "sites"}), which is why the foreign share is a minimum. Each traced site is in exactly one bar. {external(ownershipSources.companiesHouse.url, ownershipSources.companiesHouse.name)}, read {formatDate(ownershipSnapshot.retrieved)}. {ownershipSources.companiesHouse.attribution} {external(ownershipSources.gleif.url, ownershipSources.gleif.name)}, {ownershipSources.gleif.licence}.</p>
          <p><strong>Towns.</strong> Towns are the town on each record, including the reviewed corrections. {formatCount(atlas.townCount)} in total.</p>
          <p><strong>Country of the postcode.</strong> ONS postal geography. CH5 to CH8 count as Wales and other CH districts as England. HR, SY and TD cross the England boundary and would be left unclassified. {atlas.unclassified === 0 ? "Every mapped site's postcode falls in one country." : `${formatCount(atlas.unclassified)} ${atlas.unclassified === 1 ? "site is" : "sites are"} unclassified.`}</p>
          <p><strong>Published IT power.</strong> {atlas.powerNote} Operators with nothing to add are absent.</p>
          <p><strong>Opening year.</strong> An opening fact counts when a reviewed profile has one. A single year is kept only when the text names one year and does not call it planned. Two years in one sentence, such as an opening and a later closure, are not plotted as either year.</p>

          <h3>Official figures</h3>
          <p><strong>Electricity from the GB grid.</strong> {external(desnz.source.publicationUrl, "DESNZ, Energy Trends, June 2026")}, table 2 and table 3. Published {formatDate(desnz.source.published)}. Retrieved {formatDate(desnz.source.retrieved)}. Measured consumption, calendar years. {formatCount(latest.sites)} meter-matched data centres in {latest.year}, from {formatCount(first.sites)} in {first.year}. Enterprise sites are excluded and Northern Ireland is not covered. The article rounds {latest.year} to {desnz.articleHeadline.twh} TWh and {desnz.articleHeadline.gridPercent}%; the table underneath that sentence reads {formatTwh(latest.twh)}, {formatGridShare(latest.gridShare)}. TWh (terawatt-hours) is a billion kilowatt-hours.</p>
          <p><strong>Where that electricity was used.</strong> Same workbook, tables 1 to 3, {latest.year}. The eight areas add up to the Great Britain total; nested places, including Slough, are not added twice. Slough sits inside the South East and used {formatTwh(desnz.slough2024.twh)}, {formatGridShare(desnz.slough2024.gridShare)} of the electricity consumed from the grid in Slough. The article rounds that to 1.3 TWh and 65%. South West and Wales are one row so a site cannot be identified. The North is the North East, North West and Yorkshire and the Humber. The Midlands is the East and West Midlands.</p>
          <p><strong>NESO ten-year forecast.</strong> {external(neso.source.workbookUrl, "NESO, 10 Year Outlook 2026 data workbook")}, sheet ED1, row Data Centres, Ten Year Outlook, annual demand. Version {neso.source.version}, uploaded {formatDate(neso.source.uploaded)}. Retrieved {formatDate(neso.source.retrieved)}. A model of annual demand in financial years, not a meter reading, and not stitched onto the DESNZ years. Gigawatt-hours in the workbook are shown divided by 1,000. Blank years on that row are omitted. The NESO workbook is that organisation’s own publication.</p>
          <p><strong>Climate Change Agreements.</strong> {external(cca.source.datasetUrl, "Environment Agency, Climate Change Agreements")}, sector DATC. Retrieved {formatDate(cca.source.retrieved)}. {formatCount(cca.facilities.currentlyInScheme)} facilities currently in the scheme, out of {formatCount(cca.facilities.records)} facility records, under {formatCount(cca.operatorsCurrentlyInScheme)} operator names. The bars are the relative improvement targets for the sector, in {cca.target.unit}, not savings already achieved. Operator names are trimmed and capitalisation is ignored. Different legal names, such as the several Vodafone companies, are not merged. The workbook records CO2e per target unit and period and does not publish a sector total, so none is shown. Facility addresses for this sector are withheld.</p>
          <p><strong>Not charted.</strong> A national pipeline of permitted, under-construction and planned sites. The Environment Agency, SEPA, Natural Resources Wales and planning.data.gov.uk publish individual records, not a data-centre total. The {external("https://commonslibrary.parliament.uk/research-briefings/cbp-10315/", "House of Commons Library briefing of 26 August 2025")} says there is no formal definition of a data centre and operators do not have to register. Contains public sector information licensed under the Open Government Licence v3.0.</p>

          <h3>The grid in London and the South East</h3>
          <p><strong>Words used.</strong> UK Power Networks (UKPN) runs the local grid in London, the South East and the East of England. A grid supply point (GSP) is a large substation where the national grid feeds the local one. MVA (megavolt-amperes) is how a connection is sized; 1 MVA delivers at most 1 MW. gCO₂/kWh is grams of carbon dioxide per kilowatt-hour.</p>
          <p><strong>Connection use.</strong> {external(profile.source.url, `UK Power Networks, ${profile.source.title}`)}, updated {formatDate(profile.source.modified)}. Each half-hour, metered import divided by the site’s maximum import capacity, averaged by local hour (Europe/London). Sites are anonymised and the type (co-located or enterprise) is UKPN’s own estimate. The dataset describes the ratio as 0 to 1, yet {formatCount(profile.aboveOne.records)} half-hours at {formatCount(profile.aboveOne.sites)} sites are above 1; they are kept in the mean as published. A low ratio means the connection is sized well above use, not that the halls are empty. Year by year: mean of every half-hour in the year, all sites together, so a year with more half-hours from one site weighs it more.</p>
          <p><strong>Where new data centres want to connect.</strong> {external(network.sources.dataCentresByLocalAuthority.url, `UK Power Networks, ${network.sources.dataCentresByLocalAuthority.title}`)}, updated {formatDate(network.sources.dataCentresByLocalAuthority.modified)}. Capacities are in MVA, aggregated by UKPN so no single site can be identified. Pipeline means the customer has accepted a connection offer.</p>
          <p><strong>How busy the local grid is.</strong> {external(network.sources.gspOverview.url, `UK Power Networks, ${network.sources.gspOverview.title}`)}, updated {formatDate(network.sources.gspOverview.modified)}. Utilisation is UKPN’s ratio of observed demand to the technical or asset limit. The asset limit is indicative only. Technical limits green means curtailable connections can be offered ahead of reinforcement. A site sits in the GSP whose published area contains its map pin; the rest are served by other network operators.</p>
          <p><strong>Other big projects.</strong> {external(network.sources.largeDemand.url, `UK Power Networks, ${network.sources.largeDemand.title}`)}, updated {formatDate(network.sources.largeDemand.modified)}. Committed demand projects of 5 MVA or more. UKPN-wide: {formatCount(demandTotals.allProjects)} projects, {formatMva(demandTotals.allKva)}. Projects are anonymised and the list does not say which are data centres, so this is all large demand, not a data-centre count. Battery storage rows are excluded. Requested capacities are rounded by UKPN.</p>
          <p><strong>Carbon.</strong> {external(network.sources.carbon.url, `UK Power Networks, ${network.sources.carbon.title}`)} (beta). Mean blended intensity: local generation weighted with NESO’s regional forecast for power imported from transmission. London Power Networks GSPs are not in this beta dataset. Licence-area averages over the same window: EPN {network.licenceAreaCarbon.EPN !== null && network.licenceAreaCarbon.EPN !== undefined ? formatCarbon(network.licenceAreaCarbon.EPN) : "not published"}, SPN {network.licenceAreaCarbon.SPN !== null && network.licenceAreaCarbon.SPN !== undefined ? formatCarbon(network.licenceAreaCarbon.SPN) : "not published"}. Half-hours without a blended value are left out, so a GSP with few values can swing.</p>
          <p><strong>Generation queue.</strong> {external(network.sources.queue.url, `UK Power Networks, ${network.sources.queue.title}`)}, updated {formatDate(network.sources.queue.modified)}, row “UKPN”. Distributed energy capacity in UKPN’s May 2025 pipeline, contracted MW as published. Generation and storage, not data centres.</p>
          <p><strong>New requests to connect.</strong> {external(network.sources.ltds6.url, `UK Power Networks, ${network.sources.ltds6.title}`)}, updated {formatDate(network.sources.ltds6.modified)}. Counts of applications at primary and grid substations, 16 September 2025 to 31 March 2026. The table also gives a capacity but no unit, so capacity is not charted.</p>
          <p><strong>Substation table.</strong> GB peak forecast is UKPN’s distribution demand at the GB peak, active power, {network.gsps.find(g => g.gbPeakForecastMw)?.gbPeakForecastMw?.first.year} to {network.gsps.find(g => g.gbPeakForecastMw)?.gbPeakForecastMw?.last.year}, from {external(network.sources.gspInsights.url, network.sources.gspInsights.title)}; it excludes transmission-connected customers, so it can sit well below the observed peak. Large demand is committed projects of 5 MVA or more, any use.</p>
          <p className="story-credit">{ukpnCredit}</p>

          <h3>Energy certificates</h3>
          <p>{external(certs.source.url, certs.source.name)}, searched {formatDate(certs.retrieved)}. Every mapped site with a postcode was searched in the non-domestic EPC and display energy certificate registers, which cover England and Wales. {formatCount(certs.coverage.withCandidates)} of {formatCount(certs.coverage.searched)} postcodes returned at least one certificate; most belonged to neighbours, other tenants or single floors and were not used. Each match was reviewed by hand. An EPC (energy performance certificate) rates the building as modelled (SBEM), not the IT load; the band comes from that rating. Some certificates are expired and are shown as such on the facility page. Display energy certificates rate metered use and are listed separately on the facility page. Contains public sector information licensed under the Open Government Licence v3.0.</p>
        </Methodology>
      </main>
    </div>;
  } finally { context.close(); }
}
