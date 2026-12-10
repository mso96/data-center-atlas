/** Serializable column descriptions, so server pages can hand table data to the client grid. */
export type GridCell = string | number | null;
export type GridRow = Record<string, GridCell>;
/** `decimal2` and `percent1` match the official-figure charts (TWh, grid share); `megawatts` uses the header's
 * rule: whole MW from 100 up or for whole values, otherwise one decimal. */
export type GridFormat = "text" | "count" | "decimal" | "decimal2" | "percent" | "percent1" | "megawatts";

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
const fixed = (digits: number) => new Intl.NumberFormat("en-GB", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const fixed1 = fixed(1), fixed2 = fixed(2);

/** One formatter for the server fallback table and the client grid, so both show the same text. */
export function formatCell(value: GridCell, format: GridFormat = "text", prefix: GridCell = null): string {
  if (value === null || value === "") return "–";
  if (typeof value === "string") return value;
  const text = format === "count" ? count.format(value)
    : format === "decimal" ? decimal.format(value)
    : format === "decimal2" ? fixed2.format(value)
    : format === "percent" ? `${count.format(value * 100)}%`
    : format === "percent1" ? `${fixed1.format(value * 100)}%`
    : format === "megawatts" ? (Math.abs(value) >= 100 || Math.abs(value - Math.round(value)) < 1e-6 ? count : fixed1).format(value)
    : String(value);
  return typeof prefix === "string" ? `${prefix}${text}` : text;
}

export const isNumeric = (column: GridColumn) => column.format !== undefined && column.format !== "text";
