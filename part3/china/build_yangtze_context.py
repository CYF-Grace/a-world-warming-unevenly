"""Add CESM2 JJA runoff/surface temperature and NOAA annual CO2 to the Yangtze chapter.

Run with Python, NumPy, cftime and numcodecs. The existing yangtze.json defines
the time span, grid, and shared mask. Downloads only two public CMIP6 stores.
"""
import csv
import json
import time
from pathlib import Path
from urllib.error import URLError
from urllib.request import urlopen

import cftime
import numpy as np
from numcodecs import get_codec

HERE = Path(__file__).resolve().parent
MODEL = "https://storage.googleapis.com/cmip6/CMIP6/LS3MIP/NCAR/CESM2/land-hist/r1i1p1f1"
NOAA = "https://gml.noaa.gov/webdata/ccgg/trends/co2/co2_annmean_gl.csv"
DAYS = np.array([30, 31, 31])
LAYERS = {
    "runoff": ("Lmon", "mrro", "mm/JJA", "kg m-2 s-1"),
    "surfaceTemperature": ("Amon", "ts", "°C", "K"),
}


def fetch(url):
    for attempt in range(3):
        try:
            with urlopen(url, timeout=35) as response:
                return response.read()
        except (OSError, URLError):
            if attempt == 2:
                raise
            time.sleep(attempt + 1)


def read_chunk(url, config):
    content = fetch(url)
    codec = config["compressor"]
    return np.frombuffer(get_codec(codec).decode(content) if codec else content, dtype=config["dtype"])


def coordinate_indices(native, target):
    positions = np.abs(native[:, None] - target).argmin(axis=0)
    np.testing.assert_allclose(native[positions], target, atol=0.001, rtol=0)
    return positions


def get_layer(grid, table, variable, raw_unit):
    store = f"{MODEL}/{table}/{variable}/gn/v20190401"
    metadata = json.loads(fetch(f"{store}/.zmetadata"))["metadata"]
    config = metadata[f"{variable}/.zarray"]
    attributes = metadata[f"{variable}/.zattrs"]
    assert attributes["_ARRAY_DIMENSIONS"] == ["time", "lat", "lon"]
    assert attributes["units"] == raw_unit
    assert config["chunks"][1:] == config["shape"][1:]
    for axis in ("time", "lat", "lon"):
        assert metadata[f"{axis}/.zarray"]["chunks"] == metadata[f"{axis}/.zarray"]["shape"]
    latitude = read_chunk(f"{store}/lat/0", metadata["lat/.zarray"])
    longitude = read_chunk(f"{store}/lon/0", metadata["lon/.zarray"])
    time_values = read_chunk(f"{store}/time/0", metadata["time/.zarray"])
    time_attrs = metadata["time/.zattrs"]
    dates = cftime.num2date(time_values, time_attrs["units"], time_attrs["calendar"])
    assert time_attrs["calendar"] == "noleap"

    rows = coordinate_indices(latitude, np.asarray(grid["lat"]))
    columns = coordinate_indices(longitude, np.asarray(grid["lon"]))
    time_chunk = config["chunks"][0]
    selected = np.empty((len(dates), len(rows), len(columns)), dtype=np.float64)
    for chunk, start in enumerate(range(0, len(dates), time_chunk)):
        stop = min(start + time_chunk, len(dates))
        print(f"{variable} · downloading block {chunk + 1}", flush=True)
        source = read_chunk(f"{store}/{variable}/{chunk}.0.0", config)
        buffer = source.reshape((-1, *config["chunks"][1:]))
        selected[start:stop] = buffer[:stop-start, rows[:, None], columns]
        del source, buffer
    selected[np.abs(selected) > 1e19] = np.nan
    selected = selected.reshape(len(dates), -1)
    good = np.asarray(grid["regionalMask"])
    selected[:, ~good] = np.nan
    weights = np.cos(np.deg2rad(grid["lat"])).repeat(len(grid["lon"]))
    summer_indices = {(d.year, d.month): i for i, d in enumerate(dates) if 6 <= d.month <= 8}
    output = []
    for frame in grid["frames"]:
        months = selected[[summer_indices[(frame["year"], month)] for month in (6, 7, 8)]]
        if variable == "mrro":
            summer = (months * (DAYS * 86400)[:, None]).sum(axis=0)
        else:
            summer = np.average(months, axis=0, weights=DAYS) - 273.15
        area_mean = np.average(summer[good], weights=weights[good])
        assert np.isfinite(area_mean)
        output.append({
            "grid": [round(float(value), 3) if np.isfinite(value) else None for value in summer],
            "mean": round(float(area_mean), 3),
        })
    return output, store


def main():
    data = json.loads((HERE / "yangtze.json").read_text())
    result = {
        "source": {},
        "units": {key: layer[2] for key, layer in LAYERS.items()},
        "frames": [{"year": frame["year"]} for frame in data["frames"]],
    }
    for key, (table, variable, _, raw_unit) in LAYERS.items():
        values, source = get_layer(data, table, variable, raw_unit)
        result["source"][key] = source
        for frame, value in zip(result["frames"], values, strict=True):
            frame[key] = value
    station_data = [line for line in fetch(NOAA).decode().splitlines() if not line.startswith("#") and line.strip()]
    last_year = data["frames"][-1]["year"]
    result["co2"] = [
        {"year": int(row["year"]), "ppm": float(row["mean"])}
        for row in csv.DictReader(station_data)
        if int(row["year"]) <= last_year
    ]
    result["source"]["co2"] = NOAA
    assert len(result["co2"]) > 30
    destination = HERE / "yangtze-context.json"
    temp = destination.with_suffix(".tmp")
    temp.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":"), allow_nan=False), encoding="utf-8")
    temp.replace(destination)
    print(f"{destination.name} · {destination.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
