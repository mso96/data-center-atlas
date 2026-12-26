// Fetches UK Power Networks and EPC/DEC register data and writes the compact energy snapshots
// in src/data/insights/snapshots/. See NOTES.md there for what each number means.
//
//   node --env-file=<file with UKPN_API_KEY and EPC_API_BEARER_TOKEN> scripts/insights/fetch-energy-snapshots.mjs
//
// The visible UK sites are read from the local SQLite database (data/atlas.sqlite or ATLAS_DB_PATH),
// built as described in docs/sources/RINGMAST4R.md. Keys are read from the environment and never written.
// To refresh only the UKPN files, without SQLite or the EPC key, use refresh-ukpn-queue.mjs.
import { DatabaseSync } from "node:sqlite";
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { appendHistory, files } from "./ukpn-refresh.mjs";
import { buildDemandProfile, buildNetwork, createUkpnClient, locateSites, serialise } from "./ukpn-snapshots.mjs";

const retrieved = new Date().toISOString().slice(0, 10);
const root = path.resolve(import.meta.dirname, "../..");
const snapshots = path.join(root, "src/data/insights/snapshots");
const ukpnKey = process.env.UKPN_API_KEY;
const epcToken = process.env.EPC_API_BEARER_TOKEN;
if (!ukpnKey || !epcToken) throw new Error("UKPN_API_KEY and EPC_API_BEARER_TOKEN must be set");

const epcBase = "https://api.get-energy-performance-data.communities.gov.uk";
const certificateUrl = number => `https://find-energy-certificate.service.gov.uk/energy-certificate/${number}`;

async function epc(pathname, params) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${epcBase}${pathname}?${new URLSearchParams(params)}`, { headers: { Authorization: `Bearer ${epcToken}`, Accept: "application/json" } });
    if (res.status === 404) return null;
    if (res.ok) return (await res.json()).data;
    if (res.status === 429 && attempt < 5) { await new Promise(r => setTimeout(r, 30_000)); continue; }
    throw new Error(`${pathname}: HTTP ${res.status} ${await res.text()}`);
  }
}
const write = (file, value) => writeFileSync(path.join(snapshots, file), serialise(value));

// ---- Visible UK sites -------------------------------------------------------
const db = new DatabaseSync(process.env.ATLAS_DB_PATH ?? path.join(root, "data/atlas.sqlite"), { readOnly: true });
const sites = db.prepare(`SELECT f.id, f.record FROM facilities f WHERE f.country_code='gb' AND f.is_demo=0 AND f.latitude IS NOT NULL
  AND f.id NOT IN (SELECT facility_id FROM facility_hidden) ORDER BY f.id`).all().map(row => {
  const record = JSON.parse(String(row.record));
  const postcodes = [...(record.address ?? "").toUpperCase().matchAll(/\b([A-Z]{1,2}\d[A-Z\d]?)\s*(\d[A-Z]{2})\b/g)];
  const last = postcodes.at(-1);
  return { id: String(row.id), name: record.name, address: record.address ?? null, latitude: record.latitude, longitude: record.longitude, postcode: last ? `${last[1]} ${last[2]}` : null };
});
db.close();
console.log(`${sites.length} visible UK sites`);

// ---- UK Power Networks ---------------------------------------------------------
const ukpn = createUkpnClient({ apiKey: ukpnKey });
write("ukpn-data-centre-demand.json", await buildDemandProfile(ukpn, retrieved));
console.log("wrote ukpn-data-centre-demand.json");
const located = await locateSites(ukpn, sites);
console.log(`${Object.keys(located).length} sites inside a UKPN grid supply point area`);
const { network, siteGrid } = await buildNetwork(ukpn, located, retrieved);
write("ukpn-network.json", network);
write("ukpn-site-grid.json", siteGrid);
write(files.history, appendHistory(JSON.parse(readFileSync(path.join(snapshots, files.history), "utf8")), network));
console.log("wrote ukpn-network.json and ukpn-site-grid.json");

// ---- EPC and DEC certificates ----------------------------------------------------
const review = JSON.parse(readFileSync(path.join(import.meta.dirname, "epc-dec-review.json"), "utf8"));
const byName = new Map(sites.map(site => [site.name, site]));
if (byName.size !== sites.length) throw new Error("Visible UK site names are not unique; the review file matches by name");
let searched = 0, withCandidates = 0;
const candidates = [];
for (const site of sites) {
  if (!site.postcode) continue;
  searched++;
  const [nonDomestic, display] = [await epc("/api/non-domestic/search", { postcode: site.postcode, page_size: "5000" }), await epc("/api/display/search", { postcode: site.postcode, page_size: "5000" })];
  const found = [...(nonDomestic ?? []), ...(display ?? [])];
  if (found.length > 0) withCandidates++;
  candidates.push({ site: site.name, address: site.address, postcode: site.postcode, reviewed: review.matches.some(match => match.site === site.name), certificates: found });
}
// Every candidate goes to a file outside the repository, for the hand review in epc-dec-review.json.
const candidatesFile = process.env.EPC_CANDIDATES_OUT ?? path.join(tmpdir(), "epc-dec-candidates.json");
writeFileSync(candidatesFile, JSON.stringify(candidates, null, 1));
console.log(`EPC/DEC candidates for review: ${candidatesFile}`);
const certificates = {};
for (const match of review.matches) {
  const site = byName.get(match.site);
  if (!site) throw new Error(`Reviewed site is not visible: ${match.site}`);
  const list = [];
  for (const number of match.certificates) {
    const cert = await epc("/api/certificate", { certificate_number: number });
    if (!cert) throw new Error(`Certificate not found: ${number}`);
    const address = [cert.address_line_1, cert.address_line_2, cert.address_line_3, cert.address_line_4].filter(Boolean).join(", ");
    const common = {
      number, url: certificateUrl(number), kind: cert.assessment_type, address,
      band: cert.current_energy_efficiency_band ?? null, registered: cert.registration_date, validUntil: cert.valid_until ?? null,
      floorAreaM2: cert.technical_information?.floor_area ?? null, propertyType: cert.property_type ?? null,
    };
    if (cert.assessment_type === "DEC") {
      const summary = cert.dec_annual_energy_summary ?? {};
      list.push({
        ...common, operationalRating: cert.this_assessment?.energy_rating ?? null,
        electricityKwhPerM2: summary.annual_energy_use_electrical ?? null, heatingKwhPerM2: summary.annual_energy_use_fuel_thermal ?? null,
        electricityKwh: cert.or_energy_consumption?.electricity?.consumption ?? null,
      });
    } else {
      list.push({ ...common, assetRating: cert.asset_rating ?? null });
    }
  }
  certificates[site.id] = { basis: match.basis, ...(match.note ? { note: match.note } : {}), certificates: list.sort((a, b) => b.registered.localeCompare(a.registered)) };
}
write("epc-dec-certificates.json", {
  retrieved, reviewedAt: review.reviewedAt,
  source: { name: "Energy Performance of Buildings Register (non-domestic EPC and DEC)", url: "https://get-energy-performance-data.communities.gov.uk", licence: "Open Government Licence v3.0", attribution: "Ministry of Housing, Communities and Local Government" },
  coverage: { visibleSites: sites.length, searched, withCandidates, matched: Object.keys(certificates).length },
  sites: certificates,
});
console.log(`EPC/DEC: searched ${searched}, ${withCandidates} with any certificate at the postcode, ${Object.keys(certificates).length} matched`);
