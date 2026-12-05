import type { FacilityMetrics } from "./repository";

/** Shared by SQLite and D1 so header totals see the same reviewed facts. */
export function facilityMetricsQuery(where: string): string {
  return `SELECT facilities.id AS id,
    json_extract(facilities.record, '$.powerCapacityMw') AS power_mw,
    json_extract(rf.fact, '$.glance') AS glance,
    json_extract(rf.fact, '$.value') AS value
    FROM facilities
    LEFT JOIN research_profiles rp ON rp.facility_id = facilities.id AND json_extract(rp.profile, '$.status') = 'reviewed'
    LEFT JOIN research_facts rf ON rf.facility_id = facilities.id
      AND rp.facility_id IS NOT NULL
      AND json_extract(rf.fact, '$.status') = 'verified'
      AND json_extract(rf.fact, '$.glance') IS NOT NULL
    WHERE ${where}
    ORDER BY facilities.id, glance`;
}

function numeric(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function groupFacilityMetrics(rows: readonly Record<string, unknown>[]): FacilityMetrics[] {
  const byId = new Map<string, FacilityMetrics>();
  for (const row of rows) {
    const id = String(row.id);
    let metrics = byId.get(id);
    if (!metrics) {
      metrics = { id, powerCapacityMw: numeric(row.power_mw), glances: [] };
      byId.set(id, metrics);
    }
    if (typeof row.glance === "string" && row.glance && typeof row.value === "string") {
      metrics.glances.push({ glance: row.glance, value: row.value });
    }
  }
  return [...byId.values()];
}
