"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { ChevronLeft, ChevronRight, Globe2, Pause, Play } from "lucide-react";
import { GithubLink } from "@/components/layout/github-link";
import { LoadingState } from "@/components/explorer/states";
import { Button } from "@/components/ui/button";
import { canonicalOrigin } from "@/lib/site";
import { clampYear, coverageNote, headline, headlineText, sitesNewIn, timelineFor, undatedNote, timelineViews, type Timeline, type TimelineParams, type TimelineView as ViewKey } from "@/domain/timeline";

const TimelineMap = dynamic(() => import("@/components/timeline/timeline-map"), { ssr: false, loading: () => <LoadingState message="Preparing the map…" /> });

/** Time per year while playing, and the pause on the first year before an autoplay starts. */
const YEAR_MS = 900;
const AUTOPLAY_HOLD_MS = 1200;
const domain = new URL(canonicalOrigin).host;

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
function subscribeReducedMotion(onChange: () => void) {
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribeReducedMotion, () => window.matchMedia(REDUCED_MOTION).matches, () => false);
}

export function TimelineView({ timeline, params, demo }: { timeline: Timeline; params: TimelineParams; demo: boolean }) {
  const reducedMotion = usePrefersReducedMotion();
  const [view, setView] = useState<ViewKey>(params.view);
  // Autoplay starts at the first year; otherwise the page opens on the latest year (or ?year=).
  const [year, setYear] = useState(() => params.autoplay ? timeline.start : clampYear(params.year ?? timeline.end, timeline));
  const [playRequested, setPlaying] = useState(false);
  // Reduced motion turns playback off, even part-way through.
  const playing = playRequested && !reducedMotion;
  const [mapReady, setMapReady] = useState(false);
  const [showUndated, setShowUndated] = useState(params.undated);
  // Recording mode: no header, footer or controls. With reduced motion on, nothing plays by itself, so the controls stay.
  const chromeless = params.autoplay && !reducedMotion;

  const scoped = useMemo(() => timelineFor(timeline, view), [timeline, view]);
  const counter = headline(scoped, year, showUndated, view);
  const fresh = sitesNewIn(scoped.sites, year, timeline.start);
  const before = scoped.sites.filter(site => site.opened < timeline.start).length;


  // Autoplay once the map has drawn, after a short hold on the first year.
  useEffect(() => {
    if (!params.autoplay || reducedMotion || !mapReady) return;
    const timer = window.setTimeout(() => { setYear(timeline.start); setPlaying(true); }, AUTOPLAY_HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [params.autoplay, reducedMotion, mapReady, timeline.start]);

  useEffect(() => {
    if (!playing) return;
    // One year per tick; the last year stops playback and stays on screen.
    const timer = window.setTimeout(() => {
      if (year >= timeline.end) setPlaying(false);
      else setYear(year + 1);
    }, YEAR_MS);
    return () => window.clearTimeout(timer);
  }, [playing, year, timeline.end]);

  const changeView = useCallback((next: ViewKey) => {
    setView(next);
    const url = new URL(window.location.href);
    url.searchParams.set("view", next);
    history.replaceState(null, "", `${url.pathname}${url.search}`);
  }, []);
  // Off is kept in the URL (?undated=0) so a reloaded or shared link shows the same map; on is the default.
  const changeUndated = useCallback((next: boolean) => {
    setShowUndated(next);
    const url = new URL(window.location.href);
    if (next) url.searchParams.delete("undated"); else url.searchParams.set("undated", "0");
    history.replaceState(null, "", `${url.pathname}${url.search}`);
  }, []);
  function togglePlay() {
    if (playing) { setPlaying(false); return; }
    if (year >= timeline.end) setYear(timeline.start);
    setPlaying(true);
  }
  function step(delta: number) { setPlaying(false); setYear(current => clampYear(current + delta, timeline)); }

  const area = timelineViews[view].area;
  const newNames = fresh.slice(0, 3).map(site => site.name);
  const overlay = <div className="timeline-overlay" aria-hidden={!chromeless ? true : undefined}>
    <p className="timeline-title">Data centres in {area}</p>
    <p className="timeline-year">{year}</p>
    <p className="timeline-count"><strong>{counter.count.toLocaleString("en-GB")}</strong> {counter.label}<span className="timeline-count-detail"> · {counter.detail}</span></p>
    <p className="timeline-new">{fresh.length ? `${year === timeline.start && before ? `By ${year}` : `New in ${year}`}: ${newNames.join(", ")}${fresh.length > newNames.length ? ` and ${fresh.length - newNames.length} more` : ""}` : " "}</p>
  </div>;
  const map = <TimelineMap sites={scoped.sites} undated={scoped.undated} year={year} start={timeline.start} view={view}
    showUndated={showUndated} reducedMotion={reducedMotion} interactive={!params.autoplay} onReady={setMapReady} />;

  if (chromeless) {
    return <main className="timeline-shell timeline-recording" aria-label={`Data centres in ${area} by opening year`}>
      <div className="timeline-stage">{map}{overlay}
        <p className="timeline-recording-note">{coverageNote(scoped)}, from cited sources.{showUndated && scoped.undated.length ? " Grey dots: no known year, shown for the whole period." : ""} · {domain}</p>
      </div>
    </main>;
  }

  return <div className="timeline-shell">
    <header className="atlas-header">
      <Link className="wordmark" href="/" aria-label="Data Center Atlas home"><Globe2 size={20} strokeWidth={1.4} /><span>Data Center <strong>Atlas</strong></span></Link>
      <nav className="header-nav" aria-label="Site"><Link href="/">Map</Link><Link href="/insights">Insights</Link><Link href="/about">About &amp; sources</Link><GithubLink /></nav>
    </header>
    <main className="timeline-main">
      <h1 className="sr-only">Data centres in {area} by opening year</h1>
      <div className="timeline-stage">{map}{overlay}</div>
      <section className="timeline-controls" aria-label="Timeline controls">
        <div className="timeline-row">
          <div className="timeline-views" role="group" aria-label="Area">
            {(Object.keys(timelineViews) as ViewKey[]).map(key => <Button key={key} size="sm" variant={key === view ? "default" : "outline"} aria-pressed={key === view} onClick={() => changeView(key)}>{timelineViews[key].label}</Button>)}
          </div>
          <div className="timeline-buttons">
            <Button size="icon-sm" variant="outline" onClick={() => step(-1)} disabled={year <= timeline.start} aria-label="Previous year"><ChevronLeft size={16} /></Button>
            {!reducedMotion && <Button size="sm" onClick={togglePlay} aria-label={playing ? "Pause" : year >= timeline.end ? "Replay from the start" : "Play"}>{playing ? <Pause size={14} /> : <Play size={14} />}{playing ? "Pause" : year >= timeline.end ? "Replay" : "Play"}</Button>}
            <Button size="icon-sm" variant="outline" onClick={() => step(1)} disabled={year >= timeline.end} aria-label="Next year"><ChevronRight size={16} /></Button>
          </div>
        </div>
        <label className="timeline-slider">
          <span className="sr-only">Year</span>
          <span aria-hidden="true">{timeline.start}</span>
          <input type="range" min={timeline.start} max={timeline.end} step={1} value={year}
            aria-valuetext={`${year}: ${headlineText(counter)}`}
            onChange={event => { setPlaying(false); setYear(clampYear(Number(event.target.value), timeline)); }} />
          <span aria-hidden="true">{timeline.end}</span>
        </label>
        <p className="timeline-note">
          <strong>{coverageNote(scoped)}</strong> from a cited source (the operator or an official record, shown on each site’s page), so only those are animated, in orange. Nothing is estimated.{before ? ` ${before} opened before ${timeline.start} and ${before === 1 ? "is" : "are"} on the map from the start.` : ""}{showUndated ? (scoped.undated.length ? ` ${undatedNote(scoped)}` : "") : " The sites without a known year are hidden."}{demo ? " Demo data: the facilities are fictional." : ""}
        </p>
        <label className="timeline-toggle"><input type="checkbox" checked={showUndated} onChange={event => changeUndated(event.target.checked)} /> Show the {scoped.undated.length.toLocaleString("en-GB")} {scoped.undated.length === 1 ? "site" : "sites"} without a known year as grey dots</label>
        <p className="timeline-note">For recording: <Link href={`/timeline?autoplay=1&view=${view}${showUndated ? "" : "&undated=0"}`}>full-screen autoplay</Link>.</p>
      </section>
      <p className="sr-only" role="status" aria-live="polite">{playing ? "" : `${year}, ${area}: ${headlineText(counter)}`}</p>
    </main>
  </div>;
}
