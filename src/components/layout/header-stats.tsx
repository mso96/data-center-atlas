"use client";
import { useEffect, useState } from "react";
import { formatCount, formatMegawatts, megawattDigits, type HeaderFigure, type HeaderStatsModel } from "@/domain/header-stats";

function useCountUp(target: number, animate: boolean) {
  const [value, setValue] = useState(animate ? 0 : target);
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!animate || reduced) {
      const frame = requestAnimationFrame(() => setValue(target));
      return () => cancelAnimationFrame(frame);
    }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 680);
      setValue(t === 1 ? target : target * (1 - (1 - t) ** 3));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, animate]);
  return value;
}

function FigureText({ figure }: { figure: HeaderFigure }) {
  const shown = useCountUp(figure.value, figure.animate);
  if (!figure.animate) return figure.text;
  if (figure.kind === "megawatts") return formatMegawatts(shown, megawattDigits(figure.value));
  if (figure.kind === "percent") return `${Math.round(shown)}%`;
  return formatCount(shown);
}

function Stat({ figure }: { figure: HeaderFigure }) {
  const label = `${figure.text}, ${figure.caption}${figure.title ? `. ${figure.title}` : ""}`;
  const body = <><strong aria-hidden="true"><FigureText figure={figure} /></strong><span aria-hidden="true">{figure.caption}</span></>;
  if (figure.href) return <a className="header-stat" href={figure.href} target="_blank" rel="noreferrer" title={figure.title} aria-label={label}>{body}</a>;
  return <div className="header-stat" role="group" title={figure.title} aria-label={label}>{body}</div>;
}

export function HeaderStats({ stats }: { stats: HeaderStatsModel }) {
  if (!stats.figures.length) return null;
  return <div className="header-stats" role="region" aria-label={stats.regionLabel}>{stats.figures.map(figure => <Stat key={figure.id} figure={figure} />)}</div>;
}
