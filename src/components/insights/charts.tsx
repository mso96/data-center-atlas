import type { ChartRow } from "@/domain/insights";
import type { OfficialRow } from "@/domain/official-figures";

type Row = ChartRow | OfficialRow;

function barStyle(share: number): { width: string; minWidth?: number } {
  return { width: `${share * 100}%`, ...(share > 0 ? { minWidth: 2 } : {}) };
}

export function BarList({ rows, label }: { rows: readonly Row[]; label: string }) {
  return <ul className="bar-list" aria-label={label}>
    {rows.map(row => <li key={row.label}>
      <span className="bar-name">{row.label}</span>
      <span className="bar-track" aria-hidden="true"><span style={barStyle(row.share)} /></span>
      <span className="bar-value">{row.valueLabel}</span>
      {row.note && <span className="bar-note">{row.note}</span>}
    </li>)}
  </ul>;
}

/** `compact` is for long series such as 24 hours: every column keeps a hover title,
 * but only the lowest and highest columns print their value. */
export function ColumnList({ rows, label, compact = false }: { rows: readonly Row[]; label: string; compact?: boolean }) {
  const shares = rows.map(row => row.share);
  const extremes = new Set([shares.indexOf(Math.min(...shares)), shares.indexOf(Math.max(...shares))]);
  return <div className={compact ? "column-list compact" : "column-list"} aria-label={label}>
    {rows.map((row, index) => <div key={row.label} className="column" title={`${row.label}: ${row.valueLabel}`}>
      <span className="column-value">{!compact || extremes.has(index) ? row.valueLabel.replace(" TWh", "") : ""}</span>
      <span className="column-track" aria-hidden="true"><span style={{ height: `${row.share * 100}%`, ...(row.share > 0 ? { minHeight: 2 } : {}) }} /></span>
      <span className="column-label">{row.label}</span>
      {row.note && <span className="column-sub">{row.note.split(" · ")[0]}</span>}
    </div>)}
  </div>;
}

export function SplitBar({ segments, label }: { segments: { label: string; count: number; tone: "yes" | "no" | "unstated" }[]; label: string }) {
  const total = segments.reduce((sum, segment) => sum + segment.count, 0);
  return <div>
    <div className="split-bar" aria-hidden="true">
      {segments.filter(segment => segment.count > 0).map(segment => <span key={segment.tone} className={segment.tone} style={{ width: total ? `${segment.count / total * 100}%` : "0%" }} />)}
    </div>
    <ul className="split-legend" aria-label={label}>
      {segments.filter(segment => segment.count > 0).map(segment => <li key={segment.tone}><i className={segment.tone} />{segment.count} {segment.label}</li>)}
    </ul>
  </div>;
}
