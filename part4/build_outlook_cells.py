"""Export Part 4 grid-cell timelines from CESM2. Install numpy, numcodecs, cftime,
netCDF4, shapely>=2.1 and pyproj. Reuses the regional outlook boundaries and source cache.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
from urllib.request import urlopen

import cftime
from netCDF4 import Dataset
from numcodecs import get_codec
import numpy as np
from shapely import area, box, intersects, intersection, make_valid, orient_polygons, transform, union_all
from shapely.geometry import mapping, shape

from build_regional_outlook import ESGF, PATHWAYS, SPAN, TO_EQUAL_AREA, YEARS, fetch, read

ROOT = Path(__file__).resolve().parent
START = 2026 - YEARS[0]
GCS = "https://storage.googleapis.com/cmip6/CMIP6"
VARIABLES = {
    "tas": ("Amon", "gn", "K"),
    "mrsos": ("Lmon", "gn", "kg m-2"),
    "pr": ("Amon", "gn", "kg m-2 s-1"),
    "zos": ("Omon", "gr", "m"),
}
REGIONS = {
    "californiaHeat": ("california", "tas"),
    "californiaSoil": ("california", "mrsos"),
    "koreaHeat": ("korea", "tas"),
    "australiaHeat": ("australia", "tas"),
    "arcticHeat": ("arctic", "tas"),
    "southernAfricaHeat": ("southernAfrica", "tas"),
    "yangtzeSoil": ("yangtze", "mrsos"),
    "europeSoil": ("europe", "mrsos"),
    "usWetMonths": ("easternUS", "pr"),
    "manilaSea": ("manila", "zos"),
}
FOREST_METRICS = {
    "amazonWetlands": ("amazon", "Emon", "wetlandFrac", SPAN),
    "congoTreeCover": ("congo", "Lmon", "treeFrac", ("201501-206312", "206401-210012")),
    "borneoBurnedArea": ("borneo", "Lmon", "burntFractionAll", SPAN),
}
BLOCK_SIZE = 3
ARCTIC_BLOCK_SIZE = 12
SOUTHERN_AFRICA = {"Namibia", "Botswana", "Zimbabwe", "Mozambique", "South Africa", "Lesotho", "Swaziland"}
EXPECTED_DATES = [(year, month) for year in YEARS for month in range(1, 13)]


def request(url):
    for attempt in range(3):
        try:
            with urlopen(url, timeout=90) as response:
                return response.read()
        except OSError:
            if attempt == 2:
                raise


def chunk(store, key, number, metadata, cache=None):
    url = f"{store}/{key}/{number}"
    if cache is None:
        payload = request(url)
    else:
        path = cache / f"{number}.bin"
        if not path.exists():
            cache.mkdir(parents=True, exist_ok=True)
            temporary = path.with_suffix(".part")
            temporary.write_bytes(request(url))
            temporary.replace(path)
        payload = path.read_bytes()
    config = metadata[f"{key}/.zarray"]
    codec = config["compressor"]
    decoded = get_codec(codec).decode(payload) if codec else payload
    return np.frombuffer(decoded, dtype=config["dtype"])


def annual_values(monthly, days, variable):
    if variable == "pr":
        totals = monthly * days[:, None] * 86400
        return totals.reshape(len(YEARS), 12, -1).max(axis=1)
    weights = days.reshape(len(YEARS), 12)
    months = monthly.reshape(len(YEARS), 12, -1)
    result = np.einsum("ymc,ym->yc", months, weights) / weights.sum(axis=1)[:, None]
    return result - 273.15 if variable == "tas" else result * (100 if variable == "zos" else 1)


def coordinates(lat, lon, lat_bounds):
    lon = (lon + 180) % 360 - 180
    dx = np.diff(np.sort(lon)).mean() / 2
    xx, yy = np.meshgrid(lon, lat)
    south = np.broadcast_to(lat_bounds[:, :1], yy.shape).clip(-90, 90)
    north = np.broadcast_to(lat_bounds[:, 1:], yy.shape).clip(-90, 90)
    bounds = np.stack([xx - dx, south, xx + dx, north], axis=-1).reshape(-1, 4)
    rs, cs = np.meshgrid(np.arange(len(lat)), np.argsort(np.argsort(lon)), indexing="ij")
    groups = np.c_[rs.ravel(), cs.ravel()] // BLOCK_SIZE
    return np.c_[xx.ravel(), yy.ravel()], bounds, groups


def grid_boxes(bounds):
    geometries = box(*bounds.clip([-180, -90, -180, -90], [180, 90, 180, 90]).T)
    for index in np.flatnonzero((bounds[:, 0] < -180 - 1e-8) | (bounds[:, 2] > 180 + 1e-8)):
        west, south, east, north = bounds[index]
        wrapped = box(west + 360, south, 180, north) if west < -180 else box(-180, south, east - 360, north)
        geometries[index] = geometries[index].union(wrapped)
    return geometries


def region_indices(region, geometries):
    candidates = np.flatnonzero(intersects(region, geometries))
    return candidates[area(intersection(region, geometries[candidates])) > 1e-8]


def nearest_city_cells(centers, cities):
    return np.array([
        np.argmin(((centers[:, 0] - city["lon"] + 180) % 360 - 180) ** 2 +
                  (centers[:, 1] - city["lat"]) ** 2)
        for city in cities
    ])


def model_selection(variable, centers, bounds, regions, cities, land):
    geometries = grid_boxes(bounds)
    selections = {}
    for key, (place, field) in REGIONS.items():
        if field != variable:
            continue
        selections[key] = region_indices(regions[place], geometries)
    if variable == "pr":
        selections = {key: indices[land[indices] >= 50] for key, indices in selections.items()}
    if variable == "tas":
        selections["cities"] = nearest_city_cells(centers, cities)
    return selections


def load_zarr(scenario, variable, cache, regions, cities, land, *, city_monthly=False):
    table, grid, units = VARIABLES[variable]
    store = f"{GCS}/ScenarioMIP/NCAR/CESM2/{scenario}/r1i1p1f1/{table}/{variable}/{grid}/v20190730"
    meta = json.loads(request(f"{store}/.zmetadata"))["metadata"]
    info = meta[f"{variable}/.zarray"]
    assert meta[f"{variable}/.zattrs"]["_ARRAY_DIMENSIONS"] == ["time", "lat", "lon"]
    assert meta[f"{variable}/.zattrs"]["units"] == units
    assert info["chunks"][1:] == info["shape"][1:]
    lat, lon, time = [chunk(store, key, "0", meta) for key in ("lat", "lon", "time")]
    lat_bounds = chunk(store, "lat_bnds", "0.0", meta).reshape(-1, 2)
    dates = cftime.num2date(time, meta["time/.zattrs"]["units"], meta["time/.zattrs"]["calendar"])
    if [(date.year, date.month) for date in dates] != EXPECTED_DATES:
        raise ValueError(f"Unexpected timeline: {scenario} {variable}")
    days = np.array([date.daysinmonth for date in dates])
    centers, bounds, groups = coordinates(lat, lon, lat_bounds)
    if city_monthly:
        indices = nearest_city_cells(centers, cities)
        selections = {"cities": indices}
    else:
        selections = model_selection(variable, centers, bounds, regions, cities, land)
    keys = list(selections)
    indices, positions = np.unique(np.concatenate(list(selections.values())), return_inverse=True)
    block_size = info["chunks"][0]
    monthly = np.empty((len(dates), len(indices)), dtype=np.float32)
    for index, start in enumerate(range(0, len(dates), block_size)):
        stop = min(start + block_size, len(dates))
        block = chunk(store, variable, f"{index}.0.0", meta, cache / f"{scenario}-{variable}")
        monthly[start:stop] = block.reshape(block_size, -1)[:stop-start, indices]
    monthly[abs(monthly) > 1e10] = np.nan
    if city_monthly:
        return monthly[:, positions], days, centers[selections["cities"]]
    values = annual_values(monthly, days, variable)
    slices = np.split(positions, np.cumsum([len(selections[key]) for key in keys])[:-1])
    return {key: (bounds[ids], groups[ids], values[:, pos])
            for (key, ids), pos in zip(selections.items(), slices)}


def fetch_land_segment(cache, scenario, table, variable, span):
    member = "r4i1p1f1"
    name = f"{variable}_{table}_CESM2_{scenario}_{member}_gn_{span}.nc"
    url = f"{ESGF}/{scenario}/{member}/{table}/{variable}/gn/v20200528/{name}"
    return fetch(cache, name, url)


def land_monthly(files, variable, region):
    timeline, chunks = [], []
    for path in files:
        with Dataset(path) as dataset:
            field, time = dataset[variable], dataset["time"]
            if field.dimensions != ("time", "lat", "lon") or field.units != "%":
                raise ValueError(f"Unexpected grid or units in {path}")
            dates = cftime.num2date(time[:], time.units, time.calendar)
            timeline.extend(dates)
            _, bounds, groups = coordinates(np.asarray(dataset["lat"][:]), np.asarray(dataset["lon"][:]),
                                            np.asarray(dataset["lat_bnds"][:]))
            if not chunks:
                indices = region_indices(region, grid_boxes(bounds))
                grid = (bounds, groups)
            else:
                np.testing.assert_array_equal(grid[0], bounds)
                np.testing.assert_array_equal(grid[1], groups)

            rows, columns = np.divmod(indices, len(dataset["lon"]))
            unique_rows, row_index = np.unique(rows, return_inverse=True)
            unique_columns, column_index = np.unique(columns, return_inverse=True)
            field.set_auto_mask(False)
            selected = field[:, unique_rows, unique_columns][:, row_index, column_index]
            for attribute in ("_FillValue", "missing_value"):
                if attribute in field.ncattrs():
                    sentinel = np.asarray(field.getncattr(attribute), dtype=field.dtype)
                    selected[selected == sentinel] = np.nan
            chunks.append(selected)
    if [(date.year, date.month) for date in timeline] != EXPECTED_DATES:
        raise ValueError(f"Unexpected timeline in {files[0]}")
    return bounds[indices], groups[indices], np.concatenate(chunks).T, np.array([d.daysinmonth for d in timeline])


def land_annual(block_monthly, days, variable):
    values = block_monthly.reshape(-1, len(YEARS), 12)
    if variable == "burntFractionAll":
        # Find the peak month for the whole displayed block.
        return values.max(axis=2)
    weights = days.reshape(len(YEARS), 12)
    return np.einsum("bym,ym->by", values, weights) / weights.sum(axis=1)


def write_land_metrics(cache, regions, target, metrics):
    jobs = {}
    with ThreadPoolExecutor(max_workers=8) as pool:
        for key, (_, table, variable, spans) in metrics.items():
            jobs[key] = {scenario: [pool.submit(fetch_land_segment, cache, scenario, table, variable, span)
                                    for span in spans] for scenario in PATHWAYS}

    ranges = {}
    for key, (place, _, variable, _) in metrics.items():
        region = regions[place]
        runs = {}
        expected_grid = None
        for scenario, segments in jobs[key].items():
            bounds, groups, monthly, days = land_monthly([segment.result() for segment in segments], variable, region)
            if expected_grid is None:
                expected_grid = (bounds, groups, days)
            else:
                for expected, actual in zip(expected_grid, (bounds, groups, days)):
                    np.testing.assert_array_equal(expected, actual)
            runs[scenario] = monthly

        blocks, monthly_by_block = aggregate_blocks(bounds, groups, runs, region)
        if not blocks:
            raise ValueError(f"No valid model blocks for {key}")
        annual = {scenario: centered(land_annual(monthly, days, variable).T)[START:].T
                  for scenario, monthly in monthly_by_block.items()}
        save(target / f"{key}.json", {
            "blocks": blocks,
            "runs": {scenario: to_json(values, 3) for scenario, values in annual.items()},
        })
        ranges[key] = np.nanpercentile(np.concatenate([values.ravel() for values in annual.values()]),
                                       [1, 99]).round(2).tolist()
        print(key, len(blocks), "grid blocks", flush=True)

    return ranges


def centered(values):
    return np.stack([values[max(0, i - 4):i + 6].mean(axis=0) for i in range(len(values))])


def to_json(values, digits):
    return np.where(np.isfinite(values), np.round(values, digits), None).tolist()


def save(path, value):
    temporary = path.with_suffix(".part")
    temporary.write_text(json.dumps(value, separators=(",", ":"), allow_nan=False) + "\n", encoding="utf-8")
    temporary.replace(path)


def aggregate_blocks(bounds, groups, runs, region):
    valid = np.stack([np.isfinite(values).any(axis=1) for values in runs.values()]).all(axis=0)
    pieces = intersection(region, grid_boxes(bounds[valid]))
    weights = area(transform(pieces, TO_EQUAL_AREA, interleaved=False))
    _, membership = np.unique(groups[valid], axis=0, return_inverse=True)

    blocks = []
    valid_runs = {scenario: values[valid] for scenario, values in runs.items()}
    combined = {scenario: [] for scenario in runs}
    for group in np.unique(membership):
        selected = (membership == group) & (weights > 0)
        footprint = union_all(list(pieces[selected]), grid_size=1e-5)
        if footprint.is_empty or footprint.area <= 0:
            continue
        if footprint.geom_type == "GeometryCollection":
            footprint = union_all([p for p in footprint.geoms if p.area > 0])
        point = footprint.representative_point()
        blocks.append({
            "center": [round(point.x, 3), round(point.y, 3)],
            "members": int(selected.sum()),
            "geometry": mapping(orient_polygons(footprint, exterior_cw=True)),
        })
        for scenario, run in valid_runs.items():
            values = run[selected]
            observed = np.isfinite(values)
            sizes = weights[selected, None]
            denominator = np.sum(np.where(observed, sizes, 0), axis=0)
            total = np.sum(np.where(observed, values, 0) * sizes, axis=0)
            combined[scenario].append(np.divide(total, denominator, out=np.full(total.shape, np.nan),
                                                 where=denominator > 0))
    return blocks, {scenario: np.stack(values) for scenario, values in combined.items()}


def main(cache, forest_only=False):
    outlook = read("regional-outlook.json")
    regions = {f["id"]: make_valid(shape(f["geometry"])) for f in outlook["geography"]["features"]}
    target = ROOT / "outlook-cells"
    target.mkdir(exist_ok=True)
    forest_ranges = write_land_metrics(cache, regions, target, FOREST_METRICS)
    if forest_only:
        index = read("outlook-cells/index.json")
        index["ranges"].update(forest_ranges)
        index["ranges"].pop("nbp", None)
        save(target / "index.json", index)
        return

    cities = read("cities.json")["cities"]
    countries = {f["properties"]["name"]: make_valid(shape(f["geometry"]))
                 for f in read("world.geojson")["features"]}
    land_polygon = union_all(list(countries.values()))
    regions["southernAfrica"] = union_all([countries[name] for name in sorted(SOUTHERN_AFRICA)])
    regions["manila"] = box(116.8, 11.5, 123.0, 17.5).difference(land_polygon)
    regions["arctic"] = box(-180, 66.5, 180, 90)
    land_store = f"{GCS}/CMIP/NCAR/CESM2/historical/r1i1p1f1/fx/sftlf/gn/v20190308"
    land_meta = json.loads(request(f"{land_store}/.zmetadata"))["metadata"]
    land = chunk(land_store, "sftlf", "0.0", land_meta)
    tasks = [(scenario, variable) for scenario in PATHWAYS for variable in VARIABLES]
    results = {scenario: {} for scenario in PATHWAYS}

    def zarr_task(task):
        scenario, variable = task
        values = load_zarr(scenario, variable, cache, regions, cities, land)
        print(scenario, variable, flush=True)
        return scenario, values

    with ThreadPoolExecutor(max_workers=5) as pool:
        for scenario, values in pool.map(zarr_task, tasks):
            results[scenario].update(values)

    years = YEARS[START:]
    baseline = results["ssp585"]["cities"][2][:20].mean(axis=0)
    city_runs = {scenario: to_json(centered(results[scenario]["cities"][2] - baseline)[START:].T, 2)
                 for scenario in PATHWAYS}
    save(target / "cities.json", {"years": years, "runs": city_runs})

    displayed = {}
    for key, (place, variable) in REGIONS.items():
        bounds, groups, base = results["ssp585"][key]
        runs = {}
        for scenario in PATHWAYS:
            edges, memberships, values = results[scenario][key]
            np.testing.assert_array_equal(edges, bounds)
            np.testing.assert_array_equal(memberships, groups)
            if variable == "zos":
                values = values - base[:20].mean(axis=0)
            runs[scenario] = centered(values)[START:].T

        if place == "arctic":
            groups = groups // (ARCTIC_BLOCK_SIZE // BLOCK_SIZE)
        blocks, runs = aggregate_blocks(bounds, groups, runs, regions[place])
        if not blocks:
            raise ValueError(f"No usable blocks for {key}")
        digits = 1 if variable in {"pr", "zos"} else 2
        save(target / f"{key}.json", {
            "blocks": blocks,
            "runs": {scenario: to_json(values, digits) for scenario, values in runs.items()},
        })
        group = key if key == "arcticHeat" else variable
        displayed.setdefault(group, []).extend([values.ravel() for values in runs.values()])
        print(key, len(blocks), "grid blocks", flush=True)

    ranges = {key: np.nanpercentile(np.concatenate(values), [1, 99]).round(1).tolist()
              for key, values in displayed.items()}
    ranges.update(forest_ranges)
    catalog = {"years": years, "ranges": ranges,
         "smallRegions": {place: mapping(orient_polygons(regions[place].simplify(.035), exterior_cw=True))
                          for place in ("manila", "southernAfrica")}}
    # Publish only after India's extensive burned-area blocks validate.
    from build_india_fire import build as build_india_fire
    build_india_fire(cache, catalog=catalog)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, default=Path.home() / ".cache" / "part4-climate")
    parser.add_argument("--forest-only", action="store_true", help="Update only forest projections in an existing export.")
    options = parser.parse_args()
    options.cache.mkdir(parents=True, exist_ok=True)
    main(options.cache, options.forest_only)
