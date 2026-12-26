/** A stand-in for the UKPN Open Data Portal: canned rows per dataset, answered through a fake fetch. */
type Row = Record<string, unknown>;

export function ukpnRows() {
  return {
    areas: [
      { local_authority_district_name: "Slough", county_and_unitary_authority_name: "Slough", operational_data_centre_capacity_mva: 10.5, pipeline_data_centre_capacity_mva: 100 },
      { local_authority_district_name: "Hackney", county_and_unitary_authority_name: "Hackney", operational_data_centre_capacity_mva: null, pipeline_data_centre_capacity_mva: 20.25 },
    ] as Row[],
    largeDemand: [
      { grid_supply_point: "CITY ROAD", licence_area: "LPN", demand_technology_type: "Large Demand", required_import_capacity_kva: 6000 },
      { grid_supply_point: "CITY ROAD", licence_area: "LPN", demand_technology_type: "Distributed Energy Resource", required_import_capacity_kva: 9000 },
    ] as Row[],
    queue: [
      { technology: "UKPN", status: "Gate 2  Phase 1", contracted_ders_mw: 40 },
      { technology: "Solar", status: "Gate 2 Phase 1", contracted_ders_mw: 30 },
    ] as Row[],
    primaries: [
      { primary: "CITY RD B 11KV", primary_floc: "P1", grid_supply_point: "City Road", demandrag: "Green", demand: 55.391 },
    ] as Row[],
    heatmap: [{ name: "City Rd B 11kV", gsp: "City Road", demandavailablecapacity: 74.8, demandconstraint: "GREEN" }] as Row[],
    ltds: [{ substation: "City Rd B 11kV", status_of_connection: "Budget Estimates Provided", demand_numbers_received_total_number: 9 }] as Row[],
    gsps: [{ grid_supply_point: "CITY ROAD", grid_supply_point_floc: "G1", dno: "LPN" }] as Row[],
    carbon: 200,
    modified: "2026-12-01",
    readings: 1000,
  };
}
export type UkpnRows = ReturnType<typeof ukpnRows>;

export function fakeUkpnFetch(rows: UkpnRows, requests: { url: string; headers: Record<string, string> }[] = []) {
  const answer = (id: string, query: URLSearchParams): Row[] => {
    const group = query.get("group_by") ?? "", select = query.get("select") ?? "";
    switch (id) {
      case "ukpn-data-centre-demand-profiles":
        if (group.startsWith("anonymised_data_centre_name,")) return [{ dc_type: "Co-located", cleansed_voltage_level: "High Voltage" }];
        if (group.startsWith("anonymised_data_centre_name")) return [{ anonymised_data_centre_name: "Site 1" }];
        if (group.startsWith("hour")) return [{ hour: 0, dc_type: "Co-located", mean: 0.41234 }];
        if (group.startsWith("year")) return [{ year: 2026, dc_type: "Co-located", mean: 0.41234, records: rows.readings }];
        return [{ records: rows.readings, mean: 0.41234, first: "2026-01-01T00:00:00+00:00", last: "2026-10-26T00:00:00+00:00" }];
      case "ukpn-grid-supply-points": return rows.gsps;
      case "ukpn_primary_postcode_area": return rows.primaries;
      case "ukpn-capacity-heatmap": return rows.heatmap;
      case "ukpn-ltds-table-6-interest-connections": return rows.ltds;
      case "ukpn-grid-supply-points-overview": return [{ gsp: "CITY ROAD", floc: "G1", maximum_observed_power_flow: 53.1, asset_import_limit: "400", import_capacity_utilisation: 13.291, technical_limits_available: "RED" }];
      case "ukpn-large-demand-list": return rows.largeDemand;
      case "ukpn-gsp-insights": return [{ gsp: "CITY ROAD", regulatory_year: "2025-2026", value: 51.8 }, { gsp: "CITY ROAD", regulatory_year: "2033-2034", value: 82.1 }];
      case "ukpn-carbon-intensity":
        if (select.startsWith("min(")) return [{ first: `window from ${rows.carbon}`, last: `window to ${rows.carbon}` }];
        if (group === "gsp_fl") return [{ gsp_fl: "G1", halfHours: rows.carbon, blendedHalfHours: rows.carbon, blended: rows.carbon, neso: 150 }];
        if (group === "licence_area") return [{ licence_area: "LPN", mean: rows.carbon }];
        return [{ gsp_name: "City Road", gsp_fl: "G1" }];
      case "ukpn-overall-queue-insights": return rows.queue;
      case "ukpn-data-centres-by-local-authority": return rows.areas;
      default: throw new Error(`Unexpected dataset: ${id}`);
    }
  };
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    requests.push({ url: url.href, headers: init?.headers as Record<string, string> });
    const [id, kind] = url.pathname.split("/datasets/")[1].split("/");
    if (!kind) return Response.json({ metas: { default: { title: id, modified: `${rows.modified}T10:00:00+00:00`, license: "CC BY 4.0" } } });
    const result = answer(id, url.searchParams);
    return Response.json(kind === "exports" ? result : { results: result });
  }) as typeof fetch;
}
