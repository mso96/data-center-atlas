import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Download, Globe2 } from "lucide-react";
import { GithubLink } from "@/components/layout/github-link";
import type { ReactNode } from "react";
import { ogImages, siteName } from "@/lib/site";

type OgImage = (typeof ogImages)[keyof typeof ogImages];

/** Open Graph and Twitter metadata for a story URL. The description carries the headline numbers. */
export function storyMetadata({ path, title, description, image }: { path: string; title: string; description: string; image: OgImage }): Metadata {
  return {
    title, description, alternates: { canonical: path },
    openGraph: { type: "article", siteName, locale: "en_GB", url: path, title: `${title} | ${siteName}`, description, images: [image] },
    twitter: { card: "summary_large_image", title: `${title} | ${siteName}`, description, images: [image.url] },
  };
}

/** Sources, definitions and the arithmetic, closed by default at the very bottom of a page so the story reads first.
 * Native <details> keeps it keyboard- and screen-reader-accessible with no script. */
export function Methodology({ children, title = "How we calculated this", id = "how-we-calculated", dataset }: { children: ReactNode; title?: string; id?: string; dataset?: string }) {
  return <details className="methodology" id={id}>
    <summary>{title}</summary>
    <div className="methodology-body">
      <p><Link className="methodology-data-link" href={dataset ? `/data#${dataset}` : "/data"}><Download size={14} aria-hidden="true" />Download the data behind this page (CSV or JSON)</Link></p>
      {children}
    </div>
  </details>;
}

export function StoryPage({ children, demo }: { children: ReactNode; demo: boolean }) {
  return <div className="profile-page">
    <header className="atlas-header">
      <Link className="wordmark" href="/" aria-label="Data Center Atlas home"><Globe2 size={20} strokeWidth={1.4} /><span>Data Center <strong>Atlas</strong></span></Link>
      <nav className="header-nav" aria-label="Site"><Link href="/">Map</Link><Link href="/insights">Insights</Link><Link href="/about">About &amp; sources</Link><GithubLink /></nav>
    </header>
    <main className="profile-main insights-main">
      <p className="story-back"><Link href="/insights"><ArrowLeft size={14} aria-hidden="true" />All UK data centre insights</Link></p>
      {demo && <p className="insight-demo">The Atlas figures on this page use the demo facilities, not the UK import. The published snapshots are real.</p>}
      {children}
    </main>
  </div>;
}
