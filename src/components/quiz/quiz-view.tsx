"use client";
/** "How foreign is your internet?": pick services, see who owns the UK sites of the providers they run on.
 * The selection lives in the URL (?s=netflix,monzo&low=1), so a shared link shows the same result, server-rendered. */
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { useMemo, useState } from "react";
import { BarList } from "@/components/insights/charts";
import {
  categoryLabels, classLabels, formatShare, linkCounts, NOT_TRACED, quizCategories, quizPath, resultSentence, scoreQuiz,
  type OwnershipClass, type ProviderOwnership, type QuizConfidence, type QuizData, type QuizHosting, type QuizService,
} from "@/domain/quiz";
import { QuizShare } from "./quiz-share";

export const confidenceRule = "Links marked “lower confidence” rest on indirect sources (an ad platform, analytics, or the wider group rather than the service), so they are left out of the percentages unless you switch them on; “medium” marks press reports, partner case studies, or older or partial first-party sources.";

const tones: Record<OwnershipClass, string> = {
  foreign: "#F97316", uk: "#E5E5E5", "no-controller": "#8A8A8A", shared: "#FDBA74", "not-stated": "#5C5C5C", "not-traced": "#404040", "no-uk-site": "repeating-linear-gradient(135deg, #5C5C5C 0 2px, #141414 2px 6px)",
};

export function ConfidenceBadge({ confidence, counted = true }: { confidence: QuizConfidence; counted?: boolean }) {
  if (confidence === "high") return null;
  return <span className={`quiz-badge ${confidence}`}>{confidence === "low" ? "lower confidence" : "medium"}{!counted && " · not counted"}</span>;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "has 12 UK sites in the Atlas (5 operational), owned by Amazon.Com, Inc. (United States)". */
function providerFact(owned: ProviderOwnership): string {
  if (!owned.sites.length) return `${owned.name}: no UK site in the Atlas.`;
  const operational = owned.sites.filter(site => site.status === "operational").length;
  const head = `${owned.name} has ${plural(owned.sites.length, "UK site")} in the Atlas (${operational} operational)`;
  if (owned.parts[0]?.country === NOT_TRACED) return `${head}; their owner is not traced in the ownership data.`;
  const owners = owned.parts.map(part => `${part.owner} (${part.ownerCountry})`);
  const untraced = owned.sites.length - owned.tracedSites;
  return `${head}, owned by ${[...new Set(owners)].join(" and ")}${untraced ? `; ${plural(untraced, "site")} not traced` : ""}.`;
}

const shortUrl = (url: string) => {
  try { const u = new URL(url); const rest = `${u.pathname}${u.search}`.replace(/\/$/, ""); return `${u.hostname.replace(/^www\./, "")}${rest.length > 48 ? `${rest.slice(0, 46)}…` : rest}`; } catch { return url; }
};

function HostingLink({ hosting, owned, counted }: { hosting: QuizHosting; owned: ProviderOwnership; counted: boolean }) {
  return <li className={counted ? "quiz-link" : "quiz-link is-uncounted"}>
    <p className="quiz-link-head"><strong>{owned.name}</strong><ConfidenceBadge confidence={hosting.confidence} counted={counted} /></p>
    <p className="quiz-link-claim">{hosting.claim}</p>
    <p className="quiz-link-fact">{providerFact(owned)}</p>
    {owned.sites.length > 0 && <details className="quiz-sites">
      <summary>{owned.sites.length === 1 ? "The site" : `The ${owned.sites.length} sites`}</summary>
      <ul>{owned.sites.map(site => <li key={site.id}><Link href={site.path}>{site.name}</Link>{site.status && <span> · {site.status.replace(/-/g, " ")}</span>}</li>)}</ul>
    </details>}
    <ul className="quiz-sources" aria-label={`Sources for ${owned.name}`}>
      {hosting.sources.map(source => <li key={source.url}><a href={source.url} target="_blank" rel="noreferrer">{shortUrl(source.url)}<ArrowUpRight size={11} aria-hidden="true" /></a><span>{source.note}</span></li>)}
    </ul>
  </li>;
}

export function ServiceCard({ service, providers, includeLow }: { service: QuizService; providers: Readonly<Record<string, ProviderOwnership>>; includeLow: boolean }) {
  return <article className="quiz-service">
    <h3>{service.name}<ConfidenceBadge confidence={service.confidence} /></h3>
    <ul className="quiz-links">{service.hosting.map(hosting => <HostingLink key={hosting.provider} hosting={hosting} owned={providers[hosting.provider]} counted={linkCounts(hosting, includeLow)} />)}</ul>
    {service.note && <p className="quiz-service-note">{service.note}</p>}
  </article>;
}

export function QuizView({ data, providers, initialSelected, initialIncludeLow, origin }: {
  data: QuizData; providers: Record<string, ProviderOwnership>; initialSelected: string[]; initialIncludeLow: boolean; origin: string;
}) {
  const [selected, setSelected] = useState<string[]>(initialSelected);
  const [includeLow, setIncludeLow] = useState(initialIncludeLow);
  const result = useMemo(() => scoreQuiz(data, providers, selected, includeLow), [data, providers, selected, includeLow]);
  const update = (ids: string[], low: boolean) => {
    const ordered = data.services.filter(service => ids.includes(service.id)).map(service => service.id);
    setSelected(ordered);
    setIncludeLow(low);
    window.history.replaceState(null, "", quizPath(ordered, data.services, low));
  };
  const toggle = (id: string) => update(selected.includes(id) ? selected.filter(x => x !== id) : [...selected, id], includeLow);
  const path = quizPath(selected, data.services, includeLow);
  const shareText = result.counted.length ? `${resultSentence(result)} How foreign is your internet?` : "How foreign is your internet? See who owns the UK data centres behind the apps you use.";
  const n = result.counted.length;
  const lowSelected = result.selected.some(service => service.hosting.some(link => link.confidence === "low"));

  return <>
    <div className="quiz-layout">
    <section className="quiz-picker" aria-labelledby="quiz-pick">
      <h2 id="quiz-pick" className="quiz-step">1 · Pick the services you use</h2>
      <div className="quiz-groups">
        {quizCategories.map(category => {
          const services = data.services.filter(service => service.category === category);
          return <fieldset key={category} className="quiz-group">
            <legend>{categoryLabels[category]}</legend>
            <div className="quiz-chips">
              {services.map(service => <button key={service.id} type="button" className="quiz-chip" aria-pressed={selected.includes(service.id)} onClick={() => toggle(service.id)}>
                {service.name}<ConfidenceBadge confidence={service.confidence} />
              </button>)}
            </div>
          </fieldset>;
        })}
      </div>
      <div className="quiz-picker-foot">
        <label className="quiz-toggle"><input type="checkbox" checked={includeLow} onChange={event => update(selected, event.target.checked)} />Count lower-confidence links</label>
        <span className="quiz-count">{plural(selected.length, "service")} picked{selected.length > 0 && <> · <button type="button" className="quiz-clear" onClick={() => update([], includeLow)}>Clear</button> <a className="quiz-jump" href="#quiz-result">· See result ↓</a></>}</span>
      </div>
      <p className="quiz-rule">{confidenceRule}</p>
    </section>

    <section className="story quiz-result" id="quiz-result" aria-labelledby="quiz-result-heading" aria-live="polite">
      <h2 id="quiz-result-heading" className="quiz-step">2 · Who owns the UK sites behind them</h2>
      {!result.selected.length ? <p className="quiz-empty">Pick at least one service above to see the result.</p>
        : !n ? <p className="quiz-empty">Every service you picked is linked to a provider only by a lower-confidence source, so nothing is counted. Tick “Count lower-confidence links” to include them.</p>
        : <>
          <div className="story-figure-row">
            <p className="story-figure">{formatShare(result.foreignShare)}</p>
            <p className="story-figure-note"><strong className="quiz-headline">of your {plural(n, "service")} {n === 1 ? "runs" : "run"} on providers whose UK data centres in the Atlas are foreign-owned.</strong> {formatShare(result.ukShare)} UK-owned.{result.uncounted.length > 0 && <> {result.uncounted.map(s => s.name).join(", ")} {result.uncounted.length === 1 ? "is" : "are"} not counted (lower confidence).</>}</p>
          </div>
          <div className="split-bar quiz-bar" aria-hidden="true">
            {result.classes.map(row => <span key={row.class} style={{ width: `${row.share * 100}%`, background: tones[row.class] }} />)}
          </div>
          <ul className="split-legend" aria-label="Share of your services by owner type">
            {result.classes.map(row => <li key={row.class}><i style={{ background: tones[row.class] }} />{classLabels[row.class]} <span className="split-percent">{formatShare(row.share)}</span></li>)}
          </ul>
          <p className="quiz-claim">This is about who owns the providers’ UK buildings in the Atlas, not where your data is: cloud providers don’t say which customer runs in which building, and many services are also served from abroad. Each service counts once, split equally across its counted providers.</p>
          <div className="quiz-charts">
            <div>
              <h3>By owner</h3>
              <BarList label="Your services by owner" rows={result.byOwner.map(owner => ({ label: owner.name, value: owner.share, share: owner.share / result.byOwner[0].share, valueLabel: formatShare(owner.share), note: `${owner.country === owner.name ? "" : `${owner.country} · `}${owner.services.join(", ")}` }))} />
            </div>
            <div>
              <h3>By owner’s country</h3>
              <BarList label="Your services by owner's country" rows={result.byCountry.map(row => ({ label: row.country, value: row.share, share: row.share / result.byCountry[0].share, valueLabel: formatShare(row.share) }))} />
            </div>
          </div>
          <p className="quiz-providers">Providers: {result.providers.map((p, i) => <span key={p.id}>{i ? "; " : ""}<strong>{p.name}</strong> ({p.services.join(", ")})</span>)}.</p>
        </>}
      <div className="quiz-share-row">
        <p>{n ? "Share your result" : "Share the quiz"}</p>
        <QuizShare url={`${origin}${path}`} text={shareText} />
      </div>
    </section>
    </div>

    {result.selected.length > 0 && <section className="insight-section" aria-labelledby="quiz-sources-heading">
      <h2 id="quiz-sources-heading">Your services, their providers and the sources</h2>
      {lowSelected && !includeLow && <p className="quiz-rule">Lower-confidence links are shown but not counted.</p>}
      <div className="quiz-service-grid">
        {result.selected.map(service => <ServiceCard key={service.id} service={service} providers={providers} includeLow={includeLow} />)}
      </div>
    </section>}
  </>;
}
