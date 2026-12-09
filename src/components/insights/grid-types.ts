/** Serializable column descriptions, so server pages can hand table data to the client grid. */
export type GridCell = string | number | null;
export type GridRow = Record<string, GridCell>;
export type GridFormat = "text" | "count" | "decimal" | "percent";

export interface GridColumn {
  field: string;
  header: string;
  format?: GridFormat;
  /** Render the cell as a link to `row[linkField]` when that value is set (facility pages). */
  linkField?: string;
  /** Text put before a formatted value, read from the row (for example "up to "). */
  prefixField?: string;
  /** Relative width; numbers default to a narrower column. */
  flex?: number;
  minWidth?: number;
}

const count = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 });

/** One formatter for the server fallback table and the client grid, so both show the same text. */
export function formatCell(value: GridCell, format: GridFormat = "text", prefix: GridCell = null): string {
  if (value === null || value === "") return "–";
  if (typeof value === "string") return value;
  const text = format === "count" ? count.format(value)
    : format === "decimal" ? decimal.format(value)
    : format === "percent" ? `${count.format(value * 100)}%`
    : String(value);
  return typeof prefix === "string" ? `${prefix}${text}` : text;
}

export const isNumeric = (column: GridColumn) => column.format === "count" || column.format === "decimal" || column.format === "percent";
