/** Bundled UK Power Networks and EPC/DEC snapshots, typed. They are static JSON, so they work the same in Node and Workers. */
import demand from "./insights/snapshots/ukpn-data-centre-demand.json";
import network from "./insights/snapshots/ukpn-network.json";
import siteGrid from "./insights/snapshots/ukpn-site-grid.json";
import certificates from "./insights/snapshots/epc-dec-certificates.json";
import type { CertificateSnapshot, DemandProfileSnapshot, NetworkSnapshot, SiteGridSnapshot } from "../domain/energy";

export const demandProfile = demand as DemandProfileSnapshot;
export const networkSnapshot = network as NetworkSnapshot;
export const siteGridSnapshot = siteGrid as SiteGridSnapshot;
export const certificateSnapshot = certificates as CertificateSnapshot;
