import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, Globe2 } from "lucide-react";
import { BarList, ColumnList, SplitBar } from "@/components/insights/charts";
import { openRepository } from "@/data";
import { loadAtlasInsights } from "@/data/insights";
import cca from "@/data/insights/snapshots/cca-data-centres.json";
import desnz from "@/data/insights/snapshots/desnz-gb-electricity.json";
import neso from "@/data/insights/snapshots/neso-data-centre-demand.json";
import type { AtlasInsights } from "@/domain/insights";
import { ccaTargetRows, desnzAreaRows, desnzYearRows, formatGridShare, formatTwh, nesoDemandRows } from "@/domain/official-figures";
import { formatCount, formatMegawatts, megawattDigits } from "@/domain/header-stats";
import { ogImages, siteName } from "@/lib/site";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const title = "UK data centre insights";
const description = "Charts of the UK data centres on the Atlas, and official figures from DESNZ, NESO and the Environment Agency's Climate Change Agreements.";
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
    const atlas = await loadAtlasInsights(context.repository);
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
              <p className="insight-deck">UK Power Networks publishes anonymised half-hourly utilisation for data centres in its licence areas, from 1 January 2023, and the Greater London Authority lists that dataset. On {formatDate(desnz.source.retrieved)} the catalogue could be read, the records API refused access, and the CSV export came back with a header and no rows. No load shape was calculated from an empty file.</p>
              <p className="insight-source">A pipeline of permitted, under-construction and planned sites is not charted either. The Environment Agency, SEPA, Natural Resources Wales and planning.data.gov.uk publish individual records, not a data-centre total. The {external("https://commonslibrary.parliament.uk/research-briefings/cbp-10315/", "House of Commons Library briefing of 26 August 2025")} says there is no formal definition of a data centre and operators do not have to register. Contains public sector information licensed under the Open Government Licence v3.0. The NESO workbook is that organisation’s own publication.</p>
            </article>
          </div>
        </section>
      </main>
    </div>;
  } finally { context.close(); }
}
