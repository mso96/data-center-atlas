"use client";
/** A chart card's data as a sortable, filterable table on demand. The chart (server-rendered) shows first; "Table"
 * swaps in the shared DataGrid, whose AG Grid chunk only loads then (or is already cached from another grid). */
import { useState, type ReactNode } from "react";
import { Toggle } from "./charts";
import { DataGrid } from "./data-grid";
import type { GridColumn, GridRow } from "./grid-types";

export function ChartOrTable({ label, rows, columns, children }: { label: string; rows: readonly GridRow[]; columns: readonly GridColumn[]; children: ReactNode }) {
  const [view, setView] = useState<"chart" | "table">("chart");
  return <div className="chart-or-table">
    <Toggle label={`${label}: chart or table`} value={view} onChange={setView} options={[{ value: "chart", label: "Chart" }, { value: "table", label: "Table" }]} />
    {view === "chart" ? children : <DataGrid rows={rows} columns={columns} label={label} />}
  </div>;
}
