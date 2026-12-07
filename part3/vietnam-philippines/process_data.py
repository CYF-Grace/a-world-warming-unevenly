
import json
import zipfile
from pathlib import Path

import numpy as np
import s3fs


# 1. Data source and output location
BUCKET = "dsc106-final-proj-189624919408-us-east-2-an"
S3_PATH = f"{BUCKET}/scenariomip_cesm2.npz"

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = Path(__file__).resolve().parent / "data.json"

SCENARIOS = ["ssp126", "ssp245", "ssp370", "ssp585"]
YEARS = list(range(2015, 2101))

BASELINE = (2015, 2034)
FUTURE = (2081, 2100)

# Same geographic boxes used in our initial exploration
REGIONS = {
    "vietnam": {
        "label": "Vietnam regional waters",
        "bounds": [8, 13, 104, 110],
    },
    "philippines": {
        "label": "Philippines regional waters",
        "bounds": [9, 19, 118, 125],
    },
}


def read_array(archive, name):
    with archive.open(name + ".npy") as file:
        return np.load(file, allow_pickle=False)


def rounded_list(values):
    return [round(float(x), 3) for x in values]


def process_region(data, lat, lon, bounds):
    south, north, west, east = bounds

    lat_idx = np.where((lat >= south) & (lat <= north))[0]
    lon_idx = np.where((lon >= west) & (lon <= east))[0]

    # data shape: (variable, time, lat, lon)
    subset = np.take(
        np.take(data[0], lat_idx, axis=1),
        lon_idx,
        axis=2,
    )

    # Retain grid cells with valid data throughout 2015-2100
    valid = (
        np.isfinite(subset).all(axis=0)
        & (np.abs(subset) < 1000).all(axis=0)
    )

    if not valid.any():
        raise ValueError("No consistently valid ocean cells")

    monthly = subset[:, valid]

    # 86 years x 12 months -> annual means
    annual = monthly.reshape(86, 12, -1).mean(axis=1)

    # Average each grid cell over 2015-2034
    baseline_mean = annual[:20].mean(axis=0)

    # Anomalies relative to each cell's baseline (meters -> cm)
    anomalies = (annual - baseline_mean) * 100

    # Obtain coordinates of valid cells
    lat_grid, lon_grid = np.meshgrid(
        lat[lat_idx], lon[lon_idx], indexing="ij"
    )

    cell_lats = lat_grid[valid]
    cell_lons = lon_grid[valid]

    # Account for smaller grid-cell area at higher latitudes
    weights = np.cos(np.deg2rad(cell_lats))

    # Regional average anomaly for every year
    regional_annual = np.average(
        anomalies, axis=1, weights=weights
    )

    # Future-period average relative to the baseline
    future_mask = np.array([
        FUTURE[0] <= year <= FUTURE[1]
        for year in YEARS
    ])

    future_change = regional_annual[future_mask].mean()

    cells = []

    for i in range(len(cell_lats)):
        cells.append({
            "lat": float(cell_lats[i]),
            "lon": float(cell_lons[i]),
            "annual_anomaly_cm": rounded_list(
                anomalies[:, i]
            ),
            "future_change_cm": round(
                float(anomalies[future_mask, i].mean()), 3
            ),
        })

    return {
        "ocean_cell_count": len(cells),
        "annual_anomaly_cm": rounded_list(regional_annual),
        "future_change_cm": round(float(future_change), 3),
        "cells": cells,
    }


def main():
    result = {
        "metadata": {
            "model": "NCAR CESM2",
            "experiment": "CMIP6 ScenarioMIP",
            "member": "r1i1p1f1",
            "variable": "Omon__zos",
            "description": "Dynamic sea surface height anomaly",
            "units": "cm",
            "baseline_period": list(BASELINE),
            "future_period": list(FUTURE),
            "source": (
                f"s3://{S3_PATH}"
            ),
            "source_version": "v20190730",
            "note": (
                "Dynamic sea level only; not total relative "
                "sea-level rise or a coastal inundation estimate."
            ),
        },
        "years": YEARS,
        "regions": {},
    }

    for key, region in REGIONS.items():
        result["regions"][key] = {
            "label": region["label"],
            "bounds": region["bounds"],
            "scenarios": {},
        }

    fs = s3fs.S3FileSystem(
        profile="default",
        client_kwargs={"region_name": "us-east-2"},
    )

    with fs.open(
        S3_PATH,
        "rb",
        block_size=8 * 1024 * 1024,
        cache_type="readahead",
    ) as remote:
        with zipfile.ZipFile(remote) as archive:

            for scenario in SCENARIOS:
                print(f"\nProcessing {scenario}...")

                prefix = scenario + "__ocean__"

                time = read_array(archive, prefix + "time")
                lat = read_array(archive, prefix + "lat")
                lon = read_array(archive, prefix + "lon")

                expected_months = [
                    f"{year}-{month:02d}"
                    for year in YEARS
                    for month in range(1, 13)
                ]
                observed_months = [str(t)[:7] for t in time]

                if observed_months != expected_months:
                    raise ValueError(
                        f"Unexpected monthly coverage: {scenario}"
                    )

                data = read_array(archive, prefix + "data")

                for key, region in REGIONS.items():
                    processed = process_region(
                        data, lat, lon, region["bounds"]
                    )

                    result["regions"][key]["scenarios"][
                        scenario
                    ] = processed

                    print(
                        f"  {key}: "
                        f"{processed['ocean_cell_count']} cells, "
                        f"future change "
                        f"{processed['future_change_cm']:+.2f} cm"
                    )

                del data

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)

    with OUTPUT.open("w", encoding="utf-8") as file:
        json.dump(result, file, separators=(",", ":"))

    print(f"\nSaved: {OUTPUT}")
    print(f"Size: {OUTPUT.stat().st_size / 1024:.1f} KiB")


if __name__ == "__main__":
    main()