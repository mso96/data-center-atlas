import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft, Menu } from "lucide-react";
import { GithubLink } from "@/components/layout/github-link";

export type SiteSection = "insights" | "timeline" | "quiz" | "ownership" | "about";

/** Plain data, so the client explorer header does not pull in the stories module.
 * "Ownership" leads to the ownership overview story ("Who owns the UK's internet?"): it charts who controls the traced
 * sites, and its table links every site to its owner tree (#ownership). Kept equal to storyPaths.ownership by a test. */
export const siteLinks: readonly { id: SiteSection; href: string; label: string }[] = [
  { id: "insights", href: "/insights", label: "Insights" },
  { id: "timeline", href: "/timeline", label: "Timeline" },
  { id: "quiz", href: "/quiz", label: "Quiz" },
  { id: "ownership", href: "/insights/who-owns-uk-internet", label: "Ownership" },
  { id: "about", href: "/about", label: "About & sources" },
];

/** `map`: omit on the map itself; `{ href }` shows "Map", `{ href, back: true }` shows "Back to map" (keeps the explorer query). */
export interface SiteNavProps { current?: SiteSection; map?: { href: string; back?: boolean }; before?: ReactNode }

function Links({ current, map }: SiteNavProps) {
  return <>
    {map && (map.back ? <Link className="profile-back" href={map.href}><ArrowLeft size={14} aria-hidden="true" />Back to map</Link> : <Link href={map.href}>Map</Link>)}
    {siteLinks.map(link => <Link key={link.id} href={link.href} aria-current={link.id === current ? "page" : undefined}>{link.label}</Link>)}
  </>;
}

/** The site header nav shared by every page. Inline links on wide screens; a compact "Menu" disclosure on narrow ones,
 * so nothing wraps or overflows. Both copies are in the markup; CSS shows exactly one (display:none hides the other from assistive tech too). */
export function SiteNav(props: SiteNavProps) {
  return <nav className="header-nav" aria-label="Site">
    {props.before}
    <div className="header-links"><Links {...props} /></div>
    <details className="header-menu">
      <summary><Menu size={14} aria-hidden="true" />Menu</summary>
      <div className="header-menu-panel"><Links {...props} /></div>
    </details>
    <GithubLink />
  </nav>;
}
