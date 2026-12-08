"""Export dryland bare-ground cover and supplementary city projections for Part 4."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from shapely import make_valid
from shapely.geometry import shape

from build_outlook_cells import (
    PATHWAYS, ROOT, START, YEARS, annual_values, centered, load_zarr, read, save, to_json, write_land_metrics,
)


DRYLAND_SPANS = ("201501-206312", "206401-210012")
DRYLANDS = {
    "sahelBareGround": ("sahel", "Lmon", "baresoilFrac", DRYLAND_SPANS),
    "centralAsiaBareGround": ("centralAsia", "Lmon", "baresoilFrac", DRYLAND_SPANS),
    "gobiBareGround": ("gobi", "Lmon", "baresoilFrac", DRYLAND_SPANS),
}
CITY_METRICS = {
    "pr": ("wettestMonth", ("dhaka", "new-york", "seoul")),
    "mrsos": ("soilDrought", ("delhi", "los-angeles", "madrid")),
}
COASTAL_CITIES = ("manila", "san-diego")
REFERENCE_MONTHS = 20 * 12


def city_projections(target, cache):
    catalog = {city["id"]: city for city in read("cities.json")["cities"]}
    jobs = {}
    with ThreadPoolExecutor(max_workers=5) as pool:
        for variable, (_, ids) in CITY_METRICS.items():
            jobs[variable] = {
                scenario: pool.submit(load_zarr, scenario, variable, cache, None,
                                      [catalog[id] for id in ids], None, city_monthly=True)
                for scenario in PATHWAYS
            }

    years = YEARS[START:]
    cities = {}
    for variable, (metric, ids) in CITY_METRICS.items():
        results = {scenario: job.result() for scenario, job in jobs[variable].items()}
        reference, _, centers = results["ssp585"]
        if variable == "mrsos":
            reference = reference[:REFERENCE_MONTHS].reshape(20, 12, len(ids))
            thresholds = np.quantile(reference, .1, axis=0)

        by_path = {}
        for scenario, (monthly, days, points) in results.items():
            np.testing.assert_array_equal(points, centers)
            if not np.isfinite(monthly).all():
                raise ValueError(f"Missing {variable} in one or more selected cities under {scenario}")
            if variable == "mrsos":
                annual = (monthly.reshape(len(YEARS), 12, len(ids)) < thresholds).sum(axis=1)
            else:
                annual = annual_values(monthly, days, variable)
            by_path[scenario] = to_json(centered(annual)[START:].T, 2)

        for i, id in enumerate(ids):
            cities[id] = {"metric": metric, "point": centers[i].round(3).tolist(),
                          "runs": {pathway: values[i] for pathway, values in by_path.items()}}

    for id in COASTAL_CITIES:
        projection = read(f"{id}-sea-level.json")
        runs = {}
        for scenario in PATHWAYS:
            samples = projection["pathways"][scenario]
            dates = [sample["year"] for sample in samples]
            if min(dates) > years[0] or max(dates) < years[-1]:
                raise ValueError(f"The sea-level projection for {id}/{scenario} does not cover all years")
            runs[scenario] = to_json(np.interp(years, dates, [sample["median"] for sample in samples]), 2)
        cities[id] = {"metric": "relativeSeaLevel", "station": projection["location"]["name"], "runs": runs}

    save(target / "city-extras.json", {"years": years, "cities": cities})


def dryland_projections(target, cache):
    features = read("dryland-regions.geojson")["features"]
    regions = {feature["id"]: make_valid(shape(feature["geometry"])) for feature in features}
    write_land_metrics(cache, regions, target, DRYLANDS)
    index = read("outlook-cells/index.json")
    index["ranges"]["drylandBareGround"] = [0, 100]
    save(target / "index.json", index)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, default=Path.home() / ".cache" / "part4-climate")
    parser.add_argument("--only", choices=("cities", "drylands"), help="Update only one group of projections.")
    options = parser.parse_args()
    options.cache.mkdir(parents=True, exist_ok=True)
    target = ROOT / "outlook-cells"
    if options.only != "cities":
        dryland_projections(target, options.cache)
    if options.only != "drylands":
        city_projections(target, options.cache)
