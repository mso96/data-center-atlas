// Fetches who controls the operating companies of the visible UK sites and writes
// src/data/insights/snapshots/ownership.json. See NOTES.md there for the rules.
//
//   node --env-file=<keys> scripts/insights/fetch-ownership.mjs
//
// Sources:
// - Companies House. With COMPANIES_HOUSE_API_KEY in the environment, the REST API
//   (api.company-information.service.gov.uk: company profile, persons with significant control and PSC
//   statements, and officers of the operating companies for the review file). Without a key, the keyless
//   public register pages are read instead (PSC page and company overview). The key is sent only as the
//   HTTP Basic user name and is never written anywhere.
//   Rate limit: Companies House allows 600 requests per 5 minutes; requests are spaced CH_INTERVAL_MS apart
//   (default 600 ms, about 1.7 a second) and a 429 waits for Retry-After or the rate-limit reset.
// - GLEIF LEI records (Level 2 "ultimate parent"), api.gleif.org, CC0.
// Every raw response is cached in CH_CACHE_DIR (default data/companies-house-cache, ignored by Git) so a
// rerun does not hit the APIs again; set CH_CACHE_REFRESH=1 to fetch everything afresh.
// The operating company of each site is the `ch-company` source already recorded in research/profiles
// (PR #8). Visible sites are read from data/atlas.sqlite (or ATLAS_DB_PATH), built as in
// docs/sources/RINGMAST4R.md. Without that database, every reviewed profile is used and the visible count is
// kept from the previous snapshot (only valid when no site has been added or hidden since; the script says so).
// Individuals' names are not stored: only their kind and country of residence.
// A review file (CH_REVIEW_OUT, default <cache>/review.json) lists company status, former names and
// corporate officers for the data checks in NOTES.md. It is not committed.
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const retrieved = new Date().toISOString().slice(0, 10);
const root = path.resolve(import.meta.dirname, "../..");
const out = path.join(root, "src/data/insights/snapshots/ownership.json");
const webBase = "https://find-and-update.company-information.service.gov.uk";
const apiBase = "https://api.company-information.service.gov.uk";
const enumerationsUrl = "https://raw.githubusercontent.com/companieshouse/api-enumerations/master/psc_descriptions.yml";
const userAgent = "Mozilla/5.0 (compatible; data-center-atlas research)";
const apiKey = process.env.COMPANIES_HOUSE_API_KEY || null;
const mode = apiKey ? "api" : "web";
const cacheDir = path.resolve(process.env.CH_CACHE_DIR ?? path.join(root, "data/companies-house-cache"));
const refresh = process.env.CH_CACHE_REFRESH === "1";
const interval = Number(process.env.CH_INTERVAL_MS ?? 600);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const log = message => process.stderr.write(`${message}\n`);

// ---- Visible sites and their operating companies ------------------------------
const dbPath = process.env.ATLAS_DB_PATH ?? path.join(root, "data/atlas.sqlite");
const previous = existsSync(out) ? JSON.parse(readFileSync(out, "utf8")) : null;
let visible = null;
let visibleCount;
if (existsSync(dbPath)) {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  visible = new Set(db.prepare(`SELECT id FROM facilities WHERE country_code='gb' AND is_demo=0 AND latitude IS NOT NULL
    AND id NOT IN (SELECT facility_id FROM facility_hidden)`).all().map(row => String(row.id)));
  db.close();
  visibleCount = visible.size;
} else {
  if (!previous) throw new Error(`${dbPath} not found and no previous snapshot to take the visible count from`);
  visibleCount = previous.coverage.visibleSites;
  log(`WARNING: ${dbPath} not found. Using every reviewed profile and the previous visible count (${visibleCount}).`);
}

const sites = {};
const profileDir = path.join(root, "research/profiles");
for (const file of readdirSync(profileDir).filter(name => name.endsWith(".json")).sort()) {
  const profile = JSON.parse(readFileSync(path.join(profileDir, file), "utf8"));
  if ((visible && !visible.has(profile.facilityId)) || profile.status !== "reviewed") continue;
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
if (!visible && previous) {
  const added = Object.keys(sites).filter(id => !previous.sites[id]);
  if (added.length) log(`WARNING: ${added.length} profiled sites are not in the previous snapshot; build data/atlas.sqlite to check they are visible.`);
}

// ---- Cache and HTTP --------------------------------------------------------
mkdirSync(cacheDir, { recursive: true });
const cacheFile = key => path.join(cacheDir, `${key.replace(/[^a-z0-9]+/gi, "_").slice(0, 120)}_${createHash("sha1").update(key).digest("hex").slice(0, 10)}.json`);
const last = {};
async function cached(key, host, fetcher) {
  const file = cacheFile(key);
  if (!refresh && existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  const wait = (last[host] ?? 0) + (host === "gleif" ? 1100 : interval) - Date.now();
  if (wait > 0) await sleep(wait);
  last[host] = Date.now();
  const result = await fetcher();
  writeFileSync(file, JSON.stringify({ key, fetched: new Date().toISOString(), ...result }));
  return { key, ...result };
}

/** GET with back-off. Returns { status, body } for 200 and 404; throws on anything else after retries. */
async function get(url, headers, parse) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { headers });
    if (res.ok) return { status: 200, body: await parse(res) };
    if (res.status === 404) return { status: 404, body: null };
    if (res.status === 401) throw new Error(`${url.split("?")[0]}: HTTP 401 (check COMPANIES_HOUSE_API_KEY, or unset it to use the public pages)`);
    if ((res.status === 429 || res.status >= 500) && attempt < 6) {
      const retryAfter = Number(res.headers.get("retry-after"));
      const reset = Number(res.headers.get("x-ratelimit-reset"));
      const ms = retryAfter > 0 ? retryAfter * 1000 : res.status === 429 && reset > 0 ? Math.max(5_000, reset * 1000 - Date.now() + 1000) : 15_000 * (attempt + 1);
      log(`HTTP ${res.status} on ${url.split("?")[0]}, waiting ${Math.round(ms / 1000)} s`);
      await sleep(Math.min(ms, 330_000));
      continue;
    }
    throw new Error(`${url.split("?")[0]}: HTTP ${res.status}`);
  }
}
const auth = apiKey ? { Authorization: `Basic ${Buffer.from(`${apiKey}:`).toString("base64")}` } : {};
const api = pathname => cached(`api${pathname}`, "ch", () => get(`${apiBase}${pathname}`, { ...auth, Accept: "application/json" }, res => res.json()));
const web = pathname => cached(`web${pathname}`, "ch", () => get(`${webBase}${pathname}`, { "User-Agent": userAgent }, res => res.text()));
const gleif = pathname => cached(`gleif${pathname}`, "gleif", () => get(`https://api.gleif.org/api/v1${pathname}`, { Accept: "application/vnd.api+json" }, res => res.json()));

/** All items of a paged API list. */
async function apiList(pathname) {
  const items = [];
  for (let start = 0; ; ) {
    const page = await api(`${pathname}?items_per_page=100&start_index=${start}`);
    if (page.status === 404 || !page.body) return { found: page.status !== 404, items };
    items.push(...(page.body.items ?? []));
    start += page.body.items?.length ?? 0;
    if (!page.body.items?.length || start >= (page.body.total_results ?? 0)) return { found: true, items };
  }
}

// ---- Shared parsing --------------------------------------------------------
const text = html => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
const ukCountries = /^(england|wales|scotland|northern ireland|united kingdom|uk|great britain|england (?:and|&) wales|england, wales)/i;
const PROTECTED = "Protected person with significant control";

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

// ---- Companies House API ---------------------------------------------------
let descriptions = null;
async function enumerations() {
  if (descriptions) return descriptions;
  const { body } = await cached("enum/psc_descriptions.yml", "github", () => get(enumerationsUrl, {}, res => res.text()));
  // The file is flat: `section:` headers, then `    'code' : "text"` lines.
  descriptions = {};
  let section = null;
  for (const line of body.split("\n")) {
    const header = line.match(/^([a-z_]+):\s*$/);
    if (header) { section = descriptions[header[1]] = {}; continue; }
    const entry = line.match(/^\s+'([^']+)'\s*:\s*"(.*)"\s*$/);
    if (entry && section) section[entry[1]] = entry[2];
  }
  return descriptions;
}

async function fromApi(number) {
  const d = await enumerations();
  const profile = await api(`/company/${number}`);
  if (profile.status === 404) return { found: false, name: null, profile: null, pscs: [], statements: [] };
  const p = profile.body;
  const pscList = await apiList(`/company/${number}/persons-with-significant-control`);
  const statementList = await apiList(`/company/${number}/persons-with-significant-control-statements`);
  const pscs = pscList.items.map(item => {
    const kind = /^individual/.test(item.kind) ? "individual" : /^(corporate-entity|legal-person)/.test(item.kind) ? "corporate" : "other";
    const id = item.identification ?? {};
    const psc = {
      kind,
      name: kind === "individual" ? null : /^super-secure/.test(item.kind) ? PROTECTED : item.name ?? null,
      active: !item.ceased_on && item.ceased !== true,
      countryRegistered: id.country_registered ?? null,
      placeRegistered: id.place_registered ?? null,
      legalAuthority: id.legal_authority ?? null,
      legalForm: id.legal_form ?? null,
      registrationNumber: id.registration_number ?? null,
      countryOfResidence: kind === "individual" ? item.country_of_residence ?? null : null,
      natureOfControl: (item.natures_of_control ?? []).map(code => d.short_description?.[code] ?? code),
    };
    psc.ukCompanyNumber = psc.kind === "corporate" ? ukCompanyNumber(psc) : null;
    return psc;
  });
  const statements = statementList.items.map(item => ({ text: d.statement_description?.[item.statement] ?? item.statement, active: !item.ceased_on }));
  return {
    found: true,
    name: p.company_name ?? null,
    profile: {
      status: p.company_status ?? null,
      statusDetail: p.company_status_detail ?? null,
      type: p.type ?? null,
      jurisdiction: p.jurisdiction ?? null,
      created: p.date_of_creation ?? null,
      ceased: p.date_of_cessation ?? null,
      previousNames: (p.previous_company_names ?? []).map(n => ({ name: n.name, from: n.effective_from ?? null, to: n.ceased_on ?? null })),
    },
    pscs, statements,
  };
}

/** A UK-registered corporate PSC the register lists without a company number: follow it only when exactly one
 * company on the register has that exact name (names are unique on the register; case and punctuation ignored). */
const exactName = name => name.toUpperCase().replace(/[^A-Z0-9&]+/g, " ").replace(/\bLTD\b/g, "LIMITED").replace(/\bPLC\b/g, "PUBLIC LIMITED COMPANY").trim();
async function numberByName(psc) {
  if (mode !== "api" || psc.kind !== "corporate" || psc.ukCompanyNumber || !psc.name) return null;
  const where = [psc.countryRegistered, psc.placeRegistered, psc.legalAuthority].filter(Boolean).join(" ");
  if (!/england|wales|scotland|northern ireland|united kingdom|companies house|^companies act(?: 2006)?$/i.test(where)) return null;
  const found = await api(`/search/companies?${new URLSearchParams({ q: psc.name, items_per_page: "20" })}`);
  const hits = (found.body?.items ?? []).filter(item => exactName(item.title ?? "") === exactName(psc.name));
  return hits.length === 1 ? hits[0].company_number : null;
}

async function officers(number) {
  if (mode !== "api") return null;
  const list = await apiList(`/company/${number}/officers`);
  return list.items.filter(o => !o.resigned_on).map(o => ({ role: o.officer_role, corporate: /corporate/.test(o.officer_role ?? ""), name: /corporate/.test(o.officer_role ?? "") ? o.name : null }));
}

// ---- Companies House public pages (no key) ---------------------------------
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

async function fromWeb(number) {
  const page = await web(`/company/${number}/persons-with-significant-control`);
  if (page.status === 404) return { found: false, name: null, profile: null, pscs: [], statements: [] };
  const overview = await web(`/company/${number}`);
  const status = overview.body ? text((overview.body.match(/id="company-status"[^>]*>([\s\S]*?)<\/dd>/) ?? [])[1] ?? "") || null : null;
  const parsed = parsePscPage(page.body);
  return { found: true, ...parsed, profile: status ? { status: status.toLowerCase(), statusDetail: null, type: null, jurisdiction: null, created: null, ceased: null, previousNames: [] } : null };
}

// ---- GLEIF -----------------------------------------------------------------
async function gleifFor(number) {
  const variants = [...new Set([number, number.replace(/^0+/, "")])];
  for (const registeredAs of variants) {
    const found = (await gleif(`/lei-records?${new URLSearchParams({ "filter[entity.registeredAs]": registeredAs, "filter[entity.legalAddress.country]": "GB" })}`)).body;
    const record = found?.data?.find(r => r.attributes.registration.status !== "RETIRED") ?? found?.data?.[0];
    if (!record) continue;
    const lei = record.id;
    const parent = (await gleif(`/lei-records/${lei}/ultimate-parent`)).body;
    if (parent?.data) {
      const a = parent.data.attributes;
      return { lei, ultimateParent: { lei: parent.data.id, name: a.entity.legalName.name, country: a.entity.legalAddress.country, jurisdiction: a.entity.jurisdiction ?? null, url: `https://search.gleif.org/#/record/${parent.data.id}` }, exception: null };
    }
    const exception = (await gleif(`/lei-records/${lei}/ultimate-parent-reporting-exception`)).body;
    return { lei, ultimateParent: null, exception: exception?.data?.attributes?.reason ?? null };
  }
  return { lei: null, ultimateParent: null, exception: null };
}

// ---- Walk every chain ------------------------------------------------------
const operating = new Set(Object.values(sites).map(site => site.companyNumber));
const companies = {};
const review = {};
const queue = [...operating];
while (queue.length) {
  const number = queue.shift();
  if (companies[number]) continue;
  const url = `${webBase}/company/${number}`;
  const record = mode === "api" ? await fromApi(number) : await fromWeb(number);
  const lei = await gleifFor(number);
  companies[number] = { name: record.name, url, pscUrl: `${url}/persons-with-significant-control`, found: record.found, profile: record.profile, pscs: record.pscs, statements: record.statements, gleif: lei };
  const activePscs = record.pscs.filter(psc => psc.active);
  for (const psc of activePscs) {
    const byName = await numberByName(psc);
    if (byName) { psc.ukCompanyNumber = byName; psc.ukCompanyNumberFrom = "register-name"; log(`  ${psc.name}: no number on the register, found by exact name as ${byName}`); }
  }
  if (operating.has(number) || (record.found && !activePscs.length)) review[number] = { name: record.name, profile: record.profile, officers: await officers(number) };
  log(`${number} ${record.name} ${record.profile?.status ?? "?"} pscs=${activePscs.length}/${record.pscs.length} statements=${record.statements.length} lei=${lei.lei ?? "-"}`);
  for (const psc of activePscs) if (psc.ukCompanyNumber && !companies[psc.ukCompanyNumber]) queue.push(psc.ukCompanyNumber);
}

const sources = mode === "api"
  ? { name: "Companies House register of persons with significant control, read through the Companies House API", url: webBase, api: apiBase }
  : { name: "Companies House, Find and update company information (persons with significant control)", url: webBase };
writeFileSync(out, `${JSON.stringify({
  retrieved,
  sources: {
    companiesHouse: { ...sources, licence: "Open Government Licence v3.0", attribution: "Contains public sector information licensed under the Open Government Licence v3.0." },
    gleif: { name: "GLEIF, Global LEI Index (Level 2 relationship data)", url: "https://search.gleif.org/", api: "https://api.gleif.org/api/v1", licence: "CC0 1.0" },
  },
  coverage: { visibleSites: visibleCount, sitesWithCompany: Object.keys(sites).length, companies: Object.keys(companies).length },
  sites,
  companies,
}, null, 1)}\n`);
const reviewOut = process.env.CH_REVIEW_OUT ?? path.join(cacheDir, "review.json");
writeFileSync(reviewOut, `${JSON.stringify({ retrieved, mode, companies: review }, null, 1)}\n`);
console.log(JSON.stringify({ mode, sites: Object.keys(sites).length, companies: Object.keys(companies).length, review: reviewOut }));
