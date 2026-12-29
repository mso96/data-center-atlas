# Data Center Atlas

[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

A map of the United Kingdom's data centres, built from official sources. Every site on the
map has its name, operator and street address checked against the operator's own website
or a UK government record (Environment Agency permits, council planning portals), and its
pin sits at the official postcode (postcodes.io, ONS/OS open data), or at the site point of
its Environment Agency permit or the operator's own map where one exists. Sites that share a
point share one marker, which lists them all. Each facility page links
to its source. The public About page (`/about`) explains coverage, verification and how to
report a correction.

Live at https://datacenteratlas.sefaoruc.com (Cloudflare Workers + D1). The atlas
covers the UK only; there are no plans to open other countries.

**239 UK sites are shown** (last reviewed 6 December 2026) from 103 operators in England,
Scotland, Wales and Northern Ireland: 219 operational, 4 under construction and 16 planned,
each labelled with its status. 39 of them come only from public PeeringDB facility records
and six from planning applications (found through PlanIt); their Overview says so. 182 sites
show the operator's UK company from the Companies House register, with how it was matched. Records that turned out to be offices, closed
sites, duplicates or unverifiable are hidden, not deleted. The review, decision by decision,
is in [`research/uk-audit-2026-12.csv`](research/uk-audit-2026-12.csv); it is applied from
[`research/uk-curation.json`](research/uk-curation.json) with `npm run curate`, which also
moves reviewed sites to official-name URLs and keeps 301 redirects from their old paths.

The starting list came from Ringmast4r's
[Global-Data-Center-Map](https://github.com/Ringmast4r/Global-Data-Center-Map); see
[source attribution, license and import instructions](docs/sources/RINGMAST4R.md). Other
countries from that import stay in storage behind the country flag in
`src/domain/countries.ts` and are not shown. Sites found in industry directories but not yet
confirmed by an official source are left off the map until they are. Research profiles with cited specifications
are described in [Research status](docs/RESEARCH.md).

The app is a dark facility explorer (OpenFreeMap Dark, MapLibre clusters, URL-synchronised
search, filters and selection) over a replaceable demo/SQLite/D1 repository. A clean
checkout defaults to demo mode until the documented import is reproduced.

```sh
npm ci
npm run dev
```

Open http://localhost:3000. Requires Node >=22.13. Map worker assets are generated
before dev/build. Run `npm run validate` for lint, type checking, tests and the build.
`node scripts/og-images.mjs` redraws the share images in `public/og` from the local data.

The UK Power Networks figures refresh themselves: a GitHub Actions workflow checks for new
data every Monday and opens a pull request when something changed. It needs a `UKPN_API_KEY`
repository secret; see [Automated UKPN refresh](src/data/insights/snapshots/NOTES.md#automated-ukpn-refresh).

- [Contributing: PRs welcome](CONTRIBUTING.md)
- [Project plan and verification](PROJECT_PLAN.md)
- [Cloudflare Workers + D1: live setup, next deploy and rollback](CLOUDFLARE.md)
- [SQLite setup and deployment](docs/DEPLOYMENT.md)
- [Authorized CSV/GeoJSON imports and column mappings](docs/DATA_IMPORT.md)

Set `ATLAS_DATA_MODE=imported` and `ATLAS_DB_PATH` only after database setup and an
authorized import. The app has a GET-only read API; administrative imports run locally.
