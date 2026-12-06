import type { FacilityStatus } from "../domain/data-center";
import { correctionFor } from "../domain/facility-corrections";
import { knownCity, knownText } from "../domain/facility-presentation";
import type { FacilityMetrics } from "./repository";

/** Shared by SQLite and D1 so header totals and the insights page see the same reviewed facts. */
export function facilityMetricsQuery(where: string): string {
  return `SELECT facilities.id AS id,
    json_extract(facilities.record, '$.powerCapacityMw') AS power_mw,
    json_extract(facilities.record, '$.operator') AS operator,
    json_extract(facilities.record, '$.city') AS city,
    json_extract(facilities.record, '$.address') AS address,
    facilities.status AS status,
    json_extract(rf.fact, '$.glance') AS glance,
    json_extract(rf.fact, '$.value') AS value,
    json_extract(rf.fact, '$.label') AS label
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

const facilityStatuses = new Set<FacilityStatus>(["planned", "under-construction", "operational", "closed"]);

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function corrected(id: string, field: "city" | "address", stored: string | null): string | null {
  const correction = correctionFor(id);
  if (correction && field in correction) return correction[field] ?? null;
  return stored;
}

export function groupFacilityMetrics(rows: readonly Record<string, unknown>[]): FacilityMetrics[] {
  const byId = new Map<string, FacilityMetrics>();
  for (const row of rows) {
    const id = String(row.id);
    let metrics = byId.get(id);
    if (!metrics) {
      const status = text(row.status);
      metrics = {
        id,
        powerCapacityMw: numeric(row.power_mw),
        glances: [],
        operator: knownText(text(row.operator)),
        city: knownCity(corrected(id, "city", text(row.city))),
        address: knownText(corrected(id, "address", text(row.address))),
        status: status && facilityStatuses.has(status as FacilityStatus) ? status as FacilityStatus : null,
      };
      byId.set(id, metrics);
    }
    if (typeof row.glance === "string" && row.glance && typeof row.value === "string") {
      metrics.glances.push({ glance: row.glance, value: row.value, ...(typeof row.label === "string" && row.label ? { label: row.label } : {}) });
    }
  }
  return [...byId.values()];
}
