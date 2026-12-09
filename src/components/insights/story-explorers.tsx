"use client";
/** Chart + table pairs for the stories: a toggle picks what the chart shows, and clicking a bar filters the table below. */
import { useState } from "react";
import { BarList, Toggle, type BarRow } from "./charts";
import { DataGrid } from "./data-grid";
import type { GridColumn, GridRow } from "./grid-types";

type Filter = { field: string; value: string; label: string } | null;

function useBarFilter(field: string, describe: (value: string) => string, skip: readonly string[] = []) {
  const [filter, setFilter] = useState<Filter>(null);
  const select = (row: BarRow) => {
    if (skip.includes(row.label)) return setFilter(null);
    setFilter(current => current?.value === row.label && current.field === field ? null : { field, value: row.label, label: describe(row.label) });
  };
  return { filter, setFilter, select };
}

/** Homes: the top 20 as homes or as megawatts. Each bar opens its data centre; the table lists every site with a figure. */
export function HomesExplorer({ homesRows, mwRows, rows, columns }: { homesRows: BarRow[]; mwRows: BarRow[]; rows: GridRow[]; columns: GridColumn[] }) {
  const [metric, setMetric] = useState<"homes" | "mw">("homes");
  return <>
    <Toggle label="Measure" value={metric} onChange={setMetric} options={[{ value: "homes", label: "Homes" }, { value: "mw", label: "Megawatts" }]} />
    <BarList key={metric} rows={metric === "homes" ? homesRows : mwRows} unit={metric === "homes" ? "homes" : "MW"}
      label={metric === "homes" ? "Top 20 data centres by homes-equivalent electricity" : "Top 20 data centres by published megawatts"} />
    <h2 className="story-subhead">All sites with a figure</h2>
    <DataGrid rows={rows} columns={columns} label="Data centres" />
  </>;
}

/** Ownership: by owner's country (sites or megawatts) or by owner. Clicking a bar narrows the table to those sites. */
export function OwnershipExplorer({ countryRows, mwRows, ownerRows, rows, columns }: { countryRows: BarRow[]; mwRows: BarRow[]; ownerRows: BarRow[]; rows: GridRow[]; columns: GridColumn[] }) {
  const [view, setView] = useState<"country" | "owner">("country");
  const [metric, setMetric] = useState<"sites" | "mw">("sites");
  const byCountry = useBarFilter("country", value => `Owner’s country: ${value}`);
  const byOwner = useBarFilter("owner", value => `Owner: ${value}`);
  const active = view === "country" ? byCountry : byOwner;
  const switchView = (next: "country" | "owner") => { setView(next); byCountry.setFilter(null); byOwner.setFilter(null); };
  const chartRows = view === "owner" ? ownerRows : metric === "mw" ? mwRows : countryRows;
  return <>
    <div className="chart-controls">
      <Toggle label="Group by" value={view} onChange={switchView} options={[{ value: "country", label: "By country" }, { value: "owner", label: "By owner" }]} />
      {view === "country" && <Toggle label="Measure" value={metric} onChange={setMetric} options={[{ value: "sites", label: "Sites" }, { value: "mw", label: "Megawatts" }]} />}
    </div>
    <BarList key={`${view}-${metric}`} rows={chartRows} unit={view === "country" && metric === "mw" ? "MW" : "sites"}
      label={view === "owner" ? "Top owners by number of sites" : metric === "mw" ? "Published power by country of the controlling owner" : "Sites by country of the controlling owner"}
      selected={active.filter?.value} onSelect={active.select} />
    <h2 className="story-subhead">Every traced site and its owner</h2>
    <DataGrid rows={rows} columns={columns} label="Data centres" filter={active.filter} onClearFilter={() => active.setFilter(null)} />
  </>;
}

/** AI power queue: council areas by capacity waiting or connected. Clicking an area narrows the table to it. */
export function AreasExplorer({ waitingRows, connectedRows, rows, columns }: { waitingRows: BarRow[]; connectedRows: BarRow[]; rows: GridRow[]; columns: GridColumn[] }) {
  const [metric, setMetric] = useState<"waiting" | "connected">("waiting");
  const { filter, setFilter, select } = useBarFilter("area", value => `Council area: ${value}`, ["All other areas"]);
  return <>
    <Toggle label="Measure" value={metric} onChange={next => { setMetric(next); setFilter(null); }}
      options={[{ value: "waiting", label: "Waiting to connect" }, { value: "connected", label: "Connected today" }]} />
    <BarList key={metric} rows={metric === "waiting" ? waitingRows : connectedRows} unit="MVA" selected={filter?.value} onSelect={select}
      label={metric === "waiting" ? "Data-centre capacity waiting to connect, by council area" : "Data-centre capacity connected today, by council area"} />
    <h2 className="story-subhead">Every council area</h2>
    <DataGrid rows={rows} columns={columns} label="Council areas" filter={filter} onClearFilter={() => setFilter(null)} />
  </>;
}
