"""Derive the government snapshots under src/data/insights/snapshots/.

Reads the workbooks already downloaded for a review. It does not fetch them.
Re-download first, then point the three paths below at the new files.
Nothing is estimated: each number is a cell, a count of rows, or a unit
conversion (GWh divided by 1,000). Operator names are trimmed and compared
case-insensitively; different legal names are not merged.
"""

from __future__ import annotations

import json
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "src" / "data" / "insights" / "snapshots"
RETRIEVED = "2026-12-05"

CCA = Path("/tmp/atlas-src/cca.xlsx")
DESNZ = Path("/tmp/atlas-src/desnz.xlsx")
NESO = Path("/tmp/atlas-src/neso.xlsx")

# These area rows partition Great Britain in the DESNZ tables. Nested rows
# (Slough, Tower Hamlets, and the rest) sit inside them and are not repeated.
PARTITION = [
    "The North",
    "The Midlands",
    "East",
    "Outer London",
    "Inner London",
    "South East",
    "South West and Wales",
    "Scotland",
]


def sheet_rows(path: Path, name: str) -> list[tuple]:
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    try:
        return [tuple(row) for row in wb[name].iter_rows(values_only=True)]
    finally:
        wb.close()


def desnz() -> dict:
    tables = {}
    for name in ("Table_1", "Table_2", "Table_3"):
        rows = sheet_rows(DESNZ, name)
        header = next(row for row in rows if row and row[0] == "Area")
        years = [int(cell) for cell in header[2:] if isinstance(cell, str) and cell.isdigit()]
        parsed = []
        for row in rows:
            if not row or not isinstance(row[0], str) or row[0] == "Area":
                continue
            values = []
            for cell in row[2:2 + len(years)]:
                values.append(cell if isinstance(cell, (int, float)) else None)
            parsed.append({"area": row[0], "note": row[1] if isinstance(row[1], str) else None, "values": values})
        tables[name] = {"years": years, "rows": parsed}

    def series(table: str, area: str) -> list[float]:
        row = next(item for item in tables[table]["rows"] if item["area"] == area)
        if any(value is None for value in row["values"]):
            raise SystemExit(f"missing {table} {area}")
        return [float(value) for value in row["values"]]

    years = tables["Table_1"]["years"]
    counts = series("Table_1", "Great Britain")
    twh = series("Table_2", "Great Britain")
    share = series("Table_3", "Great Britain")
    areas = []
    for area in PARTITION:
        areas.append({
            "area": area,
            "sites2024": int(series("Table_1", area)[-1]),
            "twh2024": series("Table_2", area)[-1],
            "gridShare2024": series("Table_3", area)[-1],
        })
    if sum(item["sites2024"] for item in areas) != int(counts[-1]):
        raise SystemExit("partition site counts do not add up to Great Britain")
    if abs(sum(item["twh2024"] for item in areas) - twh[-1]) > 1e-6:
        raise SystemExit("partition electricity does not add up to Great Britain")
    slough_twh = series("Table_2", "Slough")[-1]
    slough_share = series("Table_3", "Slough")[-1]
    return {
        "source": {
            "publisher": "Department for Energy Security and Net Zero",
            "title": "Data centre electricity consumption in Great Britain, 2020 to 2024",
            "publicationUrl": "https://www.gov.uk/government/publications/energy-trends-june-2026-special-feature-article-data-centre-electricity-consumption-in-great-britain-2020-to-2024",
            "workbookUrl": "https://assets.publishing.service.gov.uk/media/6a3e9f32eaee00074150f678/Data_centre_electricity_consumption_in_Great_Britain__2020_to_2024.xlsx",
            "published": "2026-06-30",
            "retrieved": RETRIEVED,
        },
        "scope": "Colocation, managed hosting and hyperscale data centres matched to electricity meters in Great Britain. Enterprise data centres are excluded. Northern Ireland is not covered. Some regions are combined so that a site cannot be identified.",
        "articleHeadline": {
            "twh": 4.5,
            "gridPercent": 2,
            "text": "The article states that in 2024 data centres used an estimated 4.5 TWh, 2% of the 249.2 TWh of electricity consumed from the grid in Great Britain.",
        },
        "years": years,
        "greatBritain": [
            {
                "year": year,
                "sites": int(counts[index]),
                "twh": twh[index],
                "gridShare": share[index],
            }
            for index, year in enumerate(years)
        ],
        "areas2024": areas,
        "slough2024": {"twh": slough_twh, "gridShare": slough_share},
    }


def neso() -> dict:
    rows = sheet_rows(NESO, "ED1")
    header = next(row for row in rows if row and "Data item" in row)
    year_at = {index: int(cell) for index, cell in enumerate(header) if isinstance(cell, int)}
    demand = next(
        row for row in rows
        if row and "Data Centres" in row and "GWh" in row and "Annual Demand" in row and "Ten Year Outlook" in row
    )
    points = []
    for index, year in year_at.items():
        cell = demand[index] if index < len(demand) else None
        if isinstance(cell, (int, float)):
            points.append({"financialYear": year, "gwh": int(cell) if float(cell).is_integer() else cell, "twh": float(cell) / 1000})
    if not points:
        raise SystemExit("no NESO data-centre demand")
    version = sheet_rows(NESO, "Versions")
    uploaded = next(row[1] for row in version if row and row[0] == 1)
    return {
        "source": {
            "publisher": "National Energy System Operator",
            "title": "10 Year Outlook 2026 data workbook",
            "workbookUrl": "https://www.neso.energy/document/386516/download",
            "fesUrl": "https://www.neso.energy/publications/future-energy-scenarios-fes",
            "version": 1,
            "uploaded": uploaded.date().isoformat(),
            "retrieved": RETRIEVED,
            "sheet": "ED1",
            "row": "Data Centres",
        },
        "scope": "Modelled annual electricity demand for the Ten Year Outlook scenario, in financial years, as labelled on sheet ED1. Blank years in that row are omitted. Terawatt-hours are the published gigawatt-hours divided by 1,000. This is not measured consumption and is not on the same year basis as the DESNZ series.",
        "demand": points,
    }


def cca() -> dict:
    facility = sheet_rows(CCA, "Facility")
    header = list(facility[0])
    sector = header.index("Sector ID")
    name = header.index("Site Name")
    current = header.index("Currently in CCA scheme")
    names: list[str] = []
    records = in_scheme = 0
    for row in facility[1:]:
        if not row or row[sector] != "DATC":
            continue
        records += 1
        if row[current] == "Yes":
            in_scheme += 1
            names.append(str(row[name]).strip().casefold())
    details = sheet_rows(CCA, "Sector details")
    detail_header = list(details[0])
    datc = next(row for row in details if row and row[0] == "DATC")
    periods = []
    for column, label in enumerate(detail_header):
        if isinstance(label, str) and label.endswith(" percentage improvement"):
            periods.append({"period": label.split()[0], "proportion": float(datc[column])})
    if len(periods) != 6:
        raise SystemExit("expected six CCA target periods")
    return {
        "source": {
            "publisher": "Environment Agency",
            "title": "Climate Change Agreements",
            "datasetUrl": "https://www.data.gov.uk/dataset/cd0b93c4-f785-482e-85a1-6a652f4b1864/climate-change-agreements",
            "workbookUrl": "https://environment.data.gov.uk/api/file/download?fileDataSetId=e3525ee0-4725-4626-a21e-1687872602fc&fileName=Climate_Change_Agreements.xlsx",
            "retrieved": RETRIEVED,
            "sectorId": "DATC",
            "sectorName": "Data Centres",
        },
        "scope": "Facility rows whose sector ID is DATC. Addresses are withheld for this sector. A facility counts as current when Currently in CCA scheme is Yes. Operator names are the site-name field, which the workbook says is the operator name for data centres. The count trims spaces and ignores capitalisation. It does not merge different legal names.",
        "facilities": {"records": records, "currentlyInScheme": in_scheme},
        "operatorsCurrentlyInScheme": len(set(names)),
        "target": {
            "basis": "Energy",
            "type": "Relative",
            "unit": "MWh/IT energy (MWh)",
            "improvement": periods,
        },
    }


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    payloads = {
        "desnz-gb-electricity.json": desnz(),
        "neso-data-centre-demand.json": neso(),
        "cca-data-centres.json": cca(),
    }
    for name, payload in payloads.items():
        (OUT / name).write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
        print(name, "bytes", (OUT / name).stat().st_size)
    cca_payload = payloads["cca-data-centres.json"]
    print("cca", cca_payload["facilities"], "operators", cca_payload["operatorsCurrentlyInScheme"])
    print("neso years", [(p["financialYear"], p["gwh"]) for p in payloads["neso-data-centre-demand.json"]["demand"]])
    gb = payloads["desnz-gb-electricity.json"]["greatBritain"]
    print("desnz", [(row["year"], row["sites"], row["twh"], row["gridShare"]) for row in gb])


if __name__ == "__main__":
    main()
