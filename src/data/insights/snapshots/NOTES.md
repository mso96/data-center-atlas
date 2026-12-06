# How the government snapshots were derived

Retrieved 5 December 2026. The numbers in the JSON files are cells from the workbooks, counts of workbook rows, or a unit conversion. Nothing is estimated, interpolated or copied from a secondary write-up.

Regenerate with `python3 scripts/insights/derive-snapshots.py` after downloading the three workbooks to the paths named at the top of that script. The script needs `openpyxl`, which is not an application dependency. The app reads the JSON only.

## DESNZ electricity and site counts

Workbook: [Data centre electricity consumption in Great Britain, 2020 to 2024](https://assets.publishing.service.gov.uk/media/6a3e9f32eaee00074150f678/Data_centre_electricity_consumption_in_Great_Britain__2020_to_2024.xlsx), published 30 June 2026 with the [Energy Trends article](https://www.gov.uk/government/publications/energy-trends-june-2026-special-feature-article-data-centre-electricity-consumption-in-great-britain-2020-to-2024).

- `Table_1` is the number of data centres in operation.
- `Table_2` is electricity consumed from the grid, in TWh.
- `Table_3` is that consumption as a proportion of all electricity consumed from the grid.
- Great Britain is the `Great Britain` row. The eight `areas2024` rows are the rows that add up to Great Britain. Nested rows such as Slough are not added again. The script checks that the eight site counts and the eight TWh figures add up to the Great Britain row.
- The article's "4.5 TWh" and "2%" are stored as the article's own rounding. The chart uses the table cells. In 2024 the table reads 4.45953758201 TWh and 0.017891992655392146 of grid electricity, which display as 4.46 TWh and 1.8%.

Scope, from the cover sheet: colocation, managed hosting and hyperscale data centres matched to meters. Enterprise data centres are excluded. Northern Ireland is not covered.

## NESO projection

Workbook: [10 Year Outlook 2026 data workbook](https://www.neso.energy/document/386516/download), version 1, uploaded 9 September 2026. Sheet `ED1` says all demands are financial years. The row is `Data Centres`, unit GWh, scenario `Ten Year Outlook`, measure `Annual Demand`. Years with a blank cell are omitted (2023 and 2024 on that row). Terawatt-hours are those gigawatt-hours divided by 1,000.

This is a model, not a meter reading, and the years are financial years. It is not joined onto the DESNZ calendar-year series.

## Climate Change Agreements

Workbook: [Climate_Change_Agreements.xlsx](https://environment.data.gov.uk/api/file/download?fileDataSetId=e3525ee0-4725-4626-a21e-1687872602fc&fileName=Climate_Change_Agreements.xlsx), from the Environment Agency dataset [Climate Change Agreements](https://www.data.gov.uk/dataset/cd0b93c4-f785-482e-85a1-6a652f4b1864/climate-change-agreements).

- Facilities are `Facility` rows with sector ID `DATC`. 304 rows. 227 have `Currently in CCA scheme` of `Yes`.
- The operator count is distinct `Site Name` values on those 227 rows. The field guide says that, for data centres, the site name is the operator name. Spaces are trimmed and capitalisation is ignored, which brings the workbook's 87 raw strings to 81 names. `Vodafone UK Ltd`, `Vodafone Limited` and `Vodafone Ltd` stay separate.
- Targets are the six percentage-improvement cells on the `DATC` row of `Sector details`. The target type is relative and the unit is `MWh/IT energy (MWh)`. These are targets, not results.
- The workbook also has tonnes of CO2e on `TPR submissions`, per target unit and target period. That is not turned into a sector total: it is not published as one, two target-unit periods have two different primary figures, and 12 target units still in the scheme have no figure.

## UK Power Networks and EPC/DEC (energy snapshots)

Retrieved 6 December 2026 with `node --env-file=<keys> scripts/insights/fetch-energy-snapshots.mjs`. The script needs `UKPN_API_KEY` (UKPN Open Data Portal, Opendatasoft API v2.1) and `EPC_API_BEARER_TOKEN` (get-energy-performance-data.communities.gov.uk) in the environment, and a local `data/atlas.sqlite` built as in `docs/sources/RINGMAST4R.md` to list the visible UK sites (239 on that day, after `research/uk-curation.json` and every profile in `research/profiles/` are applied, as in CLOUDFLARE.md). Keys are never written to the files. Every number below is a published cell, a count of published rows, a sum or mean of published values, or a unit conversion (kVA ÷ 1,000 = MVA). Nothing is estimated.

UKPN data is licensed CC BY 4.0. Attribute "UK Power Networks". EPC and DEC data is Crown copyright, Open Government Licence v3.0.

### `ukpn-data-centre-demand.json`

From [Data Centre Demand Profiles](https://ukpowernetworks.opendatasoft.com/explore/dataset/ukpn-data-centre-demand-profiles/) (on 5 December the API refused access; on 6 December it returned all 6,168,270 rows). Aggregated server-side with ODSQL `avg(hh_utilisation_ratio)` grouped by `hour(local_timestamp)` or `year(local_timestamp)` in the `Europe/London` time zone, overall and per `dc_type`. A mean is over every half-hour row, so all sites together, weighted by how many half-hours each has. Site counts are distinct `anonymised_data_centre_name` values (96: 78 co-located, 18 enterprise). The field is documented as 0 to 1; 51,078 rows at 6 sites are above 1 (one site has 50,386 of them). They are kept, as published, and the page says so.

### `ukpn-network.json` and `ukpn-site-grid.json`

- **Which GSP serves a site**: the GSP whose polygon in [Licence Area Grid Supply Points Areas](https://ukpowernetworks.opendatasoft.com/explore/dataset/ukpn-grid-supply-points/) contains the site's map pin (ODSQL `intersects(geo_shape, geom'POINT(lon lat)')`). 73 of 239 sites fall in a UKPN GSP area, under 26 GSPs; the others are in another network operator's area. Two GSP polygons overlap at New Cross, so a site can list two GSPs. The pin is a postcode centroid for most sites, so this is the supply area of the address, not a published connection point.
- **Primary substation**: same test against [Primary Substation Distribution Areas](https://ukpowernetworks.opendatasoft.com/explore/dataset/ukpn_primary_postcode_area/): its name, the GSP it lists, `demandrag` and `demand` (UKPN's "unutilised capacity", %). That dataset is newer than the GSP polygons and names the feeding GSP itself, so for a few sites (for example Equinix LD8) it names a different GSP from the polygon; both are shown as published.
- **Primary headroom (MW)**: `demandavailablecapacity` from the [LTDS Capacity Heatmap](https://ukpowernetworks.opendatasoft.com/explore/dataset/ukpn-capacity-heatmap/), derived from the Network Scenario Headroom Report, whose headroom is in MW. Joined when the primary's name, with voltage tokens such as `11KV` or `33/11KV` removed and `&` read as `AND`, matches exactly one heatmap row. All 73 sites fall in a primary area; 61 of them match. The other 12 sites sit under six primaries with no unique match (Westferry Circus, Devonshire Sq, Holywell Grid, Beddington 132/11kV, Pondwicks Primary, Tottenham Grid) and show no MW figure.
- **New demand applications** at that primary: sum of `demand_numbers_received_total_number` from [LTDS Table 6](https://ukpowernetworks.opendatasoft.com/explore/dataset/ukpn-ltds-table-6-interest-connections/), same name join. Table 6 also has `demand_numbers_received_total_capacity`, but no unit is stated, so capacity is not used.
- **GSP import use**: [Grid Supply Points Overview](https://ukpowernetworks.opendatasoft.com/explore/dataset/ukpn-grid-supply-points-overview/), matched by GSP name, then FLOC. `maximum_observed_power_flow` and `asset_import_limit` are MW (the asset limit is indicative, per UKPN); `import_capacity_utilisation` is %.
- **GB peak forecast**: [Grid Supply Point Insights](https://ukpowernetworks.opendatasoft.com/explore/dataset/ukpn-gsp-insights/), `dataset = GB Peak`, `units = Active (MW)`, first and last regulatory year (2025-2026, 2033-2034). Distribution demand only, so it can be far below the observed GSP peak; some GSPs publish 0 or negative values, kept as published.
- **Large demand**: [Large Demand List](https://ukpowernetworks.opendatasoft.com/explore/dataset/ukpn-large-demand-list/), rows per `grid_supply_point` (names match the GSP polygons), split by `demand_technology_type`. The list is anonymised and has no data-centre flag, so it is all committed demand of 5,000 kVA or more, not data centres. Sums are rounded to whole kVA.
- **Carbon intensity**: [Carbon Intensity](https://ukpowernetworks.opendatasoft.com/explore/dataset/ukpn-carbon-intensity/) (beta), a rolling window of about 30 days (6 November to 6 December 2026). Mean of non-null `blended_carbon_intensity` (gCO₂/kWh) per `gsp_fl`, joined to the GSP polygon's FLOC, with the number of half-hours that had a value. Only EPN and SPN GSPs are in the dataset; London Power Networks is not, so London sites have no carbon figure. 9 of the 26 GSPs serving atlas sites have blended values.
- **Queue**: [Overall Queue Insights](https://ukpowernetworks.opendatasoft.com/explore/dataset/ukpn-overall-queue-insights/), all 20 rows; the page charts the `UKPN` total row by status. It is distributed generation and storage, not demand.
- **Data centres by local authority**: all 45 rows of [Data Centres by Local Authority](https://ukpowernetworks.opendatasoft.com/explore/dataset/ukpn-data-centres-by-local-authority/), MVA, as published.

### `epc-dec-certificates.json`

Every visible site with a postcode (239) was searched in the non-domestic EPC (`/api/non-domestic/search`) and DEC (`/api/display/search`) registers by postcode. 211 postcodes returned at least one certificate. The script writes every candidate to a file in the system temp directory (or `EPC_CANDIDATES_OUT`) for review; that file is not committed. Candidates were scored on shared address words and building numbers, then reviewed by hand; the reviewed list, with the basis for each match, is `scripts/insights/epc-dec-review.json`. A certificate is attached only when its address names the data centre or its operator at the site's street (`named`), or it is the whole building at exactly the site's published address (`address`). Rejected: single floors and offices, other occupants (for example a previous tenant's name), neighbouring unit numbers, a different house number, and campuses whose certificates cannot be split between atlas sites (Colt London 4, 5 and 6–8 at Hayes; VIRTUS LONDON3 and LONDON4 at 14 Liverpool Road). The registers cover England and Wales only, so Scottish and Northern Irish sites cannot match.

102 sites matched, with 136 certificates (4 sites have a DEC). That is 102 of the 225 sites with an English or Welsh postcode, 45% (43% of all 239); 14 sites are in Scotland or Northern Ireland. The first review covered the 194 sites visible on the morning of 6 December (89 matched); the 45 sites added later that day added 13 matches. Rejected among those 45: business parks and estates with no unit number (for example Merryhills Enterprise Park, Wulfrun Trading Estate, King Edward Industrial Estate), single units or floors of a larger address (Reading Data Centre at 58 Portman Road, Legend at Sunbridge Road, Hallmark House in Bolton), campuses whose data hall is not named on any certificate (Microsoft Thames Valley Park, Aston Martin F1), and iomart Gosport, where the register places an iomart company (Redstation) at a different unit from the published address. Fields come from `/api/certificate`: `current_energy_efficiency_band`, `asset_rating` (EPC), `this_assessment.energy_rating` (DEC operational rating), `dec_annual_energy_summary.annual_energy_use_electrical` and `annual_energy_use_fuel_thermal` (kWh/m²/year), `or_energy_consumption.electricity.consumption` (kWh), `technical_information.floor_area` (m²), `registration_date`, `valid_until`. The public certificate page is `https://find-energy-certificate.service.gov.uk/energy-certificate/<number>`. Expired certificates are kept and labelled expired.

## Stories: comparison factors, homes and ownership (6 December 2026)

### `comparison-factors.json`

Every conversion factor the three stories use. Each is a published figure, quoted in the file, read from the document itself on 6 December 2026.

- **Typical home, 2,500 kWh a year.** Ofgem, [Review of typical domestic consumption values: decision](https://www.ofgem.gov.uk/sites/default/files/2026-05/Review%20of%20typical%20domestic%20consumption%20values%20decision.pdf), published 27 May 2026, Table 1: electricity, Profile Class 1 (standard single-rate meters), medium, 2026 TDCV 2,500 kWh (was 2,700 kWh in 2023). In use from 1 July 2026. Ofgem's "average gas and electricity use" web page still showed the old figure when checked; the decision letter is the source. Open Government Licence v3.0.
- **UK winter peak demand, 51,500 MW (2025).** DESNZ, [DUKES 2026 Chapter 5: Electricity](https://assets.publishing.service.gov.uk/media/6aba96e8997a4b2950ccf02c/DUKES_2026_Chapter_5.pdf) (from the [DUKES electricity page](https://www.gov.uk/government/statistics/electricity-chapter-5-digest-of-united-kingdom-energy-statistics-dukes), updated 30 July 2026): "Peak demand in winter increased to 51.5 GW". OGL v3.0.
- **Reference power station, Hinkley Point C, 3,200 MW.** GOV.UK, [Hinkley Point C: contractual documents](https://www.gov.uk/government/publications/hinkley-point-c-documents) (last updated 29 November 2022): "It will produce 3.2GW of clean and reliable electricity". A single named station is used instead of a "typical" power station, because no official source defines a typical one. OGL v3.0.
- **Hours in a year, 8,760** (365 × 24).

Not used: a household peak (after diversity maximum demand) figure, because no official current source was found; an MVA-to-MW power factor, because no official figure applies to these sites. MVA figures are instead read as *at most* that many MW (real power cannot exceed apparent power), and every result built on them says "up to".

### Homes (computed at request time, no snapshot)

Per visible site, from its own reviewed facts: the first of a single published IT power figure in MW, a single site power figure in MW, a single grid supply in MVA, or the metered electricity (`or_energy_consumption.electricity.consumption`) on its latest display energy certificate in `epc-dec-certificates.json`. The header's rules decide what is a single figure (ranges, two different numbers, per-rack densities and "across … buildings" are out); an open-ended figure ("148 MW+", "more than 20 MW") is out, because "up to" would contradict it; a fact whose label or value says "campus" is also out, because a campus total can be shared by several atlas sites (for example Digital Realty LGW15 and LGW16). Capacity × 8,760 h ÷ 2,500 kWh = homes, a ceiling that assumes full power all year. Metered kWh ÷ 2,500 is a measurement for that certificate's building and year.

### Atlas pipeline sites (computed at request time)

Planned and under-construction visible sites, and the ones with a single published IT or site power figure (MW only, campus figures out). Most publish a range, a campus total or nothing; the page lists the ones counted.

### `ownership.json`

Regenerate with `node scripts/insights/fetch-ownership.mjs` (needs `data/atlas.sqlite` for the visible site list). Retrieved 6 December 2026.

- **Operating company per site**: the `ch-company` source on each reviewed profile (added in PR #8). `basis` is `name` where PR #8 recorded a register name match (the weaker basis), otherwise `named` (the operator's own legal notice or a government permit).
- **Persons with significant control**: read from the public Companies House pages (`/company/<number>/persons-with-significant-control`), one request a second, because the Companies House API key returned 401 on 6 December. Only active PSCs and active statements are used. A corporate PSC registered in the UK with a usable company number is followed to its own PSC page, and so on up the chain. Individuals are stored as kind and place of residence only; their names are not stored or shown. Companies House data is Crown copyright, Open Government Licence v3.0.
- **GLEIF**: for every company in a chain, the LEI (looked up by company number and GB legal address) and the Level 2 ultimate parent, or the reporting exception (for example `NATURAL_PERSONS`, `NON_CONSOLIDATING`, `NO_KNOWN_PERSON`), from `api.gleif.org`. GLEIF data is CC0. It is used only where a chain stops at a UK company with no controller.
- **Owner country** (in `src/domain/ownership.ts`): the country where the first controller outside the UK is incorporated (from "Incorporated in", else the governing law or place registered, for example "Us Law" → United States, "Bvi Bc Act 2004" → British Virgin Islands); an individual's place of residence; or GLEIF's ultimate parent. When a chain stops at a UK company that names no controller and has no GLEIF parent, the site is put in its own bucket, "UK company, no controller named", not counted as UK-owned or foreign. Several active controllers that lead to different places are "Shared control". Luxembourg, Jersey or Dutch holding companies are counted as those places: the UK register does not show who owns them.

## Not used

No chart counts permitted, under-construction or planned sites from the Environment Agency, SEPA, Natural Resources Wales or planning.data.gov.uk. Those registers publish individual records, not a data-centre pipeline total. The House of Commons Library briefing of 26 August 2025, *Data centres: planning policy, sustainability and resilience*, says there is no formal definition and operators do not have to register, so there is no official census to quote.
