# Cloudflare Workers + D1

The app is prepared for **Workers**, not static Cloudflare Pages. It keeps Next.js,
OpenFreeMap and all country/facility URLs. The OpenNext adapter packages server rendering;
D1 replaces the Node-only SQLite repository. Local Node development still uses SQLite
(or the explicit fictional demo repository).

**Canonical site:** https://datacenteratlas.sefaoruc.com, the UK-only atlas (worker
`data-center-atlas`, custom domain on the `sefaoruc.com` zone, D1 `atlas-20261207`, bound on main in `b9d17d5`).
`workers_dev` stays enabled, so https://data-center-atlas.sefa9620.workers.dev 301-redirects to the same path on the custom domain. The `DB` binding in
`wrangler.jsonc` names the database the next deploy will read. See
[Production state and the next deploy](#production-state-and-the-next-deploy) for the
current databases, the exact deploy and rollback commands, and which old databases can go.
Data files, credentials and local D1 state are intentionally ignored by Git.

## Local verification

Use Node 22.13+ and npm. Start from this directory:

```sh
npm ci
npm run cf:types
npm run cf:db:export
npm run cf:db:migrate:local
npm run cf:db:import:local > /tmp/atlas-d1-import.log
npm run cf:build
npm run cf:preview
```

Preview: `http://localhost:3002`. Export reads `data/atlas.sqlite` (or `ATLAS_DB_PATH`).
It also accepts positional input/output paths:
`npm run cf:db:export -- /path/to/atlas.sqlite data/d1-snapshot.sql`.
If starting from a clean checkout, first reproduce the authorized import and research
updates described in `docs/sources/RINGMAST4R.md` and `docs/RESEARCH.md`, or deliberately
set `ATLAS_DATA_MODE` to `demo` in Wrangler vars. Imported mode never silently falls back.

`npm run dev` / `npm run build` remain the Node/SQLite commands. `cf:build` replaces the
server data entry point during compilation and checks that native SQLite is absent.
Both builds use `.next`, so don't run them concurrently. Preview executes `.open-next`.

```sh
npm run lint
npm run typecheck
npm test
npm run build
npm run cf:build
npx wrangler deploy --dry-run --outdir .wrangler/deploy-check
```

Tests include real local D1 bindings through Wrangler; the test runner needs loopback
network permission to start the local Workers runtime. No remote database is used.
Workers binding types are generated without global runtime types, to avoid collisions
with MapLibre's browser DOM types. Re-run `cf:types` after changing bindings.

## First production setup

1. Authenticate with `npx wrangler login`, then confirm the intended account with
   `npx wrangler whoami`. For CI use a scoped Cloudflare API token stored as a secret.
2. Create a D1 database: `npx wrangler d1 create atlas-YYYYMMDD`. Copy its `database_name` and
   `database_id` into the `DB` binding in `wrangler.jsonc`. That binding is the only place the
   database is named: every `cf:db:*` script addresses it as `DB`. In a multi-account environment
   also set the intended `account_id`.
3. Apply schema and transfer the local authorized snapshot:

   ```sh
   npm run cf:db:migrate:remote
   npm run cf:db:export
   npm run cf:db:import:remote > /tmp/atlas-d1-remote-import.log
   ```

4. Verify counts against `data/d1-snapshot.sql.json`:

   ```sh
   npx wrangler d1 execute DB --remote --command "SELECT count(*) AS facilities FROM facilities; SELECT count(*) AS mapped FROM facilities WHERE is_demo=0 AND latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180; SELECT count(*) AS profiles FROM research_profiles; SELECT count(*) AS facts FROM research_facts; SELECT count(*) AS routes FROM facility_routes; SELECT count(*) AS hidden FROM facility_hidden; SELECT count(*) AS redirects FROM facility_redirects;"
   ```

   Prepared snapshot (5 December 2026, researched Overviews for all 191 visible UK sites,
   after applying every file in `research/profiles/` with `npm run research -- --action apply`):
   **17,915 stored / 6,187 mapped** (186 of them hidden), 428 profiles, 2,356 facts,
   17,915 routes, 140 facility redirects, 1,000 queue entries, 627 sources;
   sha256 `c22fb26d188323873bc4ae92f986e9c7f5721b8b362ec48ccf0c54ba5ebd57d0`.
   (`atlas-20261205` holds the government-registers snapshot, sha256 `8734c029…293b`; the live
   `atlas-20261207` holds the Companies House sweep, sha256 `098e944a…ca53`, below.)
   Only mapped, non-hidden imported facilities are shown in discovery, and only in the
   countries opened in `src/domain/countries.ts` (currently the UK: 191 sites, 13 of them
   under construction or planned).
   Not all research profiles contain verified facts. Attribution and location accuracy notes remain.
5. Deploy with the canonical origin. `wrangler.jsonc` attaches
   `datacenteratlas.sefaoruc.com` as a custom domain and keeps `workers_dev` on, so the
   old `*.workers.dev` host can 301 to it:

   ```sh
   ATLAS_SITE_URL=https://datacenteratlas.sefaoruc.com npm run cf:deploy
   ```

   The `sefaoruc.com` zone is on this Cloudflare account, so that deploy creates the
   proxied DNS record and certificate. No separate DNS edit is required unless
   `datacenteratlas.sefaoruc.com` already has a conflicting record; remove that record
   and deploy again if Wrangler reports a conflict. The certificate can take a few
   minutes. Local dev (`localhost`) and Cloudflare version/preview hosts
   (`prefix-data-center-atlas.account.workers.dev`) are not redirected.
   The guard blocks the placeholder database ID, a missing `workers_dev` flag, or a
   missing/non-HTTPS/`workers.dev` site URL.
   `ATLAS_SITE_URL` is a **build-time** setting for canonical/Open Graph URLs; changing
   it requires rebuilding. Do not publish a localhost or `workers.dev` canonical origin.
6. Check `/`, `/api/explorer`, `/australia/canberra?tab=specs`, source/website links,
   combined filters, mobile map loading, and an old `/data-centers/[id]` redirect.
   Unknown detail URLs should return 404; POST `/api/explorer` should return 405.

For Cloudflare Git builds use the repository's app directory as root, install dev
packages, and set `ATLAS_SITE_URL=https://datacenteratlas.sefaoruc.com` as a build variable. Build command: `npm run cf:build`.
Deploy command: `node scripts/check-cloudflare-deploy.mjs && npx opennextjs-cloudflare deploy`.
The D1 binding and initial data import must be completed first. No local database is
available in Git builds and none is needed after D1 is populated. Review Workers CPU,
script size and D1 read quotas for the intended traffic; plan limits are not load-tested.

## Data updates and rollback

Make authorized imports and research edits locally, validate them, and export again.
The snapshot contains six application tables, preserves identifiers and source evidence,
and uses idempotent upserts. Missing records are **not deleted**. Conflicting unique
identifiers/routes fail instead of silently merging records. No public upload endpoint exists.

For production updates, create a **new D1 database**, apply migrations, import the full
snapshot, verify it, then change the binding and deploy a new Worker version. Keep the
previous database until rollback is no longer needed. This avoids readers seeing partially
updated data during a multi-statement import, and keeps removed research facts from
lingering in an existing database. Reimporting into the same database is useful locally,
but is additive and not a full replacement. Never point a public Worker at a partially
imported database. Worker rollback also needs the corresponding previous D1 binding.

Keep SQLite backups and the export manifest outside Git. D1 remains persistent separately
from Worker deployments. Public routes are read-only and uncached; no R2 cache bucket,
image service, API key for OpenFreeMap, or public administrative credentials are required.

## Production state and the next deploy

The site is UK-only (`enabledCountries = ["GB"]`). The custom domain is
`datacenteratlas.sefaoruc.com`; `workers_dev` stays on so
`data-center-atlas.sefa9620.workers.dev` 301-redirects to the same path. D1 databases on the account:

| database | state |
| --- | --- |
| `atlas-20261207` | **live**, id `347b1fec-8ee9-4523-9be5-da6c5b700ec9` (Companies House and public-data sweep: 239 sites, 186 hidden, 140 redirects; binding commit `b9d17d5`) |
| `atlas-20261206` | previous live database (more UK sites and insights: 194 sites; binding commit `38e8d8a`) |
| `atlas-20261205` | older live database (government registers: 191 sites, 186 hidden, 140 redirects; main `3e83a82`) |
| `atlas-20261204b` | older live database (map pins: 178 sites; main `30c3cf2`) |
| `atlas-20261204` | older live database (UK coverage sweep: 178 sites; old postcode pins) |
| `atlas-20261203` | older live database (UK launch: 174 sites, 187 hidden, 139 redirects) |
| `atlas-20261202` | older live database (165 sites, old slugs, no `facility_redirects`) |
| `atlas-20261201`, `atlas` | older snapshots |

**Last deploy (Companies House and public-data sweep), now live on `atlas-20261207`.** Kept as
the reference recipe for the next database. The `data/companies-house-sweep`
branch adds 45 visible UK sites (39 from public PeeringDB facility records, 6 from planning
applications found through PlanIt), PeeringDB links on 9 more existing sites, and an
"Operating company" section from the Companies House register on 182 sites. Visible sites go
from 194 to **239** (219 operational, 4 under construction, 16 planned). Hidden records and
redirects do not change. The only schema change is a new `Company` fact category in the
research JSON; there is no new migration. It needs a **new** database (suggested name
`atlas-20261207`); never re-import into the database the live Worker reads. Steps, from the
merged main:

```sh
npx wrangler whoami                                   # confirm the account
# Rebuild data/atlas.sqlite as in docs/sources/RINGMAST4R.md, then curate and apply every profile:
npm run curate -- --file research/uk-curation.json
for f in research/profiles/*.json; do npm run -s research -- --action apply --file "$f"; done
npm run cf:db:export                                  # expect sha256 098e944a…ca53 and the counts below
npx wrangler d1 create atlas-20261207                 # note the database_id
# Put database_name/database_id into the DB binding in wrangler.jsonc, commit
# ("Point the D1 binding at atlas-20261207"), then:
npm run cf:db:migrate:remote                          # 001–005
npm run cf:db:import:remote > /tmp/atlas-d1-remote-import.log
npx wrangler d1 execute DB --remote --command "SELECT count(*) FROM facilities; SELECT count(*) FROM facility_hidden; SELECT count(*) FROM facility_redirects; SELECT count(*) FROM research_profiles; SELECT count(*) FROM research_sources; SELECT count(*) FROM research_facts; SELECT count(*) FROM facilities WHERE country_code='gb' AND is_demo=0 AND latitude IS NOT NULL AND id NOT IN (SELECT facility_id FROM facility_hidden);"
# expect 17,963 / 186 / 140 / 476 / 1,150 / 3,406 / 239   (6,235 mapped; 1,000 queue entries)
ATLAS_SITE_URL=https://datacenteratlas.sefaoruc.com npm run cf:deploy
npx wrangler deployments list                         # note the new and previous version IDs
```

The full export sha256 is `098e944a2373c7abbed42f80df53eecf3b13f73a666fefb51d9dfcfce034ca53`.
Extra live checks for this deploy: `/` shows "239 sites mapped";
`/united-kingdom/equinix-ld8` has an "Operating company" section naming Equinix (UK) Limited
(03672650) with a Companies House link; `/united-kingdom/uk-servers-coventry` 200 with a
PeeringDB source; `/united-kingdom/microsoft-thames-valley-park-data-centre` 200 with a
"Planned" badge; `/united-kingdom/aston-martin-f1-silverstone-data-centre` 200.

Live checks after the previous (researched Overviews) deploy, still valid:
`/` 200 with a sites-mapped count; `/united-kingdom/iomart-nottingham-dc3` shows "About this
facility" with the iomart description and no "Data centers (c) Ringmast4r" line at the top
(attribution sits in "Sources & attribution" at the bottom); `/united-kingdom/equinix-ld8`,
`/united-kingdom/datavita-dv1`, `/united-kingdom/echelon-lcy10` and
`/united-kingdom/natwest-melville-gate-data-centre` 200 with a description and sources;
`/united-kingdom/aws-didcot-north-campus` 200 with a "Planned" badge and a description;
`/united-kingdom/london-8-2` 301 → `/united-kingdom/equinix-ld8`; POST `/api/explorer` 405;
an unknown facility 404. Check one Overview on a phone-width viewport.

**Rollback:** `npx wrangler rollback` (or `npx wrangler rollback <previous-version-id>`).
A Worker version carries its own bindings, so the previous version comes back with
its own database (`atlas-20261206` for the current deploy) and needs no data change.
To roll back through Git instead, revert the binding commit on main and redeploy with
`ATLAS_SITE_URL` set. Never re-import into a database that a live Worker is reading.

**Old databases:** `atlas`, `atlas-20261201` and `atlas-20261202` can be deleted once
`atlas-20261204` has been stable for about a week (`npx wrangler d1 delete <name>`);
nothing deployed can roll back to them. Keep `atlas-20261203` and `atlas-20261204` until
`atlas-20261204b` is stable, keep `atlas-20261204b` until `atlas-20261205` is stable,
keep `atlas-20261205` until `atlas-20261206` is stable, and keep `atlas-20261206` until
the live `atlas-20261207` is stable, because each is the rollback target for the next.

## Verification and remaining requirements

Validated locally on each change: lint, TypeScript, the test suite (including real local
D1 bindings), the Node production build, the Cloudflare bundle and the D1 schema/import.
Account quotas and production load testing remain account-specific steps.

The dependency audit currently reports nine linked advisories in the existing
`braces`/`micromatch` build-tool dependency chain (ESLint/shadcn). No compatible patched
version was offered by the audit; avoid the suggested breaking downgrade. Those CLIs
are not exposed through the public Worker, but keep following upstream fixes.

References: [OpenNext setup](https://opennext.js.org/cloudflare/get-started),
[bindings](https://opennext.js.org/cloudflare/bindings),
[D1 import/export](https://developers.cloudflare.com/d1/best-practices/import-export-data/).
