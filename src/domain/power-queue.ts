/** "The AI power queue": data-centre and large-demand capacity waiting to connect, set against familiar
 * things. Every input is a published figure in a snapshot; the comparisons divide by sourced factors only. */
import type { NetworkSnapshot } from "./energy";
import { formatCount, publishedPowerMw } from "./header-stats";
import { capacityKwhPerYear, homesFor, type ComparisonFactors, type Glance } from "./homes";
import type { ChartRow } from "./insights";

export interface PipelineSite { id: string; name: string; path: string | null; status: "planned" | "under-construction"; glances: readonly Glance[] }

export interface Comparison {
  /** MW used for the comparison (an MVA figure is read as at most that many MW). */
  mw: number;
  /** Typical homes whose yearly electricity matches this capacity running all year. */
  homes: number;
  /** Share of the UK winter peak. */
  peakShare: number;
  /** How many reference power stations of the factor's size. */
  stations: number;
}

export interface PowerQueue {
  /** UKPN's own data-centre counts: aggregated by local authority, so it is a known data-centre figure. */
  knownDataCentres: { pipelineMva: number; operationalMva: number; areas: number; ratio: number | null };
  /** UKPN Large Demand List, all uses: no data-centre flag. */
  allLargeDemand: { projects: number; mva: number };
  /** Atlas planned and under-construction sites, and the ones that publish one IT or site power figure. */
  atlas: { sites: number; planned: number; building: number; withFigure: { id: string; name: string; path: string | null; mw: number; published: string }[]; mw: number };
  headline: Comparison;
  allDemand: Comparison;
  rows: ChartRow[];
}

export function compare(mw: number, factors: ComparisonFactors): Comparison {
  return {
    mw,
    homes: homesFor(capacityKwhPerYear(mw, factors), factors),
    peakShare: mw / factors.ukPeak.mw,
    stations: mw / factors.powerStation.mw,
  };
}

const formatMvaValue = (mva: number) => `${new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 }).format(mva)} MVA`;
const formatMwValue = (mw: number) => `${new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 }).format(mw)} MW`;

/** One published IT power figure, else one site power figure, in MW. Campus figures shared by several sites are skipped. */
export function pipelineMw(glances: readonly Glance[]): { mw: number; published: string } | null {
  for (const kind of ["itPower", "totalPower"]) {
    for (const glance of glances.filter(g => g.glance === kind && !/\bcampus\b/i.test(`${g.label ?? ""} ${g.value}`))) {
      const mw = publishedPowerMw(glance.value);
      if (mw !== null && mw > 0) return { mw, published: glance.value };
    }
  }
  return null;
}

export function buildPowerQueue(network: NetworkSnapshot, pipeline: readonly PipelineSite[], factors: ComparisonFactors): PowerQueue {
  const la = network.dataCentresByLocalAuthority.reduce((sum, row) => ({
    pipelineMva: sum.pipelineMva + (row.pipelineMva ?? 0), operationalMva: sum.operationalMva + (row.operationalMva ?? 0), areas: sum.areas + 1,
  }), { pipelineMva: 0, operationalMva: 0, areas: 0 });
  const demand = network.largeDemandTotals.byType.find(row => row.type === "Large Demand") ?? { projects: 0, kva: 0 };
  const withFigure = pipeline.flatMap(site => {
    const figure = pipelineMw(site.glances);
    return figure ? [{ id: site.id, name: site.name, path: site.path, ...figure }] : [];
  }).sort((a, b) => b.mw - a.mw || a.name.localeCompare(b.name, "en-GB"));
  const atlasMw = withFigure.reduce((sum, site) => sum + site.mw, 0);
  const allMva = demand.kva / 1000;

  const entries: Omit<ChartRow, "share">[] = [
    { label: "Data centres connected today (UKPN area)", value: la.operationalMva, valueLabel: formatMvaValue(la.operationalMva), note: `UKPN, ${formatCount(la.areas)} local authorities, operational` },
    { label: "Data centres in UKPN's pipeline", value: la.pipelineMva, valueLabel: formatMvaValue(la.pipelineMva), note: "Connection offer accepted, not yet connected" },
    { label: "All committed large demand (UKPN, any use)", value: allMva, valueLabel: formatMvaValue(allMva), note: `${formatCount(demand.projects)} projects of 5 MVA or more; no data-centre flag` },
    { label: `${factors.powerStation.name}`, value: factors.powerStation.mw, valueLabel: formatMwValue(factors.powerStation.mw), note: "Generating capacity, for scale" },
  ];
  if (withFigure.length) entries.push({ label: "Atlas planned and building sites with a published figure", value: atlasMw, valueLabel: formatMwValue(atlasMw), note: `${formatCount(withFigure.length)} of ${formatCount(pipeline.length)} sites` });
  const max = Math.max(...entries.map(entry => entry.value));

  return {
    knownDataCentres: { ...la, ratio: la.operationalMva > 0 ? la.pipelineMva / la.operationalMva : null },
    allLargeDemand: { projects: demand.projects, mva: allMva },
    atlas: {
      sites: pipeline.length,
      planned: pipeline.filter(site => site.status === "planned").length,
      building: pipeline.filter(site => site.status === "under-construction").length,
      withFigure, mw: atlasMw,
    },
    headline: compare(la.pipelineMva, factors),
    allDemand: compare(allMva, factors),
    rows: entries.map(entry => ({ ...entry, share: max > 0 ? entry.value / max : 0 })),
  };
}
