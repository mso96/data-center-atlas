/** Display helpers for the stored government snapshots. Rounding is for the label only;
 * the JSON keeps the workbook cell. */

export function formatTwh(twh: number): string {
  return `${new Intl.NumberFormat("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(twh)} TWh`;
}

export function formatGridShare(proportion: number): string {
  return `${new Intl.NumberFormat("en-GB", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(proportion * 100)}%`;
}

export function formatTargetPercent(proportion: number): string {
  return `${new Intl.NumberFormat("en-GB", { maximumFractionDigits: 3 }).format(proportion * 100)}%`;
}

export interface OfficialRow {
  label: string;
  valueLabel: string;
  share: number;
  note?: string;
}

function shares(rows: { label: string; value: number; valueLabel: string; note?: string }[]): OfficialRow[] {
  const max = Math.max(0, ...rows.map(row => row.value));
  return rows.map(row => ({ label: row.label, valueLabel: row.valueLabel, share: max > 0 ? row.value / max : 0, ...(row.note ? { note: row.note } : {}) }));
}

export interface DesnzYear { year: number; sites: number; twh: number; gridShare: number }
export interface DesnzArea { area: string; sites2024: number; twh2024: number; gridShare2024: number }

export function desnzYearRows(years: readonly DesnzYear[]): OfficialRow[] {
  return shares(years.map(year => ({
    label: String(year.year),
    value: year.twh,
    valueLabel: formatTwh(year.twh),
    note: formatGridShare(year.gridShare),
  })));
}

export function desnzAreaRows(areas: readonly DesnzArea[]): OfficialRow[] {
  return shares(areas.map(area => ({
    label: area.area,
    value: area.twh2024,
    valueLabel: formatTwh(area.twh2024),
    note: `${area.sites2024} sites · ${formatGridShare(area.gridShare2024)} of that area's grid electricity`,
  })));
}

export function nesoDemandRows(points: readonly { financialYear: number; twh: number }[]): OfficialRow[] {
  return shares(points.map(point => ({
    label: String(point.financialYear),
    value: point.twh,
    valueLabel: formatTwh(point.twh),
  })));
}

export function ccaTargetRows(periods: readonly { period: string; proportion: number }[]): OfficialRow[] {
  return shares(periods.map(period => ({
    label: period.period,
    value: period.proportion,
    valueLabel: formatTargetPercent(period.proportion),
  })));
}
