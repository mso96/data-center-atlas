// Fetches who controls the operating companies of the visible UK sites and writes
// src/data/insights/snapshots/ownership.json. See NOTES.md there for the rules.
//
//   node scripts/insights/fetch-ownership.mjs
//
// Sources, both public and keyless:
// - Companies House register pages (persons with significant control), read from the public website
//   because the API key returned 401. One request a second.
// - GLEIF LEI records (Level 2 "ultimate parent"), api.gleif.org, CC0.
// The operating company of each site is the `ch-company` source already recorded in research/profiles
// (PR #8). Visible sites are read from data/atlas.sqlite (or ATLAS_DB_PATH), built as in
// docs/sources/RINGMAST4R.md. Individuals' names are not stored: only their kind and country of residence.
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const retrieved = new Date().toISOString().slice(0, 10);
const root = path.resolve(import.meta.dirname, "../..");
const out = path.join(root, "src/data/insights/snapshots/ownership.json");
const chBase = "https://find-and-update.company-information.service.gov.uk";
const userAgent = "Mozilla/5.0 (compatible; data-center-atlas research)";
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// ---- Visible sites and their operating companies ------------------------------
const db = new DatabaseSync(process.env.ATLAS_DB_PATH ?? path.join(root, "data/atlas.sqlite"), { readOnly: true });
const visible = new Set(db.prepare(`SELECT id FROM facilities WHERE country_code='gb' AND is_demo=0 AND latitude IS NOT NULL
  AND id NOT IN (SELECT facility_id FROM facility_hidden)`).all().map(row => String(row.id)));
db.close();

const sites = {};
const profileDir = path.join(root, "research/profiles");
for (const file of readdirSync(profileDir).filter(name => name.endsWith(".json")).sort()) {
  const profile = JSON.parse(readFileSync(path.join(profileDir, file), "utf8"));
  if (!visible.has(profile.facilityId) || profile.status !== "reviewed") continue;
  const source = profile.sources.find(s => s.id === "ch-company");
  const company = profile.facts.find(f => f.id === "ch-company" && f.status === "verified");
  if (!source || !company) continue;
  const match = profile.facts.find(f => f.id === "ch-match")?.value ?? "";
  sites[profile.facilityId] = {
    companyNumber: source.url.split("/").pop(),
    // PR #8 labels a register name match as the weaker basis; everything else is the operator's own notice or a permit.
    basis: /^Matched on the Companies House register by name/.test(match) ? "name" : "named",
  };
}

// ---- Companies House public pages -----------------------------------------
const text = html => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
const ukCountries = /^(england|wales|scotland|northern ireland|united kingdom|uk|great britain|england (?:and|&) wales|england, wales)/i;

/** A company number when the PSC is a UK-registered company and the registration number looks like one. */
function ukCompanyNumber(psc) {
  const where = [psc.countryRegistered, psc.placeRegistered, psc.legalAuthority].filter(Boolean).join(" ");
  if (!ukCountries.test(psc.countryRegistered ?? "") && !/companies house|england|wales|scotland|united kingdom/i.test(where)) return null;
  const raw = (psc.registrationNumber ?? "").toUpperCase().replace(/\s+/g, "");
  const m = raw.match(/^(SC|NI|OC|SO|NC|R)?0*(\d{1,8})$/);
  if (!m) return null;
  const prefix = m[1] ?? "";
  return prefix + m[2].padStart(8 - prefix.length, "0");
}

function parsePscPage(html) {
  const title = (html.match(/<title[^>]*>([^<]*?) persons with significant control/) ?? [])[1];
  const name = title ? text(title) : null;
  const blocks = html.split(/<div class="appointment-\d+">/).slice(1);
  const pscs = [], statements = [];
  for (const block of blocks) {
    const status = text((block.match(/class="status-tag[^"]*">([^<]*)</) ?? [])[1] ?? "");
    const statement = block.match(/id="psc-statement-\d+"[^>]*>([\s\S]*?)<\/dd>/);
    if (statement) { statements.push({ text: text(statement[1]), active: /active/i.test(status) }); continue; }
    const fields = {};
    for (const [, dt, dd] of block.matchAll(/<dt[^>]*>([\s\S]*?)<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/g)) fields[text(dt)] = text(dd);
    const controls = [...block.matchAll(/id="psc-noc-[^"]*"[^>]*>([\s\S]*?)<\/dd>/g)].map(m => text(m[1]));
    const individual = "Place of residence" in fields || "Country of residence" in fields || "Nationality" in fields;
    const psc = {
      kind: individual ? "individual" : "Legal form" in fields || "Registration number" in fields || "Incorporated in" in fields ? "corporate" : "other",
      name: individual ? null : text((block.match(/id="psc-name-\d+"[^>]*>([\s\S]*?)<\/span>\s*<\/span>/) ?? block.match(/id="psc-name-\d+"[^>]*>([\s\S]*?)<\/span>/) ?? [])[1] ?? "") || null,
      active: /active/i.test(status),
      countryRegistered: fields["Incorporated in"] ?? fields["Country registered"] ?? null,
      placeRegistered: fields["Place registered"] ?? null,
      legalAuthority: fields["Governing law"] ?? null,
      legalForm: fields["Legal form"] ?? null,
      registrationNumber: fields["Registration number"] ?? null,
      countryOfResidence: individual ? fields["Place of residence"] ?? fields["Country of residence"] ?? null : null,
      natureOfControl: controls,
    };
    psc.ukCompanyNumber = psc.kind === "corporate" ? ukCompanyNumber(psc) : null;
    pscs.push(psc);
  }
  return { name, pscs, statements };
}

async function chPage(url) {
  for (let attempt = 0; ; attempt++) {
    await sleep(1000);
    const res = await fetch(url, { headers: { "User-Agent": userAgent } });
    if (res.ok) return res.text();
    if (res.status === 404) return null;
    if ((res.status === 429 || res.status >= 500) && attempt < 4) { await sleep(15_000); continue; }
    throw new Error(`${url}: HTTP ${res.status}`);
  }
}

// ---- GLEIF -----------------------------------------------------------------
async function gleif(pathname) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`https://api.gleif.org/api/v1${pathname}`, { headers: { Accept: "application/vnd.api+json" } });
    if (res.status === 404) return null;
    if (res.ok) return res.json();
    if (attempt < 3) { await sleep(5000); continue; }
    throw new Error(`GLEIF ${pathname}: HTTP ${res.status}`);
  }
}
async function gleifFor(number) {
  const variants = [...new Set([number, number.replace(/^0+/, "")])];
  for (const registeredAs of variants) {
    const found = await gleif(`/lei-records?${new URLSearchParams({ "filter[entity.registeredAs]": registeredAs, "filter[entity.legalAddress.country]": "GB" })}`);
    const record = found?.data?.find(r => r.attributes.registration.status !== "RETIRED") ?? found?.data?.[0];
    if (!record) continue;
    const lei = record.id;
    const parent = await gleif(`/lei-records/${lei}/ultimate-parent`);
    if (parent?.data) {
      const a = parent.data.attributes;
      return { lei, ultimateParent: { lei: parent.data.id, name: a.entity.legalName.name, country: a.entity.legalAddress.country, jurisdiction: a.entity.jurisdiction ?? null, url: `https://search.gleif.org/#/record/${parent.data.id}` }, exception: null };
    }
    const exception = await gleif(`/lei-records/${lei}/ultimate-parent-reporting-exception`);
    return { lei, ultimateParent: null, exception: exception?.data?.attributes?.reason ?? null };
  }
  return { lei: null, ultimateParent: null, exception: null };
}

// ---- Walk every chain ------------------------------------------------------
const companies = {};
const queue = [...new Set(Object.values(sites).map(site => site.companyNumber))];
while (queue.length) {
  const number = queue.shift();
  if (companies[number]) continue;
  const url = `${chBase}/company/${number}`;
  const html = await chPage(`${url}/persons-with-significant-control`);
  const page = html ? parsePscPage(html) : { name: null, pscs: [], statements: [] };
  const lei = await gleifFor(number);
  companies[number] = { name: page.name, url, pscUrl: `${url}/persons-with-significant-control`, found: Boolean(html), pscs: page.pscs, statements: page.statements, gleif: lei };
  process.stderr.write(`${number} ${page.name} pscs=${page.pscs.length} statements=${page.statements.length} lei=${lei.lei ?? "-"}\n`);
  for (const psc of page.pscs) if (psc.active && psc.ukCompanyNumber && !companies[psc.ukCompanyNumber]) queue.push(psc.ukCompanyNumber);
}

writeFileSync(out, `${JSON.stringify({
  retrieved,
  sources: {
    companiesHouse: { name: "Companies House, Find and update company information (persons with significant control)", url: chBase, licence: "Open Government Licence v3.0", attribution: "Contains public sector information licensed under the Open Government Licence v3.0." },
    gleif: { name: "GLEIF, Global LEI Index (Level 2 relationship data)", url: "https://search.gleif.org/", api: "https://api.gleif.org/api/v1", licence: "CC0 1.0" },
  },
  coverage: { visibleSites: visible.size, sitesWithCompany: Object.keys(sites).length, companies: Object.keys(companies).length },
  sites,
  companies,
}, null, 1)}\n`);
console.log(JSON.stringify({ sites: Object.keys(sites).length, companies: Object.keys(companies).length }));
