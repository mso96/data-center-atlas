# Data Center Atlas — application and research progress

## Current state (4 December 2026)

**The atlas is finished as a UK-only site.** Ireland, the rest of Europe and a custom
domain are out of scope.

- **Live:** https://data-center-atlas.sefa9620.workers.dev, on Cloudflare Workers with D1
  `atlas-20261204b` (main `30c3cf2`): **178 sites** (170 operational, 3 under construction,
  5 planned) from 59 operators in 74 towns, 186 hidden records, 140 old-URL redirects.
  Sites that share one point share one marker, which lists every site.
- **Next deploy** (branch `polish/uk-gov-registers`): 13 sites from the Environment Agency
  and SEPA registers bring the map to **191 sites** (178 operational, 3 under construction,
  10 planned) from 64 operators in 78 towns; hidden records and redirects are unchanged.
  It needs a new D1 database (`atlas-20261205`); see
  [CLOUDFLARE.md](CLOUDFLARE.md#production-state-and-the-next-deploy) for the commands,
  live checks, rollback, and which old databases can be deleted once it is stable.
- **Data rules:** every visible site traces to the operator's own page or a UK government
  record (Environment Agency permit, council or planning record). Its pin is the postcode
  centroid of that official address (postcodes.io), unless an official source places the
  building (an operator's own map) or the site (an Environment Agency permit grid reference);
  each record says which (`locationPrecision`). Directories (Data Center Map,
  Baxtel, datacenters.com and others) are used only to find candidates. Records that are
  offices, duplicates, closed or unverifiable are hidden with a reason, never deleted.
- **Where the decisions live:** `research/uk-curation.json` (fixes, additions with status,
  hidden list; applied with `npm run curate`), `research/uk-audit-2026-12.csv` (one row per
  decision), `src/data/facility-redirects.json` (301s from old slugs).
- **Pages:** map explorer with search and operator/town/status filters, a page per site
  with its official source, About & sources, `sitemap.xml`, `robots.txt` and share images
  (`node scripts/og-images.mjs`).
- **Known gaps:** sites that publish no street address (Microsoft, several Iomart and VIRTUS
  buildings, CyrusOne LON6 and others) are not shown until an official source gives one.

Everything below is the development history; its figures are as of the dates given.

## History

**Local data in October 2026: 17,875 imported facilities from Ringmast4r's attributed
Global-Data-Center-Map snapshot; 6,086 were mapped.** This is a static snapshot, not
a live feed. Demo mode remains available and is the default for a clean checkout.
See [source, license, mapping, exclusions and reproduction](docs/sources/RINGMAST4R.md).

## Mapped explorer and separate profiles

The public explorer now shows only the 6,086 geolocated facilities. Its title is
“Discover data centers”. Each mapped facility has a dedicated Overview / Specs /
Location page, with safe filter-preserving Back to map navigation and linked sources.
Migration 002 stores research separately from imported records. The 1,000-candidate
selection is complete; **official-source research is 131 reviewed, 57 enriched, 858 pending, 11 in progress** (6 October 2026).
The latest 50-candidate group has 49 completed reviews: 14 with publishable facts
and 35 without a reliable facility match; one remains in progress. A separate
evidence audit withdrew 58 unsupported automatically generated reviews and
location facts. See [the individual outcomes](docs/RESEARCH_2026-10-05.md).
The requested 1,000-facility research is not complete. See [research workflow and
progress](docs/RESEARCH.md) and `research/report.json`.

## Architecture

Next.js 16 App Router, React 19, strict TypeScript, Tailwind CSS 4, shadcn/ui,
MapLibre GL JS 6.11.2, and SQLite through Node's `node:sqlite`. npm lockfile included.
Node >=22.13 required; validated on Node 26.8.1 / npm 11.19.0.

The established Phase 2 map architecture is retained: **official OpenFreeMap Dark
+ direct MapLibre**, not Creative Tim. Phase 2 explicitly removed that wrapper.
The geographic style, globe projection, attribution and original panel design remain.

```text
src/app/                       Server page, loading/error boundaries, theme tokens
src/app/api/explorer/           GET-only, no-cache read endpoint
src/components/layout/         Shared query/selection state, URL sync, mobile sheet
src/components/explorer/        Search, filters, tags, list, details, states
src/components/map/            Direct MapLibre globe, clusters and selection layer
src/components/ui/             Shared shadcn component
src/domain/                    Model, runtime validation, URL/filter contracts
src/data/repository.ts          Replaceable async repository contract
src/data/demo/                  Explicit fictional in-memory adapter
src/data/sqlite/                Database access, migrations, persistent adapter
src/data/explorer.ts            Consistent list/map/options/selection read service
src/data/index.ts               Server-only mode boundary
src/import/                    CSV/GeoJSON parsing, normalization, upsert reporting
migrations/                    Versioned SQL schema and indexes
scripts/                       Local migration/import commands, worker preparation
fixtures/                      Clearly fictional CSV, GeoJSON and column mappings
tests/                         Repository, query, SQLite and importer checks
docs/                          Detailed import and deployment instructions
```

## Data and repository contract

`DataCenter` retains all Phase 1 fields: internal/source IDs, name/operator,
country/city/address, coordinates, description/image, status, MW, m², Tier metadata,
PUE, operational year, source URL/update date, import timestamp and explicit demo flag.
Unknown optional values are null. Latitude/longitude are finite WGS84 degrees in
[-90,90]/[-180,180]; incomplete pairs remain searchable but never become points.
GeoJSON uses **[longitude, latitude]**. PUE is dimensionless, power is MW, area m².
Source date and import timestamp are independent; no invented source update dates.

The async interface still exposes `list`, `getById`, `getFilterOptions`, and
`getMapFeatures`. Text search is case-insensitive substring matching across name,
operator, city, country (also country code, address and description). Exact filters
for country/city/operator/status combine with AND. SQL uses bound parameters;
percent/underscore are literal search characters. Results use stable internal-ID
order, one-based pagination, and total counts independent of loaded page size.

SQLite stores the validated complete model as JSON with indexed identifier/filter
columns. Migration 001 adds uniqueness for source namespace + source ID, coordinate
checks, and country/city/operator/status/identity indexes. Runtime reads validate
stored records. A server-only boundary prevents database imports into client code.

## Completed scope

### Phase 1

Established stack, nullable model, filter/repository contracts, fictional adapter,
seven initial contract tests, theme tokens and shell.

### Phase 2

Built the black interface, 380 px desktop sidebar, independent scrolling and mobile
bottom sheet. Integrated the verified official Dark style endpoint
`https://tiles.openfreemap.org/styles/dark`, globe projection, map controls,
fullscreen/reset, loading/error/retry, resize observation, and selection/detail views.

### Phase 3

- Persistent SQLite repository, transactional migrations and administrative imports.
- Explicit server modes: `demo` is the default in-memory adapter; `imported` reads
  only non-demo rows from SQLite. Fixture imports stay flagged as demo and are
  excluded from imported mode. Missing storage returns an error, never demo fallback.
- CSV/GeoJSON importer with explicit column mappings, source namespaces, stable
  source IDs, country/date/unit normalization, coordinate checks, URL validation,
  dry runs, deterministic upserts and per-row inserted/updated/skipped/invalid reports.
  Conflicting IDs and ambiguous natural-identity duplicates are flagged, not merged.
  No deletion of records absent from a later file. No public upload/write endpoint.
- Search debounces for 300 ms; cancelled requests and a per-effect active guard
  prevent older responses replacing new state. Failure keeps the last successful
  list/map marked as stale and allows retry. Invalid rows produce actionable reasons.
- Country/city/operator/status filters, individual tags, clear-all and country-scoped
  city choices. Changing country clears city; invalid shared country/city combinations
  are normalized by the server. Empty views and unavailable data have explicit states.
- Search, filters, page and selected ID are stored in URL parameters. Refresh and
  browser history restore them. Results have 20-item pagination; counts include all
  matches. Back from details returns to results **without clearing selection**, so
  pagination preserves the selected facility. Excluding filters clear selection.
- List and map receive one consistent filtered response; persistent reads share a
  transaction snapshot. All matching geolocated facilities are mapped, not only the
  loaded page. A visible message explains the total-vs-mapped difference.
- Clustered GeoJSON source, count labels and click-to-expand. Individual points appear
  as clusters separate. Selected facility uses an independent unclustered orange
  source/layer so it stays visible even inside a cluster. Camera focus depends only
  on selected ID/coordinates; unrelated query/page updates do not reset it.
- Safe source links, available metadata, null-value labels and demo/imported indicators
  remain synchronized. Keyboard focus restoration, mobile collapse/expand, map
  resizing and reduced-motion handling are preserved.

## Run and validate

```sh
npm ci
npm run dev
npm run db:migrate       # only needed for persistent storage
npm run import -- --file PATH --format csv --mapping PATH --source SOURCE --authorized --dry-run
npm run validate        # lint + type checking + all tests + production build
npm start               # after production build
```

See [setup and deployment](docs/DEPLOYMENT.md) and
[column mapping and authorized imports](docs/DATA_IMPORT.md) for full instructions.
Default database path is `data/atlas.sqlite`; override `ATLAS_DB_PATH`.
`ATLAS_DATA_MODE=imported` activates persistent records. These variables are server
only. Administrative scripts use shell environment variables rather than loading
Next's `.env.local` automatically.

The dev/build scripts use Webpack. Predev/prebuild copy both MapLibre worker modules
from the installed version. Generated worker assets are omitted from Git and lint;
application code has no map-specific React lint exemptions.

## Verification results

- 21 automated tests pass, including verification-first ordering before pagination
  and exclusion of pending/in-progress/conflicting-only research from badges.
  Existing coverage includes original contracts, SQLite persistence/reopen and migration
  repeatability, unit/country/date normalization, GeoJSON order/null geometry,
  invalid-coordinate/URL/date/header reports, repeated imports, dry-run isolation,
  duplicate ambiguity, fixture separation, SQL/demo filter parity and injection-like
  search strings, all-matching map counts, pagination/selection and URL round trips.
- CLI smoke test: dry run reported 2 possible inserts, real **fixture** import inserted
  2, identical reimport inserted 0 and skipped 2. This used a separate test database.
- Browser checks: clicking a map point opened the correct facility and URL; search + country + city + operator + status produced the same
  list/map match; keyboard selection opened correct details; refresh retained the
  selected facility and all URL filters. A country change removed the invalid city
  and excluded selection. Fast successive searches settled on the final input.
- Missing-coordinate search returned one list result and zero map points with an
  explanation; mobile keyboard activation opened its details without a fabricated
  location. Desktop/mobile layout and attribution remain usable.
- Read-API checks verified filter/selection data, fixture exclusion from imported
  mode, HTTP 405 for POST, and HTTP 503 with no demo fallback when the database is unavailable.
- Lint, TypeScript, and production build pass. No application browser errors were
  observed during the tested flows. The imported snapshot was also checked in the
  browser for cluster expansion and combined filters; production load testing remains
  a deployment task. Pagination is additionally covered with 45 synthetic records.

## External dependencies and limitations

- **Current snapshot:** Ringmast4r grants attributed reuse; its license and import
  report are retained under `docs/sources/`. Coordinates and place names are not
  independently verified. Future source updates require identity and rejection review.
- **Alternative source/license:** [Data Center Map exports](https://www.datacentermap.com/research/)
  currently lists CSV/GeoJSON and other export formats; API access is described as
  forthcoming. Its [Terms of Use](https://www.datacentermap.com/legal/terms/) restrict
  automated retrieval, external database reuse and redistribution without permission.
  Obtain a licensed export and confirm this application's audience/display/API rights.
  No website facility records were scraped and no live integration is claimed.
- **Hosting:** Node hosting uses persistent SQLite storage. Cloudflare Workers uses
  the D1 adapter described in [CLOUDFLARE.md](CLOUDFLARE.md); SQLite is never bundled
  into the Worker. Remote account setup and the first remote data import remain deployment steps.
- **Map service:** WebGL and access to OpenFreeMap are required. Its official Dark
  style references `circle-11`, absent from its published sprite; this can emit a
  nonfatal upstream warning. Geographic styling has not been altered to hide it.
- Reduced-motion paths are implemented and reviewed against MapLibre's camera
  behavior; OS preference switching and forced GPU loss were not simulated.
- The originally referenced composition screenshot was not supplied; the existing
  approved written composition and Phase 2 implementation were preserved.

## Country-based facility URLs (October 5)

- Public profiles use `/<country>/<facility-name>` (for example
  `/united-kingdom/london-and-west`). Migration 003 stores a unique route per
  existing facility ID; duplicate names receive numeric suffixes. Reimports keep
  previously allocated routes, including when a facility is renamed.
- Run `npm run db:migrate` before starting an updated imported-mode deployment.
  It backfills existing records; future authorized imports allocate routes locally.
- Old `/data-centers/[id]` URLs permanently redirect (308), preserving the active
  section and map return state. All list links, panel links and section navigation
  use the country-based route.
- Profiles have individual titles, descriptions, canonical URLs and Open Graph
  metadata. Set `ATLAS_SITE_URL=https://your-production-domain` at deployment;
  the local fallback is `http://localhost:3001`. Canonicals omit navigation queries.
- Placeholder city/operator/address values such as TBC, TBD and N/A are hidden
  without altering original stored source records. The compact panel uses the
  existing footer attribution instead of repeating the Ringmast4r source block.
- Route collision handling, lookup, persistence after reimport, return state and
  placeholder normalization are covered by automated tests.

## Official website links and next research group (October 6)

- At a glance shows a cited, identity-checked HTTPS website for reviewed profiles.
  Missing links are hidden. Host-facility links are explicitly labelled, including Canberra.
- Added website links to 27 earlier profiles and 17 newly researched profiles (44 total).
- Researched the next fixed 50-candidate group: 22 enriched with cited Specs,
  22 reviewed without publishable facility facts, and six still in progress.
  See [the progress report](docs/RESEARCH_2026-10-06.md) and its evidence limitations.
  No claim is made that all 50 reviews, or the full 1,000, are complete.


## Cloudflare preparation (October 6)

- OpenNext 1.20.8 packages the existing Next.js 16.3.8 app for Workers. Node/SQLite
  development and administrative imports remain available. Cloudflare builds replace
  only the server repository entry point; a bundle check rejects native SQLite leakage.
- D1 implements list/search/filter/pagination, verified-first ordering, map features,
  stable country URLs and research/website lookup. Bindings are obtained per request;
  D1 sessions provide sequential consistency. Publish new immutable database snapshots
  rather than editing the live database during multi-query reads.
- All three migrations work in D1. The local snapshot contains 17,875 stored facilities,
  6,086 mapped facilities, 17,875 routes, 1,000 queue entries, 190 research profiles,
  184 source entries and 422 facts. Profile count includes pending/in-progress records;
  it does not mean 190 verified/enriched facilities.
- Export produces ignored SQL plus a SHA-256/count manifest. Repeatable upserts retain
  IDs, links and research and never delete absent records. No public write route was added.
- D1 round-trip/parity test passes alongside all 24 existing tests (25 total), covering
  combined filters, pagination, source verification, missing coordinates, hidden demo
  records, profile/website preservation, repeated imports and unavailable storage.
- Cloudflare production packaging and local D1 preview are verified. This is deployment
  preparation, **not a live Cloudflare deployment**. Set a real D1 ID and public site URL,
  import/verify the remote snapshot, then deploy using [CLOUDFLARE.md](CLOUDFLARE.md).
