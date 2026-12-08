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
from shapely import area, box, intersects, intersection, make_valid, orient_polygons, union_all
from shapely.geometry import mapping, shape

from build_regional_outlook import ESGF, PATHWAYS, SPAN, YEARS, fetch, read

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
    "arcticHeat": ("arctic", "coarseTas"),
    "yangtzeSoil": ("yangtze", "mrsos"),
    "europeSoil": ("europe", "mrsos"),
    "usWetMonths": ("easternUS", "pr"),
    "manilaSea": ("manila", "zos"),
    "amazonCarbon": ("amazon", "nbp"),
    "congoCarbon": ("congo", "nbp"),
    "borneoCarbon": ("borneo", "nbp"),
}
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
    if variable in {"pr", "nbp"}:
        monthly = monthly * days[:, None] * 86400 * (1000 if variable == "nbp" else 1)
        monthly = monthly.reshape(len(YEARS), 12, -1)
        return monthly.max(axis=1) if variable == "pr" else monthly.sum(axis=1)
    weights = days.reshape(len(YEARS), 12)
    months = monthly.reshape(len(YEARS), 12, -1)
    result = np.einsum("ymc,ym->yc", months, weights) / weights.sum(axis=1)[:, None]
    return result - 273.15 if variable == "tas" else result * (100 if variable == "zos" else 1)


def coordinates(lat, lon, lat_bounds=None):
    lon = (lon + 180) % 360 - 180
    dy = np.diff(lat).mean() / 2
    dx = np.diff(np.sort(lon)).mean() / 2
    xx, yy = np.meshgrid(lon, lat)
    if lat_bounds is None:
        south, north = yy - dy, yy + dy
    else:
        south = np.broadcast_to(lat_bounds[:, :1], yy.shape)
        north = np.broadcast_to(lat_bounds[:, 1:], yy.shape)
    bounds = np.stack([xx - dx, south, xx + dx, north], axis=-1).reshape(-1, 4)
    return np.c_[xx.ravel(), yy.ravel()], bounds.clip([-180, -90, -180, -90], [180, 90, 180, 90])


def model_selection(variable, centers, bounds, regions, cities, land):
    geometries = box(*bounds.T)
    selections = {}
    for key, (place, field) in REGIONS.items():
        if field != variable:
            continue
        region = regions[place]
        candidates = np.flatnonzero(intersects(region, geometries))
        overlaps = intersection(region, geometries[candidates])
        selections[key] = candidates[area(overlaps) > 1e-8]
    if variable == "pr":
        selections = {key: indices[land[indices] >= 50] for key, indices in selections.items()}
    if variable == "tas":
        selections["cities"] = np.array([
            np.argmin(((centers[:, 0] - city["lon"] + 180) % 360 - 180) ** 2 +
                      (centers[:, 1] - city["lat"]) ** 2)
            for city in cities
        ])
    return selections


def load_zarr(scenario, variable, cache, regions, cities, land):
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
    centers, bounds = coordinates(lat, lon, lat_bounds)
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
    values = annual_values(monthly, days, variable)
    slices = np.split(positions, np.cumsum([len(selections[key]) for key in keys])[:-1])
    return {key: (centers[selections[key]], bounds[selections[key]], values[:, pos])
            for key, pos in zip(keys, slices)}


def load_carbon(scenario, cache, regions):
    timeline = []
    months = []
    for span in SPAN:
        name = f"nbp_Lmon_CESM2_{scenario}_r4i1p1f1_gn_{span}.nc"
        url = f"{ESGF}/{scenario}/r4i1p1f1/Lmon/nbp/gn/v20200528/{name}"
        with Dataset(fetch(cache, name, url)) as dataset:
            nbp, time = dataset["nbp"], dataset["time"]
            assert nbp.dimensions == ("time", "lat", "lon") and nbp.units == "kg m-2 s-1"
            dates = cftime.num2date(time[:], time.units, time.calendar)
            timeline.extend(dates)
            centers, bounds = coordinates(np.asarray(dataset["lat"][:]), np.asarray(dataset["lon"][:]),
                                          np.asarray(dataset["lat_bnds"][:]))
            selections = model_selection("nbp", centers, bounds, regions, [], None)
            indices, positions = np.unique(np.concatenate(list(selections.values())), return_inverse=True)
            nbp.set_auto_mask(False)
            selected = nbp[:].reshape(len(dates), -1)[:, indices].copy()
            for attribute in ("_FillValue", "missing_value"):
                if attribute in nbp.ncattrs():
                    selected[selected == np.asarray(nbp.getncattr(attribute), dtype=nbp.dtype)] = np.nan
            months.append(selected)
    if [(date.year, date.month) for date in timeline] != EXPECTED_DATES:
        raise ValueError(f"Unexpected carbon timeline: {scenario}")
    values = annual_values(np.concatenate(months), np.array([date.daysinmonth for date in timeline]), "nbp")
    slices = np.split(positions, np.cumsum([len(ids) for ids in selections.values()])[:-1])
    return {key: (centers[ids], bounds[ids], values[:, pos])
            for (key, ids), pos in zip(selections.items(), slices)}


def centered(values):
    return np.stack([values[max(0, i - 4):i + 6].mean(axis=0) for i in range(len(values))])


def to_json(values, digits):
    return np.where(np.isfinite(values), np.round(values, digits), None).tolist()


def save(path, value):
    temporary = path.with_suffix(".part")
    temporary.write_text(json.dumps(value, separators=(",", ":"), allow_nan=False) + "\n", encoding="utf-8")
    temporary.replace(path)


def main(cache):
    outlook = read("regional-outlook.json")
    cities = read("cities.json")["cities"]
    regions = {f["id"]: make_valid(shape(f["geometry"])) for f in outlook["geography"]["features"]}
    land_polygon = union_all([make_valid(shape(f["geometry"])) for f in read("world.geojson")["features"]])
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

    climate = read("climate.json")
    grid = climate["grids"]["atmosphere"]
    centers, bounds = coordinates(np.array(grid["lat"]), np.array(grid["lon"]))
    polar = model_selection("coarseTas", centers, bounds, regions, cities, land)["arcticHeat"]
    for scenario in PATHWAYS:
        results[scenario].update(load_carbon(scenario, cache, regions))
        run = climate["scenarios"][scenario]
        assert run["years"] == YEARS
        coarse = np.array([frame["temperature"] for frame in run["frames"]], dtype=float)[:, polar]
        results[scenario]["arcticHeat"] = (centers[polar], bounds[polar], coarse)
        print(scenario, "nbp and Arctic temperature", flush=True)

    target = ROOT / "outlook-cells"
    target.mkdir(exist_ok=True)
    years = YEARS[START:]
    baseline = results["ssp585"]["cities"][2][:20].mean(axis=0)
    city_runs = {scenario: to_json(centered(results[scenario]["cities"][2] - baseline)[START:].T, 2)
                 for scenario in PATHWAYS}
    save(target / "cities.json", {"years": years, "runs": city_runs})

    displayed = {}
    for key, (place, variable) in REGIONS.items():
        centers, bounds, base = results["ssp585"][key]
        runs = {}
        for scenario in PATHWAYS:
            points, edges, values = results[scenario][key]
            np.testing.assert_array_equal(points, centers)
            np.testing.assert_array_equal(edges, bounds)
            if variable == "zos":
                values = values - base[:20].mean(axis=0)
            if variable != "nbp":
                values = centered(values)
            runs[scenario] = values[START:].T
        available = np.stack([np.isfinite(run).any(axis=1) for run in runs.values()]).all(axis=0)
        if not available.any():
            raise ValueError(f"No usable cells for {key}")
        digits = 0 if variable == "nbp" else 1 if variable in {"pr", "zos"} else 2
        save(target / f"{key}.json", {
            "centers": centers[available].round(5).tolist(),
            "bounds": bounds[available].round(5).tolist(),
            "runs": {scenario: to_json(run[available], digits) for scenario, run in runs.items()},
        })
        group = key if variable == "coarseTas" else variable
        displayed.setdefault(group, []).extend([run[available].ravel() for run in runs.values()])
        print(key, int(available.sum()), "grid cells", flush=True)

    ranges = {key: np.nanpercentile(np.concatenate(values), [1, 99]).round(1).tolist()
              for key, values in displayed.items()}
    save(target / "index.json", {"years": years, "ranges": ranges,
         "manila": mapping(orient_polygons(regions["manila"].simplify(.035), exterior_cw=True))})


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, default=Path.home() / ".cache" / "part4-climate")
    options = parser.parse_args()
    options.cache.mkdir(parents=True, exist_ok=True)
    main(options.cache)
