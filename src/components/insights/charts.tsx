"use client";
/** Interactive charts drawn in plain HTML and CSS: server-rendered (they read without JavaScript), animated in with CSS,
 * with hover, focus and tap tooltips once hydrated. No chart library: the bars are a few hundred bytes of markup each. */
import Link from "next/link";
import { useCallback, useRef, useState, type FocusEvent, type PointerEvent, type ReactNode } from "react";
import type { ChartRow } from "@/domain/insights";
import type { OfficialRow } from "@/domain/official-figures";

export type BarRow = (ChartRow | OfficialRow) & { href?: string | null };

const exact = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 });

interface Tip { row: BarRow; x: number; y: number }

/** One tooltip per chart, positioned inside the chart's box. Pointer, keyboard focus and touch all open it. */
function useTooltip() {
  const box = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const place = useCallback((row: BarRow, clientX: number, clientY: number) => {
    const rect = box.current?.getBoundingClientRect();
    if (!rect) return;
    setTip({ row, x: Math.min(Math.max(clientX - rect.left, 90), rect.width - 90), y: clientY - rect.top });
  }, []);
  const handlers = (row: BarRow) => ({
    onPointerMove: (event: PointerEvent<HTMLElement>) => { if (event.pointerType !== "touch") place(row, event.clientX, event.clientY); },
    onPointerDown: (event: PointerEvent<HTMLElement>) => { if (event.pointerType === "touch") place(row, event.clientX, event.clientY); },
    onPointerLeave: (event: PointerEvent<HTMLElement>) => { if (event.pointerType !== "touch") setTip(null); },
    onFocus: (event: FocusEvent<HTMLElement>) => { const r = event.currentTarget.getBoundingClientRect(); place(row, r.left + r.width / 2, r.top); },
    onBlur: () => setTip(null),
  });
  return { box, tip, handlers, clear: () => setTip(null) };
}

function Tooltip({ tip, hint, unit }: { tip: Tip | null; hint?: string; unit?: string }) {
  if (!tip) return null;
  const { row } = tip;
  const raw = "value" in row ? row.value : null;
  const precise = raw !== null && raw !== undefined && unit ? `${exact.format(raw)} ${unit}` : null;
  return <div className="chart-tooltip" style={{ left: tip.x, top: tip.y }} aria-hidden="true">
    <strong>{row.label}</strong>
    <span className="chart-tooltip-value">{row.valueLabel}</span>
    {precise && precise !== row.valueLabel && <span>Exact: {precise}</span>}
    {row.note && <span>{row.note}</span>}
    {hint && <em>{hint}</em>}
  </div>;
}

function barStyle(share: number): { width: string; minWidth?: number } {
  return { width: `${share * 100}%`, ...(share > 0 ? { minWidth: 2 } : {}) };
}

/** Horizontal bars. `onSelect` makes each bar a button (filter a table); a row `href` makes it a link (open a facility). */
export function BarList({ rows, label, unit, selected, onSelect, selectHint = "Click to show these in the table" }: {
  rows: readonly BarRow[]; label: string; unit?: string; selected?: string | null; onSelect?: (row: BarRow) => void; selectHint?: string;
}) {
  const { box, tip, handlers, clear } = useTooltip();
  const hint = onSelect ? selectHint : rows.some(row => row.href) ? "Click to open the data centre" : undefined;
  return <div className="chart-box" ref={box} onPointerLeave={clear}>
    <ul className={selected ? "bar-list has-selection" : "bar-list"} aria-label={label}>
      {rows.map((row, index) => {
        const inner: ReactNode = <>
          <span className="bar-name">{row.label}</span>
          <span className="bar-track" aria-hidden="true"><span style={{ ...barStyle(row.share), animationDelay: `${Math.min(index, 12) * 35}ms` }} /></span>
          <span className="bar-value">{row.valueLabel}</span>
          {row.note && <span className="bar-note">{row.note}</span>}
        </>;
        const active = selected === row.label;
        return <li key={row.label} className={active ? "is-selected" : undefined}>
          {onSelect ? <button type="button" className="bar-hit" aria-pressed={active} onClick={() => onSelect(row)} {...handlers(row)}>{inner}</button>
            : row.href ? <Link className="bar-hit" href={row.href} {...handlers(row)}>{inner}</Link>
            : <div className="bar-hit" tabIndex={0} {...handlers(row)}>{inner}</div>}
        </li>;
      })}
    </ul>
    <Tooltip tip={tip} hint={hint} unit={unit} />
  </div>;
}

/** `compact` is for long series such as 24 hours: every column keeps a tooltip,
 * but only the lowest and highest columns print their value. */
export function ColumnList({ rows, label, compact = false }: { rows: readonly BarRow[]; label: string; compact?: boolean }) {
  const { box, tip, handlers, clear } = useTooltip();
  const shares = rows.map(row => row.share);
  const extremes = new Set([shares.indexOf(Math.min(...shares)), shares.indexOf(Math.max(...shares))]);
  return <div className="chart-box" ref={box} onPointerLeave={clear}>
    <div className={compact ? "column-list compact" : "column-list"} role="list" aria-label={label}>
      {rows.map((row, index) => <div key={row.label} role="listitem" className="column" tabIndex={0} aria-label={`${row.label}: ${row.valueLabel}`} {...handlers(row)}>
        <span className="column-value">{!compact || extremes.has(index) ? row.valueLabel.replace(" TWh", "") : ""}</span>
        <span className="column-track" aria-hidden="true"><span style={{ height: `${row.share * 100}%`, ...(row.share > 0 ? { minHeight: 2 } : {}), animationDelay: `${Math.min(index, 24) * 25}ms` }} /></span>
        <span className="column-label">{row.label}</span>
        {row.note && <span className="column-sub">{row.note.split(" · ")[0]}</span>}
      </div>)}
    </div>
    <Tooltip tip={tip} />
  </div>;
}

export function SplitBar({ segments, label }: { segments: { label: string; count: number; tone: "yes" | "no" | "unstated" }[]; label: string }) {
  const { box, tip, handlers, clear } = useTooltip();
  const total = segments.reduce((sum, segment) => sum + segment.count, 0);
  const shown = segments.filter(segment => segment.count > 0);
  const percent = (count: number) => total ? `${Math.round(count / total * 100)}%` : "0%";
  return <div className="chart-box" ref={box} onPointerLeave={clear}>
    <div className="split-bar" aria-hidden="true">
      {shown.map(segment => <span key={segment.tone} className={segment.tone} style={{ width: total ? `${segment.count / total * 100}%` : "0%" }}
        {...handlers({ label: `${segment.count} ${segment.label}`, valueLabel: `${percent(segment.count)} of ${total} sites`, share: 0 })} />)}
    </div>
    <ul className="split-legend" aria-label={label}>
      {shown.map(segment => <li key={segment.tone}><i className={segment.tone} />{segment.count} {segment.label} <span className="split-percent">({percent(segment.count)})</span></li>)}
    </ul>
    <Tooltip tip={tip} />
  </div>;
}

/** A two-or-three-way switch for a chart (homes or megawatts, by country or by owner). */
export function Toggle<T extends string>({ value, options, onChange, label }: { value: T; options: readonly { value: T; label: string }[]; onChange: (value: T) => void; label: string }) {
  return <div className="chart-toggle" role="group" aria-label={label}>
    {options.map(option => <button key={option.value} type="button" aria-pressed={value === option.value} onClick={() => onChange(option.value)}>{option.label}</button>)}
  </div>;
}
