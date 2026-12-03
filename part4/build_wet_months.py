"""Export four CESM2 wettest-month pathways and data-driven map footprints.

Use Python with numpy, cftime and numcodecs. The page loads the generated
wet-months.json directly; it does not open these CMIP6 stores at runtime.
"""
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import time
from urllib.request import urlopen

import cftime
import numpy as np
from numcodecs import get_codec

GCS = "https://storage.googleapis.com/cmip6/CMIP6"
CAM = f"{GCS}/ScenarioMIP/NCAR/CESM2"
LAND = f"{GCS}/CMIP/NCAR/CESM2/historical/r1i1p1f1/fx/sftlf/gn/v20190308"
VERSION = "v20190730"
PATHWAYS = ("ssp585", "ssp370", "ssp245", "ssp126")
FIRST_YEAR = 2015
LAST_YEAR = 2100
BASELINE = (2015, 2034)
THRESHOLD = 15
MIN_BASELINE_MM = 60
BLOCK = 2
REGIONS = (
    ("south-asia", "South Asia", (65, 90, 7, 34), (77, 24)),
    ("east-asia", "East Asia", (100, 137, 24, 45), (113, 36)),
    ("southeast-asia", "Southeast Asia", (94, 129, -10, 22), (103, 8)),
    ("eastern-us", "Eastern U.S.", (-93, -67, 27, 47), (-80, 36)),
)


def fetch(url):
    for attempt in range(3):
        try:
            with urlopen(url, timeout=45) as response:
                return response.read()
        except OSError:
            if attempt == 2:
                raise
            time.sleep(attempt + 1)


def metadata(store):
    return json.loads(fetch(f"{store}/.zmetadata"))["metadata"]


def read_chunk(store, key, indices, meta):
    config = meta[f"{key}/.zarray"]
    content = fetch(f"{store}/{key}/{indices}")
    codec = config["compressor"]
    if codec:
        content = get_codec(codec).decode(content)
    return np.frombuffer(content, dtype=config["dtype"])


def coords(store, meta, key):
    config = meta[f"{key}/.zarray"]
    assert config["shape"] == config["chunks"]
    return read_chunk(store, key, "0", meta)


def reduce_area(array):
    rows, columns = array.shape
    return array.reshape(rows // BLOCK, BLOCK, columns // BLOCK, BLOCK).sum(axis=(1, 3))


def annual_maximum(scenario, lat, lon, weights, area):
    store = f"{CAM}/{scenario}/r1i1p1f1/Amon/pr/gn/{VERSION}"
    meta = metadata(store)
    config = meta["pr/.zarray"]
    attributes = meta["pr/.zattrs"]
    assert attributes["_ARRAY_DIMENSIONS"] == ["time", "lat", "lon"]
    assert attributes["units"] == "kg m-2 s-1"
    assert config["shape"][1:] == config["chunks"][1:] == [len(lat), len(lon)]
    np.testing.assert_allclose(coords(store, meta, "lat"), lat)
    np.testing.assert_allclose(coords(store, meta, "lon"), lon)
    time_meta = meta["time/.zattrs"]
    assert time_meta["calendar"] == "noleap"
    dates = cftime.num2date(coords(store, meta, "time"), time_meta["units"], time_meta["calendar"])
    expected = [(year, month) for year in range(FIRST_YEAR, LAST_YEAR + 1) for month in range(1, 13)]
    assert [(item.year, item.month) for item in dates] == expected
    days = np.array([item.daysinmonth for item in dates], dtype=np.float64)
    monthly = np.empty((len(dates), *area.shape), dtype=np.float32)
    block_size = config["chunks"][0]
    axes = (*area.shape[:1], BLOCK, *area.shape[1:], BLOCK)
    pixel_weights = weights.reshape(axes)
    for index, start in enumerate(range(0, len(dates), block_size)):
        print(f"{scenario} · retrieving precipitation block {index + 1}", flush=True)
        stop = min(start + block_size, len(dates))
        block = read_chunk(store, "pr", f"{index}.0.0", meta).reshape(-1, *weights.shape)[:stop-start]
        assert np.isfinite(block).all() and np.abs(block).max() < 1
        total = np.einsum("tracb,racb->trc", block.reshape(len(block), *axes), pixel_weights)
        monthly[start:stop] = total * (days[start:stop] * 86400)[:, None, None] / np.maximum(area, 1e-10)
    return monthly.reshape(-1, 12, *area.shape).max(axis=1)


def main():
    meta = metadata(LAND)
    lat = coords(LAND, meta, "lat")
    lon = coords(LAND, meta, "lon")
    assert meta["sftlf/.zarray"]["chunks"] == [len(lat), len(lon)]
    assert meta["sftlf/.zattrs"]["units"] == "%"
    land = read_chunk(LAND, "sftlf", "0.0", meta).reshape(len(lat), len(lon))
    np.testing.assert_array_less(land, 100.01)
    grid_area = np.broadcast_to(np.cos(np.deg2rad(lat))[:, None], land.shape)
    weights = (grid_area * land / 100).astype(np.float32)
    area = reduce_area(weights)
    mask = area >= 0.5 * reduce_area(grid_area)
    coarse_lon = lon.reshape(-1, BLOCK).mean(axis=1)
    coarse_lat = lat.reshape(-1, BLOCK).mean(axis=1)
    x, y = np.meshgrid((coarse_lon + 180) % 360 - 180, coarse_lat)
    with ThreadPoolExecutor(max_workers=2) as pool:
        all_years = dict(zip(PATHWAYS, pool.map(lambda s: annual_maximum(s, lat, lon, weights, area), PATHWAYS), strict=True))
    reference = all_years["ssp585"][BASELINE[0] - FIRST_YEAR:BASELINE[1] - FIRST_YEAR + 1].mean(axis=0)
    output = {
        "source": f"CMIP6 ScenarioMIP · NCAR CESM2 · r1i1p1f1 · Amon pr · {VERSION}",
        "baseline": BASELINE,
        "threshold": THRESHOLD,
        "minBaselineMm": MIN_BASELINE_MM,
        "grid": {"lat": coarse_lat.round(4).tolist(), "lon": coarse_lon.round(4).tolist()},
        "regions": [],
        "scenarios": {scenario: {} for scenario in PATHWAYS},
    }
    for key, label, (west, east, south, north), point in REGIONS:
        inside = mask & (reference >= MIN_BASELINE_MM) & (x >= west) & (x <= east) & (y >= south) & (y <= north)
        indices = np.flatnonzero(inside)
        assert len(indices)
        w = area[inside]
        base = reference[inside]
        output["regions"].append({"id": key, "label": label, "location": point, "cells": len(indices)})
        for scenario, annual in all_years.items():
            native = annual[:, inside]
            result = []
            for i, year in enumerate(range(FIRST_YEAR, LAST_YEAR + 1)):
                start, stop = max(0, i - 4), min(len(native), i + 6)
                wettest = native[start:stop].mean(axis=0)
                qualify = wettest >= base * (1 + THRESHOLD / 100)
                result.append({
                    "year": year, "start": FIRST_YEAR + start, "end": FIRST_YEAR + stop - 1,
                    "meanMm": round(float(np.average(wettest, weights=w)), 1),
                    "share": round(float(w[qualify].sum() / w.sum() * 100), 2),
                    "cells": indices[qualify].tolist(),
                })
            output["scenarios"][scenario][key] = result
    target = Path(__file__).with_name("wet-months.json")
    temporary = target.with_suffix(".part")
    temporary.write_text(json.dumps(output, separators=(",", ":"), ensure_ascii=False, allow_nan=False), encoding="utf-8")
    temporary.replace(target)
    print(f"{target.name} · {target.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
