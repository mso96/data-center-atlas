import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, Globe2 } from "lucide-react";
import { BarList, ColumnList, SplitBar } from "@/components/insights/charts";
import { AiPowerStory, HomesStory, OwnershipStory, storyPaths } from "@/components/insights/stories";
import { loadStories } from "@/data/stories";
import { openRepository } from "@/data";
import { loadInsightsPage } from "@/data/insights";
import cca from "@/data/insights/snapshots/cca-data-centres.json";
import desnz from "@/data/insights/snapshots/desnz-gb-electricity.json";
import neso from "@/data/insights/snapshots/neso-data-centre-demand.json";
import { certificateSnapshot, demandProfile, networkSnapshot, siteGridSnapshot } from "@/data/energy";
import type { AtlasInsights } from "@/domain/insights";
import { carbonRows, demandHourRows, demandSwing, demandYearRows, energyCoverage, epcBandRows, formatCarbon, formatMva, formatMw, formatPercent, gspUtilisationRows, largeDemandRows, largeDemandSummary, localAuthorityRows, localAuthorityTotals, ltdsRows, queueRows, windowLabel } from "@/domain/energy";
import { ccaTargetRows, desnzAreaRows, desnzYearRows, formatGridShare, formatTwh, nesoDemandRows } from "@/domain/official-figures";
import { formatCount, formatMegawatts, megawattDigits } from "@/domain/header-stats";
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
    const powerLabel = atlas.powerSites > 0 ? formatMegawatts(atlas.powerMw, megawattDigits(atlas.powerMw)) : null;
    return <div className="profile-page">
      <header className="atlas-header">
        <Link className="wordmark" href="/" aria-label="Data Center Atlas home"><Globe2 size={20} strokeWidth={1.4} /><span>Data Center <strong>Atlas</strong></span></Link>
        <nav className="header-nav" aria-label="Site"><Link href="/">Map</Link><Link href="/about">About &amp; sources</Link></nav>
      </header>
      <main className="profile-main insights-main">
        <p className="eyebrow">UK DATA CENTRE INSIGHTS</p>
        <h1>What the map, and the official figures, actually say</h1>
        <p className="insights-lead">Counts from the Atlas are calculated from the sites on the map. The government charts are a snapshot of published workbooks, each with its source and the day it was retrieved. A blank is left blank.</p>
        {demo && <p className="insight-demo">The Atlas charts on this page use the demo facilities, not the UK import. The government charts below are the published snapshots.</p>}

        <div className="insight-heroes">
          <article className="insight-hero">
            <p className="eyebrow">{demo ? "Demo map" : "On the map"}</p>
            <p className="insight-figure">{formatCount(atlas.total)}</p>
            <p className="insight-takeaway">{atlas.takeaway}</p>
          </article>
          <article className="insight-hero">
            <p className="eyebrow">Great Britain grid · {desnz.greatBritain[desnz.greatBritain.length - 1].year}</p>
            <p className="insight-figure"><a href={desnz.source.publicationUrl}>{desnz.articleHeadline.gridPercent}%</a></p>
            <p className="insight-takeaway">{desnz.articleHeadline.text} The table underneath that sentence reads {formatTwh(latest.twh)}, {formatGridShare(latest.gridShare)}.</p>
          </article>
        </div>

        <nav className="story-index" aria-label="Stories">
          <Link href={storyPaths.queue}>The AI power queue</Link>
          <Link href={storyPaths.homes}>How many homes?</Link>
          <Link href={storyPaths.ownership}>Who owns the UK’s internet?</Link>
        </nav>
        <AiPowerStory stories={stories} />
        <HomesStory stories={stories} />
        <OwnershipStory stories={stories} />

        <section className="insight-section" aria-labelledby="atlas-heading">
          <h2 id="atlas-heading">From the Atlas</h2>
          <div className="insight-grid">
            <article className="insight-card">
              <h3>Sites by status</h3>
              <p className="insight-deck">Planned and under-construction sites are labelled. Everything else on the map is listed as operating.</p>
              <BarList rows={atlas.status} label="Sites by status" />
              <p className="insight-source">{atlas.statusNote}</p>
            </article>
            <article className="insight-card">
              <h3>Carrier-neutral</h3>
              <p className="insight-deck">Only a reviewed profile that says so is counted. Silence is not a no.</p>
              <SplitBar label="Carrier-neutral sites" segments={[
                { tone: "yes", count: atlas.carrierYes, label: "say carrier-neutral" },
                { tone: "no", count: atlas.carrierNo, label: "say they are not" },
                { tone: "unstated", count: atlas.carrierUnstated, label: "do not say" },
              ]} />
              <p className="insight-source">{formatCount(atlas.carrierYes)} of {formatCount(atlas.total)} mapped sites have a reviewed carrier-neutral fact. The header uses the same count.</p>
            </article>
            <article className="insight-card">
              <h3>Operators</h3>
              <p className="insight-deck">{formatCount(atlas.operatorCount)} names on the mapped sites. The longest bars are the most sites, not the most power.</p>
              <BarList rows={atlas.operators} label="Sites by operator" />
              <p className="insight-source">Operator names as published on the record, with placeholder names removed. {formatCount(atlas.operatorCount)} in total.</p>
            </article>
            <article className="insight-card">
              <h3>Towns</h3>
              <p className="insight-deck">{formatCount(atlas.townCount)} towns and cities. London and Slough are the two clusters the records name.</p>
              <BarList rows={atlas.towns} label="Sites by town" />
              {docklands && <p className="insight-callout">{docklands}</p>}
              <p className="insight-source">Towns are the town on each record, including the reviewed corrections. {formatCount(atlas.townCount)} in total.</p>
            </article>
            <article className="insight-card">
              <h3>Country of the postcode</h3>
              <p className="insight-deck">England, Scotland, Wales and Northern Ireland, from the address postcode rather than a guess at the town.</p>
              <BarList rows={atlas.nations} label="Sites by country of postcode" />
              <p className="insight-source">ONS postal geography. CH5 to CH8 count as Wales and other CH districts as England. HR, SY and TD cross the England boundary and would be left unclassified. {atlas.unclassified === 0 ? "Every mapped site's postcode falls in one country." : `${formatCount(atlas.unclassified)} ${atlas.unclassified === 1 ? "site is" : "sites are"} unclassified.`}</p>
            </article>
            <article className="insight-card wide">
              <h3>Published IT power</h3>
              <p className="insight-deck">{powerLabel ? `${powerLabel} across ${formatCount(atlas.powerSites)} of ${formatCount(atlas.total)} sites.` : "No single IT-power figure is published."} Operators with nothing to add are absent.</p>
              {atlas.power.length > 0 && <BarList rows={atlas.power} label="Published IT power by operator" />}
              <p className="insight-source">{atlas.powerNote}</p>
            </article>
            <article className="insight-card">
              <h3>Opening year</h3>
              <p className="insight-deck">{atlas.openingNote}</p>
              {atlas.openingTimeline && <ColumnList rows={atlas.openingTimeline} label="Sites by opening year" />}
              <p className="insight-source">An opening fact counts when a reviewed profile has one. A single year is kept only when the text names one year and does not call it planned. Two years in one sentence, such as an opening and a later closure, are not plotted as either year.</p>
            </article>
          </div>
        </section>

        <section className="insight-section" aria-labelledby="official-heading">
          <h2 id="official-heading">Official figures</h2>
          <div className="insight-grid">
            <article className="insight-card">
              <h3>Electricity from the GB grid</h3>
              <p className="insight-deck">Measured consumption, calendar years. The percentage under each year is the share of all grid electricity.</p>
              <ColumnList rows={years} label="Data centre electricity consumption in Great Britain" />
              <p className="insight-source">{external(desnz.source.publicationUrl, "DESNZ, Energy Trends, June 2026")}, table 2 and table 3. Published {formatDate(desnz.source.published)}. Retrieved {formatDate(desnz.source.retrieved)}. {formatCount(latest.sites)} meter-matched data centres in {latest.year}, from {formatCount(first.sites)} in {first.year}. Enterprise sites are excluded and Northern Ireland is not covered. The article rounds {latest.year} to {desnz.articleHeadline.twh} TWh and {desnz.articleHeadline.gridPercent}%.</p>
            </article>
            <article className="insight-card">
              <h3>Where that electricity was used in {latest.year}</h3>
              <p className="insight-deck">The eight areas that add up to the Great Britain total. Nested places, including Slough, are not added twice.</p>
              <BarList rows={areas} label={`Data centre electricity by area in ${latest.year}`} />
              <p className="insight-source">Same workbook, tables 1 to 3, {latest.year}. Slough sits inside the South East and used {formatTwh(desnz.slough2024.twh)}, {formatGridShare(desnz.slough2024.gridShare)} of the electricity consumed from the grid in Slough. The article rounds that to 1.3 TWh and 65%. South West and Wales are one row so a site cannot be identified. The North is the North East, North West and Yorkshire and the Humber. The Midlands is the East and West Midlands.</p>
            </article>
            <article className="insight-card">
              <h3>NESO ten-year demand</h3>
              <p className="insight-deck">A model of annual demand, in financial years. Not a meter reading, and not stitched onto the DESNZ years above.</p>
              <BarList rows={demand} label="NESO data centre annual demand by financial year" />
              <p className="insight-source">{external(neso.source.workbookUrl, "NESO, 10 Year Outlook 2026 data workbook")}, sheet ED1, row Data Centres, Ten Year Outlook, annual demand. Version {neso.source.version}, uploaded {formatDate(neso.source.uploaded)}. Retrieved {formatDate(neso.source.retrieved)}. The sheet says every demand figure is a financial year, and the labels are the column headings. Gigawatt-hours in the workbook are shown here divided by 1,000. Blank years on that row are omitted.</p>
            </article>
            <article className="insight-card">
              <h3>Climate Change Agreements</h3>
              <p className="insight-deck">{formatCount(cca.facilities.currentlyInScheme)} data-centre facilities are currently in the scheme, out of {formatCount(cca.facilities.records)} facility records, under {formatCount(cca.operatorsCurrentlyInScheme)} operator names.</p>
              <BarList rows={targets} label="Climate Change Agreement improvement targets for data centres" />
              <p className="insight-source">{external(cca.source.datasetUrl, "Environment Agency, Climate Change Agreements")}, sector DATC. Retrieved {formatDate(cca.source.retrieved)}. The bars are the relative improvement targets for the sector, in {cca.target.unit}, not savings already achieved. Operator names are trimmed and capitalisation is ignored. Different legal names, such as the several Vodafone companies, are not merged. The workbook records CO2e per target unit and period and does not publish a sector total, so none is shown. Facility addresses for this sector are withheld.</p>
            </article>
            <article className="insight-card wide">
              <h3>Not charted</h3>
              <p className="insight-deck">A national pipeline of permitted, under-construction and planned sites. The Environment Agency, SEPA, Natural Resources Wales and planning.data.gov.uk publish individual records, not a data-centre total. UK Power Networks publishes a pipeline for its own area only, charted below.</p>
              <p className="insight-source">The {external("https://commonslibrary.parliament.uk/research-briefings/cbp-10315/", "House of Commons Library briefing of 26 August 2025")} says there is no formal definition of a data centre and operators do not have to register. Contains public sector information licensed under the Open Government Licence v3.0. The NESO workbook is that organisation’s own publication.</p>
            </article>
          </div>
        </section>

        <section className="insight-section" aria-labelledby="ukpn-heading">
          <h2 id="ukpn-heading">The grid in London and the South East</h2>
          <div className="insight-grid">
            <article className="insight-card wide">
              <h3>How hard data centres draw on their connection</h3>
              <p className="insight-deck">Each half-hour, metered import divided by the site’s maximum import capacity, averaged by local hour. The line is almost flat: the busiest hour, {hour(swing.high.hour)}, is {new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 }).format(swing.points)} percentage points above the quietest, {hour(swing.low.hour)}.</p>
              <div className="insight-stats">
                <div><strong>{formatCount(profile.sites)}</strong><span>metered data centres, {formatCount(profile.sitesByType["Co-located"] ?? 0)} co-located and {formatCount(profile.sitesByType["Enterprise"] ?? 0)} enterprise</span></div>
                <div><strong>{formatPercent(profile.meanUtilisation)}</strong><span>mean share of maximum import capacity in use</span></div>
                <div><strong>{(profile.records / 1e6).toLocaleString("en-GB", { maximumFractionDigits: 2 })}m</strong><span>half-hours, {formatDate(profile.period.first)} to {formatDate(profile.period.last)}</span></div>
              </div>
              <ColumnList compact rows={demandHourRows(profile)} label="Mean data centre utilisation by hour of day" />
              <p className="insight-source">{external(profile.source.url, `UK Power Networks, ${profile.source.title}`)}, updated {formatDate(profile.source.modified)}. Hours are Europe/London. Sites are anonymised and the type is UKPN’s own estimate. The dataset describes the ratio as 0 to 1, yet {formatCount(profile.aboveOne.records)} half-hours at {formatCount(profile.aboveOne.sites)} sites are above 1; they are kept in the mean as published. A low ratio means the connection is sized well above use, not that the halls are empty. {ukpnCredit}</p>
            </article>
            <article className="insight-card">
              <h3>Year by year</h3>
              <p className="insight-deck">The same ratio by calendar year. {profile.byYear.at(-1)?.year} runs to {formatDate(profile.period.last)}.</p>
              <BarList rows={demandYearRows(profile)} label="Mean data centre utilisation by year" />
              <p className="insight-source">Mean of every half-hour in the year, all sites together, so a year with more half-hours from one site weighs it more.</p>
            </article>
            <article className="insight-card">
              <h3>Where UKPN is connecting data centres</h3>
              <p className="insight-deck">{formatMva(laTotals.pipelineMva * 1000)} in the pipeline against {formatMva(laTotals.operationalMva * 1000)} operational, across {formatCount(laTotals.areas)} local authorities. Pipeline means the customer has accepted a connection offer.</p>
              <BarList rows={localAuthorityRows(network, "pipelineMva")} label="Pipeline data centre capacity by local authority" />
              <p className="insight-source">{external(network.sources.dataCentresByLocalAuthority.url, `UK Power Networks, ${network.sources.dataCentresByLocalAuthority.title}`)}, updated {formatDate(network.sources.dataCentresByLocalAuthority.modified)}. Capacities are in MVA, aggregated by UKPN so no single site can be identified.</p>
            </article>
            <article className="insight-card">
              <h3>Import capacity used at the GSPs serving atlas sites</h3>
              <p className="insight-deck">{formatCount(energy.ukpn)} of {formatCount(energy.visible)} mapped sites sit inside a UK Power Networks grid supply point area, under {formatCount(network.gsps.length)} GSPs. The rest are served by other network operators.</p>
              <BarList rows={gspUtilisationRows(network)} label="Import capacity utilisation by grid supply point" />
              <p className="insight-source">{external(network.sources.gspOverview.url, `UK Power Networks, ${network.sources.gspOverview.title}`)}, updated {formatDate(network.sources.gspOverview.modified)}. Utilisation is UKPN’s ratio of observed demand to the technical or asset limit. The asset limit is indicative only. Technical limits green means curtailable connections can be offered ahead of reinforcement. A site sits in the GSP whose published area contains its map pin.</p>
            </article>
            <article className="insight-card">
              <h3>Committed large demand behind those GSPs</h3>
              <p className="insight-deck">{formatCount(demandTotals.atlasProjects)} committed demand projects of 5 MVA or more, {formatMva(demandTotals.atlasKva)} in total, wait to connect under the GSPs that serve atlas sites. UKPN-wide: {formatCount(demandTotals.allProjects)} projects, {formatMva(demandTotals.allKva)}.</p>
              <BarList rows={largeDemandRows(network)} label="Committed large demand by grid supply point" />
              <p className="insight-source">{external(network.sources.largeDemand.url, `UK Power Networks, ${network.sources.largeDemand.title}`)}, updated {formatDate(network.sources.largeDemand.modified)}. Projects are anonymised and the list does not say which are data centres, so this is all large demand, not a data-centre count. Battery storage rows are excluded. Requested capacities are rounded by UKPN.</p>
            </article>
            <article className="insight-card">
              <h3>Carbon intensity where it is published</h3>
              <p className="insight-deck">Mean blended intensity, {windowLabel(network.carbonWindow)}. {formatCount(carbonRows(network).length)} of the {formatCount(network.gsps.length)} GSPs have values; London Power Networks GSPs are not in this beta dataset.</p>
              <BarList rows={carbonRows(network)} label="Blended carbon intensity by grid supply point" />
              <p className="insight-source">{external(network.sources.carbon.url, `UK Power Networks, ${network.sources.carbon.title}`)} (beta). Local generation weighted with NESO’s regional forecast for power imported from transmission. Licence-area averages over the same window: EPN {network.licenceAreaCarbon.EPN !== null && network.licenceAreaCarbon.EPN !== undefined ? formatCarbon(network.licenceAreaCarbon.EPN) : "not published"}, SPN {network.licenceAreaCarbon.SPN !== null && network.licenceAreaCarbon.SPN !== undefined ? formatCarbon(network.licenceAreaCarbon.SPN) : "not published"}. Half-hours without a blended value are left out, so a GSP with few values can swing.</p>
            </article>
            <article className="insight-card">
              <h3>The connections queue after reform</h3>
              <p className="insight-deck">Distributed energy capacity in UKPN’s May 2025 pipeline, by what has happened to it since. Generation and storage, not data centres.</p>
              <BarList rows={queueRows(network)} label="UK Power Networks connections queue by status" />
              <p className="insight-source">{external(network.sources.queue.url, `UK Power Networks, ${network.sources.queue.title}`)}, updated {formatDate(network.sources.queue.modified)}, row “UKPN”. Contracted MW as published.</p>
            </article>
            <article className="insight-card">
              <h3>New demand connection interest</h3>
              <p className="insight-deck">Demand applications at primary and grid substations, 16 September 2025 to 31 March 2026, by status. Any customer, not only data centres.</p>
              <BarList rows={ltdsRows(network)} label="LTDS Table 6 demand applications by status" />
              <p className="insight-source">{external(network.sources.ltds6.url, `UK Power Networks, ${network.sources.ltds6.title}`)}, updated {formatDate(network.sources.ltds6.modified)}. Counts of applications. The table also gives a capacity but no unit, so capacity is not charted.</p>
            </article>
            <article className="insight-card wide">
              <h3>Every GSP serving an atlas site</h3>
              <div className="insight-table-wrap"><table className="insight-table">
                <thead><tr><th>Grid supply point</th><th className="num">Atlas sites</th><th className="num">Import used</th><th className="num">Peak / asset limit</th><th>Technical limits</th><th className="num">Large demand</th><th className="num">GB peak forecast</th><th className="num">Carbon</th></tr></thead>
                <tbody>{network.gsps.map(gsp => <tr key={gsp.name}>
                  <td>{gsp.name}</td>
                  <td className="num">{formatCount(gsp.atlasSites)}</td>
                  <td className="num">{gsp.overview?.importUtilisationPercent !== null && gsp.overview?.importUtilisationPercent !== undefined ? `${gsp.overview.importUtilisationPercent.toFixed(0)}%` : "–"}</td>
                  <td className="num">{gsp.overview?.maxObservedMw !== null && gsp.overview?.maxObservedMw !== undefined && gsp.overview.assetImportLimitMw !== null ? `${formatMw(gsp.overview.maxObservedMw)} / ${formatMw(gsp.overview.assetImportLimitMw)}` : "–"}</td>
                  <td>{gsp.overview?.technicalLimitsAvailable?.toLowerCase() ?? "–"}</td>
                  <td className="num">{gsp.largeDemand.largeDemand.projects ? `${formatCount(gsp.largeDemand.largeDemand.projects)} · ${formatMva(gsp.largeDemand.largeDemand.kva)}` : "–"}</td>
                  <td className="num">{gsp.gbPeakForecastMw && gsp.gbPeakForecastMw.first.mw !== null && gsp.gbPeakForecastMw.last.mw !== null ? `${formatMw(gsp.gbPeakForecastMw.first.mw)} → ${formatMw(gsp.gbPeakForecastMw.last.mw)}` : "–"}</td>
                  <td className="num">{gsp.carbon?.blendedMean !== null && gsp.carbon?.blendedMean !== undefined ? formatCarbon(gsp.carbon.blendedMean) : "–"}</td>
                </tr>)}</tbody>
              </table></div>
              <p className="insight-source">A dash means UKPN publishes no value for that GSP. GB peak forecast is UKPN’s distribution demand at the GB peak, active power, {network.gsps.find(g => g.gbPeakForecastMw)?.gbPeakForecastMw?.first.year} to {network.gsps.find(g => g.gbPeakForecastMw)?.gbPeakForecastMw?.last.year}, from {external(network.sources.gspInsights.url, network.sources.gspInsights.title)}; it excludes transmission-connected customers, so it can sit well below the observed peak. Large demand is committed projects of 5 MVA or more, any use. {ukpnCredit}</p>
            </article>
          </div>
        </section>

        <section className="insight-section" aria-labelledby="epc-heading">
          <h2 id="epc-heading">Energy certificates</h2>
          <div className="insight-grid">
            <article className="insight-card">
              <h3>Matched to a certificate</h3>
              <p className="insight-deck">Every mapped site with a postcode was searched in the non-domestic EPC and display energy certificate registers, which cover England and Wales. A certificate is attached only when its address clearly is the data centre building.</p>
              <div className="insight-stats">
                <div><strong>{formatCount(energy.certificates)}</strong><span>of {formatCount(energy.visible)} mapped sites matched</span></div>
                <div><strong>{formatCount(energy.certificateCount)}</strong><span>certificates attached</span></div>
                <div><strong>{formatCount(energy.decs)}</strong><span>{energy.decs === 1 ? "site has" : "sites have"} a display energy certificate</span></div>
              </div>
              <p className="insight-source">{external(certs.source.url, certs.source.name)}, searched {formatDate(certs.retrieved)}. {formatCount(certs.coverage.withCandidates)} of {formatCount(certs.coverage.searched)} postcodes returned at least one certificate; most belonged to neighbours, other tenants or single floors and were not used. Each match was reviewed by hand. Contains public sector information licensed under the Open Government Licence v3.0.</p>
            </article>
            <article className="insight-card">
              <h3>EPC band of the latest certificate</h3>
              <p className="insight-deck">One certificate per matched site: the most recent non-domestic EPC. An EPC rates the building as modelled, not the IT load.</p>
              <BarList rows={bands} label="Latest EPC band per matched site" />
              <p className="insight-source">Asset ratings come from the building model (SBEM) and the band from that rating. Some certificates are expired and are shown as such on the facility page. Display energy certificates rate metered use and are listed separately on the facility page.</p>
            </article>
          </div>
        </section>
      </main>
    </div>;
  } finally { context.close(); }
}
