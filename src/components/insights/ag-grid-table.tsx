"use client";
import Link from "next/link";
import { useMemo } from "react";
import { AgGridReact, type CustomCellRendererProps } from "ag-grid-react";
import {
  CellStyleModule, ClientSideRowModelModule, colorSchemeDark, ModuleRegistry, NumberFilterModule, QuickFilterModule,
  TextFilterModule, themeQuartz, type ColDef,
} from "ag-grid-community";
import { formatCell, isNumeric, type GridColumn, type GridRow } from "./grid-types";

// AG Grid Community (MIT) only: register just what the tables use, so the rest is tree-shaken.
ModuleRegistry.registerModules([ClientSideRowModelModule, TextFilterModule, NumberFilterModule, QuickFilterModule, CellStyleModule]);

/** The site's dark palette (globals.css) applied to the Quartz theme. */
const atlasTheme = themeQuartz.withPart(colorSchemeDark).withParams({
  backgroundColor: "#0B0B0B",
  foregroundColor: "#F5F5F5",
  chromeBackgroundColor: "#141414",
  headerBackgroundColor: "#141414",
  headerTextColor: "#A3A3A3",
  borderColor: "#262626",
  accentColor: "#F97316",
  rowHoverColor: "#1c1c1c",
  oddRowBackgroundColor: "#0B0B0B",
  fontFamily: "Arial, Helvetica, sans-serif",
  fontSize: 13,
  headerFontSize: 12,
  headerFontWeight: 500,
  wrapperBorderRadius: 8,
  spacing: 6,
  browserColorScheme: "dark",
});

function LinkCell({ value, data, colDef }: CustomCellRendererProps<GridRow>) {
  const field = (colDef?.cellRendererParams as { linkField?: string } | undefined)?.linkField;
  const href = field ? data?.[field] : null;
  const text = typeof value === "string" ? value : formatCell(value ?? null);
  return typeof href === "string" && href ? <Link className="data-grid-link" href={href}>{text}</Link> : <>{text}</>;
}

export default function AgGridTable({ rows, columns, label, search }: { rows: readonly GridRow[]; columns: readonly GridColumn[]; label: string; search: string }) {
  const columnDefs = useMemo<ColDef<GridRow>[]>(() => columns.map(column => {
    const numeric = isNumeric(column);
    return {
      field: column.field,
      headerName: column.header,
      flex: column.flex ?? (numeric ? 1 : 2),
      minWidth: column.minWidth ?? (numeric ? 110 : 160),
      filter: numeric ? "agNumberColumnFilter" : "agTextColumnFilter",
      type: numeric ? "rightAligned" : undefined,
      valueFormatter: ({ value, data }) => formatCell(value ?? null, column.format, column.prefixField ? data?.[column.prefixField] ?? null : null),
      // Formatted text is what people search for ("up to 12,000"), not the raw number.
      getQuickFilterText: ({ value, data }) => formatCell(value ?? null, column.format, column.prefixField ? data?.[column.prefixField] ?? null : null),
      ...(column.linkField ? { cellRenderer: LinkCell, cellRendererParams: { linkField: column.linkField } } : {}),
    };
  }), [columns]);
  const short = rows.length <= 12;
  return <div className="data-grid-frame" style={short ? undefined : { height: "min(520px, 70vh)" }} role="region" aria-label={label}>
    <AgGridReact<GridRow>
      theme={atlasTheme}
      rowData={rows as GridRow[]}
      columnDefs={columnDefs}
      defaultColDef={{ sortable: true, resizable: true, suppressMovable: true }}
      quickFilterText={search}
      domLayout={short ? "autoHeight" : "normal"}
      animateRows
      enableCellTextSelection
      suppressCellFocus={false}
      overlayNoRowsTemplate="No rows match"
    />
  </div>;
}
