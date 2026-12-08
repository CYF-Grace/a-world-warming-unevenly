"""Export annual surface atmospheric CO₂ by native latitude band from CMIP6 input4MIPs."""
import argparse
import json
from pathlib import Path
from urllib.request import urlopen

import numpy as np
from netCDF4 import Dataset, num2date

ROOT = Path(__file__).resolve().parent
YEARS = list(range(2026, 2101))
VARIABLE = "mole_fraction_of_carbon_dioxide_in_air"
MODELS = {"ssp126": "IMAGE", "ssp245": "MESSAGE-GLOBIOM", "ssp370": "AIM", "ssp585": "REMIND-MAGPIE"}
SOURCE = "https://doi.org/10.5194/gmd-13-3571-2020"
LICENSE = "https://creativecommons.org/licenses/by-sa/4.0/"
ORNL = "https://esgf-node.ornl.gov/thredds/fileServer/user_pub_work/input4MIPs/CMIP6/ScenarioMIP/UoM"


def load_scenario(scenario, model, cache):
    source_id = f"UoM-{model}-{scenario}-1-2-1"
    name = f"mole-fraction-of-carbon-dioxide-in-air_input4MIPs_GHGConcentrations_ScenarioMIP_{source_id}_gn-15x360deg_201501-250012.nc"
    url = f"{ORNL}/{source_id}/atmos/mon/{VARIABLE}/gn-15x360deg/v20181127/{name}"
    path = cache / f"{scenario}.nc"
    if not path.exists():
        with urlopen(url, timeout=45) as response:
            content = response.read()
        if not content.startswith((b"CDF", b"\x89HDF")):
            raise ValueError(f"{url} did not return NetCDF")
        temporary = path.with_suffix(".part")
        temporary.write_bytes(content)
        temporary.replace(path)
    with Dataset(path) as dataset:
        if dataset.source_id != source_id:
            raise ValueError(f"Expected {source_id} in {path}")
        time, field = dataset["time"], dataset[VARIABLE]
        dates = num2date(time[:], time.units, time.calendar)
        indices = [i for i, date in enumerate(dates) if date.year in YEARS]
        expected = [(year, month) for year in YEARS for month in range(1, 13)]
        if [(dates[i].year, dates[i].month) for i in indices] != expected:
            raise ValueError(f"Unexpected CO₂ timeline for {scenario}")
        if field.units != "1.e-6" or field.dimensions != ("time", "lat"):
            raise ValueError(f"Unexpected CO₂ units or dimensions for {scenario}")
        bounds = np.asarray(dataset["lat_bnds"][:])
        weights = np.diff(dataset["time_bnds"][indices], axis=1).reshape(len(YEARS), 12)
        values = np.ma.filled(field[indices], np.nan).reshape(len(YEARS), 12, len(bounds))
        annual = np.einsum("yml,ym->yl", values, weights) / weights.sum(axis=1)[:, None]
        if not np.isfinite(annual).all():
            raise ValueError(f"Missing CO₂ data for {scenario}")
        return bounds, annual


def main(cache):
    runs = {}
    for scenario, model in MODELS.items():
        bounds, annual = load_scenario(scenario, model, cache)
        if runs:
            np.testing.assert_equal(bounds, bands)
        else:
            bands = bounds
        weights = np.diff(np.sin(np.deg2rad(bands)), axis=1).ravel()
        global_mean = np.average(annual, axis=1, weights=weights)
        runs[scenario] = {"bands": annual.round(2).tolist(), "global": global_mean.round(2).tolist()}
    output = ROOT / "outlook-cells/co2.json"
    output.write_text(json.dumps({"years": YEARS, "bands": bands.tolist(), "runs": runs, "source": SOURCE,
                                  "version": "1.2.1 (v20181127)", "license": LICENSE},
                                 separators=(",", ":"), allow_nan=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, default=Path.home() / ".cache/part4-climate/co2-bands")
    options = parser.parse_args()
    options.cache.mkdir(parents=True, exist_ok=True)
    main(options.cache)
