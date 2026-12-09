import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, Download, Globe2 } from "lucide-react";
import { GithubLink } from "@/components/layout/github-link";
import { openRepository } from "@/data";
import { downloadPath, formats, loadAllDatasets } from "@/data/downloads";
import { formatCount } from "@/domain/header-stats";
import { ogImages, siteName } from "@/lib/site";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const title = "The data behind the stories";
const description = "Every dataset behind the Data Center Atlas stories, in plain English: what it is, where it comes from, its licence, and a CSV or JSON download.";
export const metadata: Metadata = {
  title, description, alternates: { canonical: "/data" },
  openGraph: { type: "website", siteName, locale: "en_GB", url: "/data", title: `${title} | ${siteName}`, description, images: [ogImages.home] },
};

const formatDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export default async function DataPage() {
  const context = openRepository();
  try {
    const datasets = await loadAllDatasets(context.repository);
    return <div className="profile-page">
      <header className="atlas-header">
        <Link className="wordmark" href="/" aria-label="Data Center Atlas home"><Globe2 size={20} strokeWidth={1.4} /><span>Data Center <strong>Atlas</strong></span></Link>
        <nav className="header-nav" aria-label="Site"><Link href="/">Map</Link><Link href="/insights">Insights</Link><Link href="/about">About &amp; sources</Link><GithubLink /></nav>
      </header>
      <main className="profile-main insights-main">
        <p className="eyebrow">OPEN DATA</p>
        <h1>{title}</h1>
        <p className="insights-lead">Every chart on the <Link href="/insights">insights pages</Link> is built from these tables. Download them as CSV (opens in Excel or Google Sheets) or JSON. Please credit the source and keep the licence shown with each one.</p>
        {context.mode === "demo" && <p className="insight-demo">This server runs on demo facilities, so the facilities download is the demo list. The other downloads are the published snapshots.</p>}
        <ul className="dataset-list">
          {datasets.map(dataset => <li key={dataset.id} className="dataset" id={dataset.id}>
            <div className="dataset-text">
              <h2>{dataset.title}</h2>
              <p>{dataset.description}</p>
              <dl className="dataset-meta">
                <div><dt>Rows</dt><dd>{formatCount(dataset.rows.length)}</dd></div>
                <div><dt>Source</dt><dd><a href={dataset.source.url} target="_blank" rel="noreferrer">{dataset.source.name}<ArrowUpRight size={12} aria-hidden="true" /></a></dd></div>
                <div><dt>Licence</dt><dd>{dataset.licence}</dd></div>
                <div><dt>{dataset.retrieved ? "Retrieved" : "Updated"}</dt><dd>{dataset.retrieved ? formatDate(dataset.retrieved) : "Live: the sites on the map today"}</dd></div>
                <div><dt>Used in</dt><dd>{dataset.usedIn}</dd></div>
              </dl>
            </div>
            <div className="dataset-downloads">
              {formats.map(format => <a key={format} className="dataset-download" href={downloadPath(dataset.id, format)} download
                aria-label={`Download ${dataset.title} as ${format.toUpperCase()}`}><Download size={14} aria-hidden="true" />{format.toUpperCase()}</a>)}
            </div>
          </li>)}
        </ul>
        <p className="insight-source">Full credits for the map itself are on <Link href="/about">About &amp; sources</Link>.</p>
      </main>
    </div>;
  } finally { context.close(); }
}
