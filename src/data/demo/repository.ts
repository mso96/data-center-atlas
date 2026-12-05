import { allocateFacilityPath } from "../../domain/facility-path";
import { presentFacility } from "../../domain/facility-presentation";
import type { PublicFacility } from "../repository";
import { matchesFilters } from "../../domain/explorer-query";
import { hasValidCoordinates, type DataCenter, type DataCenterFilters } from "../../domain/data-center";
import type { DataCenterRepository, Pagination, MapFeature } from "../repository";
import { demoFacilities } from "./facilities";

const distinct = (values: (string | null)[]) => [...new Set(values.filter((v): v is string => v !== null))].sort();

export class DemoDataCenterRepository implements DataCenterRepository {
  private readonly records: PublicFacility[];
  constructor(records: readonly DataCenter[] = demoFacilities) {
    const used=new Set<string>();
    this.records = structuredClone([...records]).sort((a, b) => a.id.localeCompare(b.id)).map(record=>({...presentFacility(record),detailPath:(record as PublicFacility).detailPath ?? allocateFacilityPath(record,used)}));
  }
  private matching(filters: DataCenterFilters = {}) {
    return this.records.filter(record => matchesFilters(record, filters));
  }
  async list(filters: DataCenterFilters = {}, { page = 1, pageSize = 20 }: Pagination = {}) {
    if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) {
      throw new RangeError("page must be a positive safe integer; pageSize must be an integer from 1 to 100");
    }
    const records = this.matching(filters);
    return { items: structuredClone(records.slice((page - 1) * pageSize, page * pageSize)),
      total: records.length, page, pageSize, totalPages: Math.ceil(records.length / pageSize) };
  }
  async getById(id: string) {
    return structuredClone(this.records.find(record => record.id === id) ?? null);
  }
  async getByPath(path: string) { return structuredClone(this.records.find(record=>record.detailPath===path) ?? null); }
  async getFilterOptions(filters: DataCenterFilters = {}) {
    const records = this.matching(filters);
    const countries = new Map<string, string>();
    for (const record of records) {
      if (record.countryCode && record.country) countries.set(record.countryCode, record.country);
    }
    return {
      countries: [...countries].map(([code, name]) => ({ code, name })).sort((a, b) => a.name.localeCompare(b.name)),
      cities: distinct(records.map(record => record.city)),
      operators: distinct(records.map(record => record.operator)),
      statuses: [...new Set(records.flatMap(record => record.status ? [record.status] : []))].sort(),
    };
  }
  async listFacilityMetrics(filters: DataCenterFilters = {}) {
    return this.matching(filters).map(record => ({
      id: record.id, powerCapacityMw: record.powerCapacityMw, glances: [],
      operator: record.operator, city: record.city, address: record.address, status: record.status,
    }));
  }
  async getMapFeatures(filters: DataCenterFilters = {}) {
    const records = this.matching(filters);
    const features: MapFeature[] = records.filter(hasValidCoordinates).map(record => ({
      type: "Feature", id: record.id,
      geometry: { type: "Point", coordinates: [record.longitude, record.latitude] },
      properties: { id: record.id, name: record.name, operator: record.operator, status: record.status, isDemo: record.isDemo, ...(record.detailPath ? { detailPath: record.detailPath } : {}) },
    }));
    return { type: "FeatureCollection" as const, features, matchingCount: records.length,
      missingCoordinatesCount: records.length - features.length };
  }
}
