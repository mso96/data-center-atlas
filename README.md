# Data Center Atlas

A map of the United Kingdom's data centres, built from official sources. Every site on the
map has its name, operator and street address checked against the operator's own website
or a UK government record (Environment Agency permits, council planning portals), and its
pin sits at the official postcode (postcodes.io, ONS/OS open data). Each facility page links
to its source. The public About page (`/about`) explains coverage, verification and how to
report a correction.

**174 UK sites are shown** (2 December 2026): 170 operational, 2 under construction and
2 planned, each labelled with its status. Records that turned out to be offices, closed
sites, duplicates or unverifiable are hidden, not deleted. The review, decision by decision,
is in [`research/uk-audit-2026-12.csv`](research/uk-audit-2026-12.csv); it is applied from
[`research/uk-curation.json`](research/uk-curation.json) with `npm run curate`, which also
moves reviewed sites to official-name URLs and keeps 301 redirects from their old paths.

The starting list came from Ringmast4r's
[Global-Data-Center-Map](https://github.com/Ringmast4r/Global-Data-Center-Map); see
[source attribution, license and import instructions](docs/sources/RINGMAST4R.md). Other
countries from that import stay in storage behind the country flag in
`src/domain/countries.ts` and are not shown. Research profiles with cited specifications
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

- [Project plan and verification](PROJECT_PLAN.md)
- [Cloudflare Workers + D1 setup](CLOUDFLARE.md)
- [SQLite setup and deployment](docs/DEPLOYMENT.md)
- [Authorized CSV/GeoJSON imports and column mappings](docs/DATA_IMPORT.md)

Set `ATLAS_DATA_MODE=imported` and `ATLAS_DB_PATH` only after database setup and an
authorized import. The app has a GET-only read API; administrative imports run locally.
