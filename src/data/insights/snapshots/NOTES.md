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

## Not used

UK Power Networks publishes anonymised half-hourly data-centre utilisation (`ukpn-data-centre-demand-profiles`, also listed on data.gov.uk as Data Centre Profiles). On 5 December 2026 the catalogue metadata was readable, the records API returned `ForbiddenAccess`, and the CSV and JSON exports came back with a header and no rows. No load shape was calculated.

No chart counts permitted, under-construction or planned sites from the Environment Agency, SEPA, Natural Resources Wales or planning.data.gov.uk. Those registers publish individual records, not a data-centre pipeline total. The House of Commons Library briefing of 26 August 2025, *Data centres: planning policy, sustainability and resilience*, says there is no formal definition and operators do not have to register, so there is no official census to quote.
