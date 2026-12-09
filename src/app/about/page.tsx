import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, Globe2 } from "lucide-react";
import { GithubLink } from "@/components/layout/github-link";
import { openRepository } from "@/data";
import { coverage } from "@/domain/countries";
import { contributingUrl, correctionContacts, ogImages, repoUrl, siteName } from "@/lib/site";
import { addSiteUrl, issueFormUrl, issueForms } from "@/lib/contribute";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const title = "About and sources";
const description = "What the UK Data Center Atlas covers, how each data centre is checked against operator and UK government sources, when it was last updated and how to report a correction.";
export const metadata: Metadata = {
  title, description, alternates: { canonical: "/about" },
  openGraph: { type: "website", siteName, locale: "en_GB", url: "/about", title: `${title} | ${siteName}`, description, images: [ogImages.home] },
};
const formatDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const external = (href: string, label: string) => <a href={href} target="_blank" rel="noreferrer">{label}<ArrowUpRight size={12} aria-hidden="true" /></a>;

async function loadStats() {
  if (!coverage) return null;
  const context = openRepository();
  try {
    const filters = { countryCode: coverage.code, mappedOnly: true };
    const [all, options, building, planned] = await Promise.all([
      context.repository.list(filters, { pageSize: 1 }),
      context.repository.getFilterOptions(filters),
      context.repository.list({ ...filters, status: "under-construction" }, { pageSize: 1 }),
      context.repository.list({ ...filters, status: "planned" }, { pageSize: 1 }),
    ]);
    return { sites: all.total, operators: options.operators.length, places: options.cities.length, building: building.total, planned: planned.total };
  } finally { context.close(); }
}

export default async function AboutPage() {
  const stats = await loadStats();
  return <div className="profile-page">
    <header className="atlas-header"><Link className="wordmark" href="/"><Globe2 size={20} /><span>Data Center <strong>Atlas</strong></span></Link><nav className="header-nav" aria-label="Site"><Link href="/insights">Insights</Link><Link className="profile-back" href="/"><ArrowLeft size={14} />Back to map</Link><GithubLink /></nav></header>
    <main className="profile-main about-main">
      <p className="eyebrow">ABOUT &amp; SOURCES</p>
      <h1>A UK data centre atlas, built from official sources</h1>
      <p className="about-lead">Data Center Atlas maps the data centres of the {coverage?.name ?? "world"} on one searchable map. Every site shown has its name, operator and address checked against the operator’s own website or a UK government record, and every facility page links to that source.</p>
      {stats && <dl className="about-stats">
        <div><dt>Sites on the map</dt><dd>{stats.sites}</dd></div>
        <div><dt>Operators</dt><dd>{stats.operators}</dd></div>
        <div><dt>Towns and cities</dt><dd>{stats.places}</dd></div>
        <div><dt>Last reviewed</dt><dd>{formatDate(coverage!.reviewedAt)}</dd></div>
      </dl>}

      <section className="about-section"><h2>What is covered</h2>
        <ul>
          <li>Colocation, wholesale and hyperscale data centres in England, Scotland, Wales and Northern Ireland, from London campuses to regional sites.</li>
          <li>Enterprise and cloud sites where the operator or a government record publishes the address, such as Amazon Web Services sites from Environment Agency permits.</li>
          {stats && (stats.building > 0 || stats.planned > 0) ? <li>A few sites that are under construction ({stats.building}) or planned ({stats.planned}). They appear only with an official source, and are labelled with their status.</li> : <li>Sites under construction or planned appear only with an official source, and are labelled with their status.</li>}
        </ul>
        <p>Not included: offices and headquarters, network points of presence and cable landing stations, property owners and investors, closed sites, tenants inside another listed building, and sites with no published address. Microsoft, for example, does not publish the addresses of its UK data centres, so none are shown.</p>
      </section>

      <section className="about-section"><h2>How each site is checked</h2>
        <ol>
          <li><strong>Official source.</strong> The name, operator and street address come from the operator’s own website or PDF, or from a UK government record: the {external("https://environment.data.gov.uk/public-register", "Environment Agency public register")} (permits for data centre generators) or a council planning portal.</li>
          <li><strong>Directories are leads only.</strong> Commercial data centre directories were used to find candidates, never as the source of a fact.</li>
          <li><strong>Map pin.</strong> Each pin sits at the centre of the official address’s postcode ({external("https://postcodes.io/", "postcodes.io")}, built on ONS and Ordnance Survey open data), so it can be a short distance from the building. Where an official source places the site more exactly (an Environment Agency permit grid reference, or the operator’s own map), the pin uses that instead, and the facility’s Location tab says which. Sites that share one point share one marker, which lists them all. Nothing is placed at a city centre or an invented point.</li>
          <li><strong>Reviewed, not deleted.</strong> Records that turned out to be duplicates, offices, closed sites or unverifiable are hidden from the map. They can return once an official source confirms them.</li>
        </ol>
        <p>Facilities marked <em>Source-verified</em> also have researched specifications, each with its own citation. Other technical fields may be incomplete.</p>
      </section>

      <section className="about-section" id="contribute"><h2>Corrections and additions welcome</h2>
        <p>Spotted a missing site, a closed one or a wrong address? Corrections and new sites are welcome, and you don’t need to know Git: each facility page has a <strong>Report an error</strong> link, and you can {external(addSiteUrl, "add a data center")} or {external(issueFormUrl(issueForms.reportError), "report a data error")} through a short form on GitHub (a free GitHub account is needed).</p>
        <p>Every report needs a link to an official source: the operator’s page or PDF, a planning application or a permit record. A maintainer checks each one against that source before anything changes on the map; reports without an official source, or based only on industry directories, are not applied. If you’d rather not use GitHub, send the facility’s page link and the source to:</p>
        <p className="about-contacts">{correctionContacts.map(c => <span key={c.url}>{external(c.url, c.label)}</span>)}</p>
        <p>The code and data are on {external(repoUrl, "GitHub")}, and pull requests are welcome: fix a facility with a source link, add a missing UK site or improve a chart. {external(contributingUrl, "How to contribute")}.</p>
      </section>

      <section className="about-section"><h2>Credits</h2>
        <ul>
          <li>The starting list of sites came from {external("https://github.com/Ringmast4r/Global-Data-Center-Map", "Data centers © Ringmast4r — Global-Data-Center-Map")}. Each UK record from it was reviewed: names, operators and addresses were corrected from official sources, and its pins replaced with postcode locations.</li>
          <li>Permit records: contains public sector information licensed under the {external("https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/", "Open Government Licence v3.0")}.</li>
          <li>Insights and stories: contains data from the {external("https://ukpowernetworks.opendatasoft.com/", "UK Power Networks Open Data Portal")}, licensed under {external("https://creativecommons.org/licenses/by/4.0/", "CC BY 4.0")}. DESNZ, Environment Agency, Ofgem, energy-certificate and Companies House figures: public sector information licensed under the Open Government Licence v3.0. The NESO 10 Year Outlook workbook is NESO’s own publication. Ownership parents from the Global LEI Index (GLEIF, CC0). Every dataset is listed, with downloads, on <Link href="/data">the data page</Link>.</li>
          <li>Postcode locations: contains OS data © Crown copyright and database right; contains ONS data © Crown copyright and database right.</li>
          <li>Map: {external("https://openfreemap.org/", "OpenFreeMap")}, © OpenMapTiles, data © {external("https://www.openstreetmap.org/copyright", "OpenStreetMap contributors")}.</li>
          <li>Tables on <Link href="/insights">/insights</Link> are built with {external("https://www.ag-grid.com", "AG Grid Community")} (MIT licence).</li>
        </ul>
        <p className="builder-note">Built by {external("https://twitter.com/msefaoruc", "Sefa Oruc")}. Not affiliated with any operator listed.</p>
      </section>
      <Link className="detail-cta about-cta" href="/">Explore the map</Link>
    </main>
  </div>;
}
