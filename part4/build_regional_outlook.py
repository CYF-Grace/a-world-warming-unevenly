"""Rebuild the Part 4 curves and map shapes. Requires numpy, netCDF4, shapely>=2.1 and pyproj."""
import argparse
import csv
import json
import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

import numpy as np
from netCDF4 import Dataset, num2date
from pyproj import Transformer
from shapely import box, make_valid, orient_polygons, transform, union_all
from shapely.geometry import mapping, shape

ROOT = Path(__file__).resolve().parent
PATHWAYS = ("ssp585", "ssp370", "ssp245", "ssp126")
YEARS = list(range(2015, 2101))
CO2_URL = "https://zenodo.org/records/4589756/files/rcmip-concentrations-annual-means-v5-1-0.csv?download=1"
ESGF = "https://esgf-node.ornl.gov/thredds/fileServer/css03_data/CMIP6/ScenarioMIP/NCAR/CESM2"
ECO = "https://services.arcgis.com/P3ePLMYs2RVChkJx/arcgis/rest/services/Resolve_Ecoregions/FeatureServer/0/query"
SPAN = ("201501-206412", "206501-210012")
ECO_REGIONS = {
    "amazon": ("-76,-23,-43,8", {
        "Juruá-Purus moist forests", "Uatumã-Trombetas moist forests", "Purus várzea",
        "Tapajós-Xingu moist forests", "Solimões-Japurá moist forests", "Gurupa várzea",
        "Tocantins/Pindare moist forests", "Madeira-Tapajós moist forests",
        "Negro-Branco moist forests", "Marajó várzea", "Guianan Highlands moist forests",
        "Monte Alegre várzea", "Rio Negro campinarana", "Iquitos várzea",
        "Southwest Amazon moist forests", "Guianan lowland moist forests", "Purus-Madeira moist forests",
        "Xingu-Tocantins-Araguaia moist forests", "Japurá-Solimões-Negro moist forests",
    }),
    "congo": ("8,-11,33,8", {
        "Western Congolian swamp forests", "Northwest Congolian lowland forests",
        "Eastern Congolian swamp forests", "Northeast Congolian lowland forests",
        "Central Congolian lowland forests",
    }),
    "borneo": ("108,-5,121,8", {
        "Borneo lowland rain forests", "Southwest Borneo freshwater swamp forests",
        "Borneo peat swamp forests", "Borneo montane rain forests",
    }),
}
TO_EQUAL_AREA = Transformer.from_crs("EPSG:4326", "EPSG:6933", always_xy=True).transform


def read(path):
    return json.loads((ROOT / path).read_text(encoding="utf-8"))


def fetch(cache, name, url):
    path = cache / name
    if not path.exists():
        with urlopen(url, timeout=60) as source:
            payload = source.read()
        if name.endswith(".nc") and (len(payload) < 1_000_000 or not payload.startswith(b"\x89HDF")):
            raise ValueError(f"Invalid NetCDF download for {name}")
        part = path.with_suffix(path.suffix + ".part")
        part.write_bytes(payload)
        os.replace(part, path)
    return path


def rainforests(cache, brazil):
    shapes = {}
    for name, (bounds, names) in ECO_REGIONS.items():
        query = urlencode({
            "where": "BIOME_NUM=1", "geometry": bounds, "inSR": 4326, "outSR": 4326,
            "geometryType": "esriGeometryEnvelope", "spatialRel": "esriSpatialRelIntersects",
            "outFields": "ECO_NAME", "returnGeometry": "true",
            "maxAllowableOffset": 0.035, "geometryPrecision": 4, "f": "geojson",
        })
        features = json.loads(fetch(cache, f"{name}-ecoregions.json", f"{ECO}?{query}").read_text())["features"]
        selected = {f["properties"]["ECO_NAME"]: make_valid(shape(f["geometry"]))
                    for f in features if f["properties"]["ECO_NAME"] in names}
        if set(selected) != names:
            raise ValueError(f"Missing {name} ecoregions: {names - set(selected)}")
        outline = union_all(list(selected.values()))
        shapes[name] = outline.intersection(brazil) if name == "amazon" else outline
    return shapes


def edge_points(values):
    mid = (values[:-1] + values[1:]) / 2
    return np.r_[2 * values[0] - mid[0], mid, 2 * values[-1] - mid[-1]]


def area_weights(geometry, lat_edges, lon_edges):
    west, south, east, north = geometry.bounds
    rows = np.flatnonzero((lat_edges[:-1] < north) & (lat_edges[1:] > south))
    cols = np.flatnonzero((lon_edges[:-1] < east) & (lon_edges[1:] > west))
    if not len(rows) or not len(cols):
        raise ValueError("Study area does not intersect the model grid")
    rows = slice(rows[0], rows[-1] + 1)
    cols = slice(cols[0], cols[-1] + 1)
    weights = np.empty((rows.stop - rows.start, cols.stop - cols.start))
    for j, y in enumerate(range(rows.start, rows.stop)):
        for i, x in enumerate(range(cols.start, cols.stop)):
            cell = box(lon_edges[x], lat_edges[y], lon_edges[x + 1], lat_edges[y + 1])
            weights[j, i] = transform(geometry.intersection(cell), TO_EQUAL_AREA, interleaved=False).area
    if not weights.sum() > 0:
        raise ValueError("No positive overlap between study area and model cells")
    return rows, cols, weights


def weighted(values, weights):
    valid = np.isfinite(values)
    areas = (valid * weights).sum(axis=(-2, -1))
    totals = (np.where(valid, values, 0) * weights).sum(axis=(-2, -1))
    return np.divide(totals, areas, out=np.full_like(totals, np.nan), where=areas > 0)


def co2_pathways(cache):
    rows = {}
    with fetch(cache, "co2.csv", CO2_URL).open(encoding="utf-8-sig", newline="") as source:
        for row in csv.DictReader(source):
            scenario = row["Scenario"]
            if (scenario in PATHWAYS and row["Region"] == "World" and row["Activity_Id"] == "input4MIPs"
                    and row["Variable"] == "Atmospheric Concentrations|CO2" and row["Unit"] == "ppm"):
                if scenario in rows:
                    raise ValueError(f"Duplicate concentration series: {scenario}")
                rows[scenario] = [round(float(row[str(year)]), 2) for year in YEARS]
    if set(rows) != set(PATHWAYS):
        raise ValueError("Missing global CO₂ pathways")
    return rows


def net_carbon(cache, forests):
    def load_file(pair):
        scenario, span = pair
        name = f"nbp_Lmon_CESM2_{scenario}_r4i1p1f1_gn_{span}.nc"
        url = f"{ESGF}/{scenario}/r4i1p1f1/Lmon/nbp/gn/v20200528/{name}"
        return pair, fetch(cache, name, url)

    with ThreadPoolExecutor(max_workers=4) as pool:
        files = dict(pool.map(load_file, [(s, span) for s in PATHWAYS for span in SPAN]))
    regional = {name: {} for name in forests}
    masks = None
    for scenario in PATHWAYS:
        timeline = []
        segments = {name: [] for name in forests}
        for span in SPAN:
            with Dataset(files[scenario, span]) as dataset:
                nbp, time = dataset["nbp"], dataset["time"]
                if nbp.dimensions != ("time", "lat", "lon") or nbp.units != "kg m-2 s-1":
                    raise ValueError(f"Unexpected carbon flux metadata: {nbp.dimensions}, {nbp.units}")
                nbp.set_auto_mask(False)
                lat = np.asarray(dataset["lat"][:])
                lon = (np.asarray(dataset["lon"][:]) + 180) % 360 - 180
                order = np.argsort(lon)
                if masks is None:
                    native = (lat, lon)
                    lat_edges, lon_edges = edge_points(lat), edge_points(lon[order])
                    masks = {name: area_weights(geometry, lat_edges, lon_edges) for name, geometry in forests.items()}
                elif not (np.array_equal(native[0], lat) and np.array_equal(native[1], lon)):
                    raise ValueError("The source grid differs between pathways")
                dates = num2date(time[:], time.units, time.calendar)
                timeline.extend((date.year, date.month) for date in dates)
                seconds = np.array([date.daysinmonth for date in dates]) * 86400
                for name, (y, x, weights) in masks.items():
                    values = nbp[:, y, order[x]].astype(np.float64)
                    for attribute in ("_FillValue", "missing_value"):
                        if attribute in nbp.ncattrs():
                            sentinel = np.asarray(nbp.getncattr(attribute), dtype=nbp.dtype)
                            values[values == sentinel] = np.nan
                    segments[name].append(weighted(values, weights) * seconds * 1000)
        if timeline != [(year, month) for year in YEARS for month in range(1, 13)]:
            raise ValueError(f"Unexpected carbon timeline for {scenario}")
        for name, points in segments.items():
            annual = np.concatenate(points).reshape(len(YEARS), 12).sum(axis=1)
            if not np.isfinite(annual).all():
                raise ValueError(f"Missing carbon flux data for {name}/{scenario}")
            regional[name][scenario] = np.round(annual, 2).tolist()
    return regional


def centered_mean(values):
    return [round(float(np.mean(values[max(0, i - 4):i + 6])), 3) for i in range(len(values))]


def build(cache):
    climate = read("climate.json")
    rain = read("wet-months.json")
    manila = read("manila-sea-level.json")
    world = {f["properties"]["name"]: make_valid(shape(f["geometry"])) for f in read("world.geojson")["features"]}
    forests = rainforests(cache, world["Brazil"])
    regions = {
        "california": make_valid(shape(read("../part3/california-data.json")["boundary"])),
        "easternUS": world["USA"].intersection(box(-93, 27, -67, 47)),
        **forests,
        "yangtze": make_valid(shape(read("../part3/china/yangtze-basin.geojson")["geometry"])),
        "korea": world["South Korea"],
        "europe": union_all([g.intersection(box(-15, 35, 40, 72)) for g in world.values()]),
        "australia": world["Australia"],
    }
    grid = climate["grids"]["atmosphere"]
    lat, lon = [np.asarray(grid[axis]) for axis in ("lat", "lon")]
    lat_edges = edge_points(lat).clip(-90, 90)
    lon_edges = edge_points(lon).clip(-180, 180)
    regional_fields = (
        ("californiaHeat", "california", "temperature"),
        ("californiaSoil", "california", "soil"),
        ("yangtzeSoil", "yangtze", "soil"),
        ("koreaHeat", "korea", "temperature"),
        ("australiaHeat", "australia", "temperature"),
        ("europeSoil", "europe", "soil"),
    )
    masks = {name: area_weights(regions[name], lat_edges, lon_edges)
             for name in dict.fromkeys(region for _, region, _ in regional_fields)}
    arctic_weights = np.diff(np.sin(np.deg2rad(lat_edges.clip(66.5, 90))))
    series = {"globalCO2": co2_pathways(cache)}

    for scenario in PATHWAYS:
        run = climate["scenarios"][scenario]
        wet = rain["scenarios"][scenario]["eastern-us"]
        if run["years"] != YEARS or [item["year"] for item in wet] != YEARS:
            raise ValueError(f"Unexpected year coverage for {scenario}")
        frames = run["frames"]
        fields = {
            "temperature": np.asarray([d["temperature"] for d in frames], dtype=float)
                .reshape(-1, len(lat), len(lon)),
            "soil": np.asarray([d["indicators"]["soil"]["value"] for d in frames], dtype=float)
                .reshape(-1, len(lat), len(lon)),
        }
        for metric, region, field in regional_fields:
            y, x, area = masks[region]
            annual = weighted(fields[field][:, y, x], area)
            series.setdefault(metric, {})[scenario] = centered_mean(annual)
        arctic_annual = weighted(fields["temperature"], arctic_weights[:, None])
        series.setdefault("arcticHeat", {})[scenario] = centered_mean(arctic_annual)
        series.setdefault("usWetMonths", {})[scenario] = [d["meanMm"] for d in wet]
        series.setdefault("manilaSea", {})[scenario] = manila["pathways"][scenario]

    for name, runs in net_carbon(cache, forests).items():
        series[f"{name}Carbon"] = runs

    features = [{"type": "Feature", "id": name,
                 "properties": {}, "geometry": mapping(orient_polygons(geometry.simplify(.065), exterior_cw=True))}
                for name, geometry in regions.items()]
    return {
        "years": YEARS, "series": series, "geography": {"type": "FeatureCollection", "features": features},
        "sources": {"climate": climate["source"], "seaUrl": manila["url"]},
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, default=Path.home() / ".cache" / "part4-climate")
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    data = build(args.cache)
    (ROOT / "regional-outlook.json").write_text(
        json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n", encoding="utf-8"
    )
