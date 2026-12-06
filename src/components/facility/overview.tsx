import { ArrowUpRight, Check, Building2, Calendar, Cable, Gauge, Landmark, ShieldCheck, Zap, Ruler } from "lucide-react";
import type { ReactNode } from "react";
import Link from "next/link";
import { glanceKeys, type ResearchFact, type ResearchProfile } from "@/domain/research/profile";
import type { EnergyFact } from "@/domain/energy";

type GlanceKey = (typeof glanceKeys)[number];
export const glanceLabels: Record<GlanceKey, string> = {
  itPower: "IT power", totalPower: "Power capacity", space: "Space", opened: "Opened", tier: "Tier", carrierNeutral: "Carrier-neutral",
};
const glanceIcons: Record<GlanceKey, ReactNode> = {
  itPower: <Zap size={14} aria-hidden="true" />, totalPower: <Gauge size={14} aria-hidden="true" />, space: <Ruler size={14} aria-hidden="true" />,
  opened: <Calendar size={14} aria-hidden="true" />, tier: <ShieldCheck size={14} aria-hidden="true" />, carrierNeutral: <Cable size={14} aria-hidden="true" />,
};

export function Citations({ fact, profile }: { fact: ResearchFact; profile: ResearchProfile }) {
  return <span className="fact-citations">{fact.sourceIds.map(id => {
    const source = profile.sources.find(s => s.id === id)!;
    return <a key={id} href={source.url} target="_blank" rel="noreferrer" title={source.title} aria-label={`Source for ${fact.label}: ${source.title}`}><ArrowUpRight size={12} /></a>;
  })}</span>;
}

/** Verified key facts in At a glance order. */
export function glanceFacts(facts: ResearchFact[]) {
  return glanceKeys.flatMap(key => facts.filter(f => f.glance === key).map(fact => ({ key, fact })));
}

export function GlanceRows({ facts, profile }: { facts: ResearchFact[]; profile: ResearchProfile }) {
  return <>{glanceFacts(facts).map(({ key, fact }) => <div key={fact.id} className="profile-glance-fact">
    <dt>{glanceIcons[key]}{glanceLabels[key]}</dt>
    <dd>{fact.value}<Citations fact={fact} profile={profile} /></dd>
  </div>)}</>;
}

function FactValue({ fact, profile }: { fact: ResearchFact; profile: ResearchProfile }) {
  if (!fact.items) return <>{fact.value}<Citations fact={fact} profile={profile} /></>;
  return <ul className="profile-tags">{fact.items.map(item => <li key={item}>{item}</li>)}<li className="profile-tags-source"><Citations fact={fact} profile={profile} /></li></ul>;
}

/** A row whose label only repeats its section heading shows the value alone, full width. */
function FactRows({ rows, title, profile }: { rows: ResearchFact[]; title: string; profile: ResearchProfile }) {
  return <dl className="profile-facts">{rows.map(f => f.label.toLowerCase() === title.toLowerCase() || title.toLowerCase().startsWith(f.label.toLowerCase() + " ")
    ? <div key={f.id} className="profile-fact-wide"><dt className="sr-only">{f.label}</dt><dd><FactValue fact={f} profile={profile} /></dd></div>
    : <div key={f.id}><dt>{f.label}</dt><dd><FactValue fact={f} profile={profile} /></dd></div>)}</dl>;
}

/** Overview groups in reading order: what is offered, how it connects, what is certified, energy, and background. */
const groups: { category: ResearchFact["category"]; title: string; icon: ReactNode }[] = [
  { category: "Connectivity", title: "Connectivity", icon: <Cable size={16} aria-hidden="true" /> },
  { category: "Compliance", title: "Certifications & permits", icon: <ShieldCheck size={16} aria-hidden="true" /> },
  { category: "Sustainability", title: "Energy & sustainability", icon: <Zap size={16} aria-hidden="true" /> },
  { category: "History", title: "History & campus", icon: <Building2 size={16} aria-hidden="true" /> },
  { category: "Company", title: "Operating company", icon: <Landmark size={16} aria-hidden="true" /> },
];

/** UK Power Networks and EPC/DEC facts, each with its own source link. */
export function EnergyBlock({ grid, certificates }: { grid: EnergyFact[]; certificates: { basis: string; note?: string; facts: EnergyFact[] } | null }) {
  if (!grid.length && !certificates) return null;
  const row = (fact: EnergyFact) => <div key={`${fact.label}-${fact.sourceUrl}`}><dt>{fact.label}</dt><dd>{fact.value}<span className="fact-citations"><a href={fact.sourceUrl} target="_blank" rel="noreferrer" title={fact.sourceTitle} aria-label={`Source for ${fact.label}: ${fact.sourceTitle}`}><ArrowUpRight size={12} /></a></span></dd></div>;
  return <>
    {grid.length > 0 && <section className="profile-block"><h2><Gauge size={16} aria-hidden="true" />Grid connection</h2>
      <dl className="profile-facts">{grid.map(row)}</dl>
      <p className="profile-note">Where the map pin falls in UK Power Networks’ published supply areas. The site’s actual connection point is not published. Contains data from UK Power Networks, CC BY 4.0.</p>
    </section>}
    {certificates && <section className="profile-block"><h2><Zap size={16} aria-hidden="true" />Energy certificates</h2>
      <dl className="profile-facts">{certificates.facts.map(row)}</dl>
      <p className="profile-note">{certificates.basis}{certificates.note ? ` ${certificates.note}` : ""} From the Energy Performance of Buildings Register, Open Government Licence v3.0.</p>
    </section>}
  </>;
}

/** The homes-equivalent of the site's one sourced power figure: the fact's own source and the Ofgem factor. */
export function HomesBlock({ sentence, fact, profile, certificate, factor }: {
  sentence: string;
  fact: ResearchFact | null;
  profile: ResearchProfile | null;
  certificate: { url: string; title: string } | null;
  factor: { url: string; title: string };
}) {
  return <section className="profile-block"><h2><Gauge size={16} aria-hidden="true" />How many homes?</h2>
    <dl className="profile-facts"><div>
      <dt>Homes-equivalent electricity</dt>
      <dd>{sentence}
        {fact && profile && <Citations fact={fact} profile={profile} />}
        {certificate && <span className="fact-citations"><a href={certificate.url} target="_blank" rel="noreferrer" title={certificate.title} aria-label={`Source: ${certificate.title}`}><ArrowUpRight size={12} /></a></span>}
        <span className="fact-citations"><a href={factor.url} target="_blank" rel="noreferrer" title={factor.title} aria-label={`Typical home: ${factor.title}`}><ArrowUpRight size={12} /></a></span>
      </dd>
    </div></dl>
    <p className="profile-note">A ceiling for capacity figures: it assumes the site draws that power all year. The typical home is Ofgem’s medium electricity value. <Link href="/insights/homes">How we calculated this</Link>.</p>
  </section>;
}

export function FacilityOverview({ facts, profile, fallbackDescription, aliases, energy }: { facts: ResearchFact[]; profile: ResearchProfile | null; fallbackDescription: string | null; aliases: string[]; energy?: ReactNode }) {
  const overview = facts.filter(f => f.section === "overview");
  const summaries = overview.filter(f => f.category === "Summary");
  const services = facts.filter(f => f.category === "Services");
  const keySpecs = facts.filter(f => f.section === "specs" && !["Summary", "Services"].includes(f.category));
  const shown = new Set([...summaries, ...services].map(f => f.id));
  return <>
    <h2>About this facility</h2>
    {profile && summaries.map(f => <p className="profile-summary" key={f.id}>{f.value}<Citations fact={f} profile={profile} /></p>)}
    {!summaries.length && fallbackDescription && <p className="profile-summary">{fallbackDescription}</p>}
    {profile && services.length > 0 && <section className="profile-block"><h2><Check size={16} aria-hidden="true" />Services</h2>
      {services.every(f => !f.items) && services.length > 1
        ? <div className="profile-services">{services.map(f => <span key={f.id}><Check size={14} />{f.value}<Citations fact={f} profile={profile} /></span>)}</div>
        : <FactRows rows={services} title="Services" profile={profile} />}
    </section>}
    {profile && groups.map(group => {
      const rows = overview.filter(f => f.category === group.category && !shown.has(f.id));
      return rows.length > 0 && <section className="profile-block" key={group.category}><h2>{group.icon}{group.title}</h2>
        <FactRows rows={rows} title={group.title} profile={profile} />
      </section>;
    })}
    {profile && overview.some(f => !shown.has(f.id) && !groups.some(g => g.category === f.category)) && <section className="profile-block"><h2>More about this site</h2>
      <dl className="profile-facts">{overview.filter(f => !shown.has(f.id) && !groups.some(g => g.category === f.category)).map(f => <div key={f.id}><dt>{f.label}</dt><dd><FactValue fact={f} profile={profile} /></dd></div>)}</dl>
    </section>}
    {energy}
    {profile && keySpecs.length > 0 && <section className="profile-block"><h2><Gauge size={16} aria-hidden="true" />Key specifications</h2><dl className="profile-specs">{keySpecs.map(f => <div key={f.id}><dt>{f.label}</dt><dd><FactValue fact={f} profile={profile} /></dd></div>)}</dl></section>}
    {aliases.length ? <p className="profile-note">Also known as: {aliases.join(", ")}</p> : null}
  </>;
}
