"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Search, X } from "lucide-react";
import { useEffect, useState } from "react";
import { formatCell, isNumeric, type GridColumn, type GridRow } from "./grid-types";

// AG Grid is browser-only and the heaviest dependency on these pages: it loads after the page is interactive,
// never in the Worker bundle. Until then (and without JavaScript) the same rows render as a plain table.
const AgTable = dynamic(() => import("./ag-grid-table"), { ssr: false });

/** A cell matches a chart filter when it equals the value, or lists it among several ("A · B", shared control). */
const matches = (cell: GridRow[string], value: string) => cell === value || (typeof cell === "string" && cell.split(" · ").includes(value));

export interface DataGridProps {
  rows: readonly GridRow[];
  columns: readonly GridColumn[];
  /** Accessible name, and the placeholder of the search box. */
  label: string;
  /** Set from outside (a clicked bar): narrows the rows to those whose `field` equals `value`. */
  filter?: { field: string; value: string; label?: string } | null;
  onClearFilter?: () => void;
}

export function DataGrid({ rows, columns, label, filter = null, onClearFilter }: DataGridProps) {
  const [ready, setReady] = useState(false);
  const [search, setSearch] = useState("");
  // eslint-disable-next-line react-hooks/set-state-in-effect -- swap the server table for the grid once hydrated
  useEffect(() => setReady(true), []);
  const shown = filter ? rows.filter(row => matches(row[filter.field], filter.value)) : rows;
  return <div className="data-grid">
    <div className="data-grid-bar">
      <label className="search-field data-grid-search">
        <Search size={14} aria-hidden="true" />
        <input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder={`Search ${label.toLowerCase()}`} aria-label={`Search ${label.toLowerCase()}`} disabled={!ready} />
      </label>
      {filter && <button type="button" className="data-grid-chip" onClick={onClearFilter}>{filter.label ?? filter.value}<X size={12} aria-label="Clear filter" /></button>}
      <span className="data-grid-count">{shown.length} {shown.length === 1 ? "row" : "rows"}</span>
    </div>
    {ready ? <AgTable rows={shown} columns={columns} label={label} search={search} />
      : <div className="insight-table-wrap data-grid-fallback"><table className="insight-table" aria-label={label}>
        <thead><tr>{columns.map(column => <th key={column.field} className={isNumeric(column) ? "num" : undefined}>{column.header}</th>)}</tr></thead>
        <tbody>{shown.map((row, index) => <tr key={index}>{columns.map(column => {
          const text = formatCell(row[column.field], column.format, column.prefixField ? row[column.prefixField] : null);
          const href = column.linkField ? row[column.linkField] : null;
          return <td key={column.field} className={isNumeric(column) ? "num" : undefined}>{typeof href === "string" && href ? <Link href={href}>{text}</Link> : text}</td>;
        })}</tr>)}</tbody>
      </table></div>}
    <p className="data-grid-credit">Table: <a href="https://www.ag-grid.com" target="_blank" rel="noreferrer">AG Grid</a></p>
  </div>;
}
