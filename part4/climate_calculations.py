"""把 CESM2 月数据转换成页面需要的格点统计。"""

import json
from pathlib import Path

import numpy as np

YANGTZE_DIR = Path(__file__).resolve().parents[1] / "part3" / "china"

DAYS = np.array([31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31])
SCENARIOS = ("ssp585", "ssp370", "ssp245", "ssp126")
EXPERIMENTS = ("1pctCO2-bgc", "1pctCO2-rad", "esm-ssp585")
TAS = "Amon__tas"
YANGTZE_FIELDS = {
    "temperature": TAS, "soil": "Lmon__mrsos", "gpp": "Lmon__gpp",
    "precipitation": "Amon__pr", "transpiration": "Lmon__tran",
    "lai": "Lmon__lai", "nbp": "Lmon__nbp",
}
CARBON_FIELDS = {
    "temperature": TAS, "co2": "Amon__co2", "soil": "Emon__mrsol__depth_4cm",
    "gpp": "Lmon__gpp", "vegetationCarbon": "Lmon__cVeg",
    "soilCarbon": "Emon__cSoil", "nbp": "Lmon__nbp",
}
UNITS = {
    "temperature": "°C", "soil": "kg m⁻²",
    "precipitation": "mm", "transpiration": "mm", "lai": "m² m⁻²", "gpp": "g C m⁻²",
    "nbp": "g C m⁻²", "vegetationCarbon": "kg C m⁻²",
    "soilCarbon": "kg C m⁻²", "co2": "same units as Amon__co2 in source",
}

STORIES = {
    "california": (-125, -114, 32, 42), "india": (68, 89, 7, 35),
    "china": (100, 122, 24, 35), "amazon": (-74, -50, -15, 5),
    "southeast": (102, 127, 8, 22),
}
REGIONS = {
    "north_america": (-170, -50, 15, 75), "south_america": (-82, -34, -56, 14),
    "europe": (-15, 40, 35, 72), "north_africa": (-18, 40, 15, 35),
    "sub_saharan": (-18, 52, -35, 15), "west_asia": (40, 65, 12, 50),
    "south_asia": (65, 90, 5, 35), "east_asia": (90, 145, 20, 55),
    "southeast_asia": (90, 145, -10, 20), "oceania": (110, 180, -50, -10),
}


def aggregate(planes, years, months, columns, field):
    result = np.empty((len(years), columns), dtype=np.float64)
    total = np.zeros(columns)
    days_in_period = sum(DAYS[month - 1] for month in months)
    for i in range(len(years)):
        total.fill(0)
        for month in months:
            # 普通加法使任何一个月的缺失格点继续保持 NaN。
            total += next(planes).astype(np.float64, copy=False) * DAYS[month - 1]
        if field in ("precipitation", "transpiration", "gpp", "nbp"):
            scale = 86400 * 1000 if field in ("gpp", "nbp") else 86400
            result[i] = total * scale
        else:
            result[i] = total / days_in_period
    if field == "temperature":
        result -= 273.15
    return result


def grid_selection(lat, lon, box):
    iy = np.argsort(lat)
    ix = np.argsort(lon)
    if box is not None:
        west, east, south, north = box
        iy = iy[(lat[iy] >= south) & (lat[iy] <= north)]
        ix = ix[(lon[ix] >= west) & (lon[ix] <= east)]
    if not len(iy) or not len(ix):
        raise ValueError("区域内没有格点")
    return iy, ix


def reference(values, years, start, end):
    indices = [i for i, year in enumerate(years) if start <= year <= end]
    if len(indices) != end - start + 1:
        raise ValueError(f"缺少完整基准期 {start}–{end}")
    return values[indices].mean(axis=0)


def masked_average(field, weights, mask):
    good = np.isfinite(field) & mask
    return float(np.average(field[good], weights=weights[good])) if good.any() else np.nan


def spatial_weights(lat, lon):
    edges = np.r_[-90, (lat[:-1] + lat[1:]) / 2, 90]
    return np.broadcast_to(np.diff(np.sin(np.deg2rad(edges)))[:, None], (len(lat), len(lon)))


def coarse_grid(field, weights):
    ny, nx = (n // 4 for n in weights.shape)
    grid = field[:ny * 4, :nx * 4].reshape(ny, 4, nx, 4)
    w = weights[:ny * 4, :nx * 4].reshape(grid.shape)
    good = np.isfinite(grid)
    num = np.where(good, grid * w, 0).sum(axis=(1, 3))
    den = np.where(good, w, 0).sum(axis=(1, 3))
    return np.divide(num, den, out=np.full_like(num, np.nan), where=den > 0).ravel()


SCENARIO_FIELDS = {
    "temperature": TAS, "soil": "Lmon__mrsos", "seaLevel": "Omon__zos",
}
SCENARIO_UNITS = {"temperature": "°C", "soil": "kg/m²", "seaLevel": "cm"}


def scenario_summary(field, weights, masks):
    return {
        "global": masked_average(field, weights, True),
        **{
            kind: {key: masked_average(field, weights, mask) for key, mask in group.items()}
            for kind, group in masks.items()
        },
    }


def scenario_grid(lat, lon):
    weights = spatial_weights(lat, lon)
    masks = {
        kind: {
            key: (lon[None, :] >= west) & (lon[None, :] < east)
                 & (lat[:, None] >= south) & (lat[:, None] < north)
            for key, (west, east, south, north) in boxes.items()
        }
        for kind, boxes in (("regions", REGIONS), ("stories", STORIES))
    }
    coarse = {axis: values[:len(values) // 4 * 4].reshape(-1, 4).mean(axis=1)
              for axis, values in (("lat", lat), ("lon", lon))}
    return weights, masks, coarse


def scenario_data(archive):
    payload = {
        "source": "NCAR CESM2 · ScenarioMIP · r1i1p1f1",
        "baseline": "2015–2034",
        "units": dict.fromkeys(("temperature", "warming", "grid", "avoidedWarming"), "°C"),
        "indicators": {
            key: {"variable": name, "unit": SCENARIO_UNITS[key],
                  "grid": "ocean" if key == "seaLevel" else "atmosphere"}
            for key, name in SCENARIO_FIELDS.items()
        },
        "grids": {},
        "regionDefinitions": {"stories": STORIES, "regions": REGIONS},
        "regionNote": "Regional means use valid native grid cells within geographic boxes.",
        "scenarios": {},
    }
    max_warming = 1
    high = {key: {} for key in SCENARIO_FIELDS}
    baselines = {}
    native = {}
    grids = {}
    for group in SCENARIOS:
        land_fields = {key: name for key, name in SCENARIO_FIELDS.items() if key != "seaLevel"}
        lat, lon, years, values = archive.calculate_fields(group, land_fields, range(1, 13))
        if "temperature" not in values:
            raise ValueError(f"{group} 缺少 {TAS}")
        group_grids = {"atmosphere": (lat, lon)}
        olat, olon, ocean_years, ocean = archive.calculate_fields(
            f"{group}__ocean", {"seaLevel": SCENARIO_FIELDS["seaLevel"]}, range(1, 13)
        )
        if ocean_years != years:
            raise ValueError(f"{group} 海洋和陆地年份不一致")
        group_grids["ocean"] = (olat, olon)
        values["seaLevel"] = ocean["seaLevel"] * 100

        for key, (ylat, xlon) in group_grids.items():
            if key in native:
                if not (np.array_equal(ylat, native[key][0]) and np.array_equal(xlon, native[key][1])):
                    raise ValueError(f"{group} 的 {key} 格点与其他情景不一致")
            else:
                native[key] = (ylat, xlon)
                weights, masks, coarse = scenario_grid(ylat, xlon)
                grids[key] = (weights, masks)
                payload["grids"][key] = coarse

        if group == "ssp585":
            baselines = {key: reference(value, years, 2015, 2034) for key, value in values.items()}
            payload.update(payload["grids"]["atmosphere"])

        frames = [{"indicators": {"soil": None, "seaLevel": None}} for _ in years]
        for key, value in values.items():
            if key not in baselines:
                continue
            weights, masks = grids[payload["indicators"][key]["grid"]]
            annual = value.reshape(-1, *weights.shape)
            anomalies = annual - baselines[key].reshape(weights.shape)
            for i, year in enumerate(years):
                smoothed = anomalies[max(0, i - 4):i + 6].mean(axis=0)
                grid = coarse_grid(smoothed, weights)
                if group == "ssp585":
                    high[key][year] = grid
                difference = high[key][year] - grid if year in high[key] else None
                summary = scenario_summary(smoothed, weights, masks)
                if key == "temperature":
                    finite = [v for v in summary["regions"].values() if np.isfinite(v)]
                    max_warming = max([max_warming, *finite])
                    frames[i].update({
                        "temperature": coarse_grid(annual[i], weights),
                        "warming": coarse_grid(anomalies[i], weights),
                        "grid": grid,
                        "avoidedWarming": difference,
                        **summary,
                        "regionalSpread": max(finite) - min(finite) if len(finite) >= 2 else None,
                    })
                else:
                    frames[i]["indicators"][key] = {
                        "value": coarse_grid(annual[i], weights),
                        "grid": grid, "differenceFromHigh": None if difference is None else -difference,
                        **summary,
                    }
        print(f"已计算 {group} 的地图和区域统计", flush=True)
        payload["scenarios"][group] = {"years": years, "frames": frames}
    payload["maxRegionalWarming"] = int(np.ceil(max_warming))
    return payload


def basin_grid_mask(geometry, lat, lon):
    """Select model cells by their centers, accounting for any holes in the basin."""
    x, y = np.meshgrid(lon, lat)

    def inside_ring(ring):
        inside = np.zeros(x.shape, dtype=bool)
        for (x0, y0), (x1, y1) in zip(ring, ring[1:]):
            if y0 != y1:
                crosses = (y0 > y) != (y1 > y)
                inside ^= crosses & (x < x0 + (y - y0) * (x1 - x0) / (y1 - y0))
        return inside

    polygons = geometry["coordinates"]
    if geometry["type"] == "Polygon":
        polygons = [polygons]
    mask = np.zeros(x.shape, dtype=bool)
    for outline, *holes in polygons:
        inside = inside_ring(outline)
        for hole in holes:
            inside &= ~inside_ring(hole)
        mask |= inside
    return mask.ravel()


def yangtze_data(archive):
    group = "land-hist"
    basin = json.loads((YANGTZE_DIR / "yangtze-basin.geojson").read_text(encoding="utf-8"))
    west, south, east, north = basin["bbox"]
    lat, lon, years, values = archive.calculate_fields(
        group, YANGTZE_FIELDS, (6, 7, 8), (west, east, south, north)
    )
    basin_mask = basin_grid_mask(basin["geometry"], lat, lon)
    values = {key: np.where(basin_mask, value, np.nan) for key, value in values.items()}
    mechanism_fields = ("temperature", "precipitation", "soil", "transpiration", "gpp")
    missing = {*mechanism_fields, "lai"} - values.keys()
    if missing:
        raise ValueError(f"{group} 缺少必要字段 {sorted(missing)}")
    baselines = {key: reference(value, years, 1981, 2010) for key, value in values.items()}
    # All five regional series use the same land cells and weights in every summer.
    land = np.isfinite(baselines["soil"]) & np.isfinite(baselines["lai"])
    for key in mechanism_fields:
        land &= np.isfinite(values[key]).all(axis=0)
    if not land.any():
        raise ValueError("没有五项历史指标均完整的陆地格点")
    weights = np.repeat(np.cos(np.deg2rad(lat)), len(lon))
    frames = []
    for i, year in enumerate(years):
        entry = {key: values[key][i] if key in values else None for key in YANGTZE_FIELDS}
        frames.append({
            "year": year, **entry,
            "regional": {key: float(np.average(values[key][i, land], weights=weights[land]))
                         for key in mechanism_fields},
            "anomalies": {key: value - baselines[key] if value is not None else None
                          for key, value in entry.items()},
        })

    def domain(values):
        finite = values[np.isfinite(values)]
        return [finite.min(), finite.max()] if finite.size else [0, 1]

    return {
        "source": "CESM2 / LS3MIP / land-hist / r1i1p1f1",
        "season": "JJA", "calendar": "noleap", "baseline": [1981, 2010],
        "regionNote": "按模型格点中心是否落在简化的长江流域轮廓内筛选",
        "lat": lat, "lon": lon, "reference": baselines, "frames": frames,
        "basinId": basin["properties"]["basinId"], "basinMask": basin_mask.tolist(),
        "regionalMask": land.tolist(),
        "units": {key: UNITS[key] for key in YANGTZE_FIELDS},
        "domains": {key: domain(value) for key, value in values.items()},
        "availability": {key: key in values for key in YANGTZE_FIELDS},
        "variables": YANGTZE_FIELDS,
    }


def carbon_experiments(archive):
    for group in EXPERIMENTS:
        lat, lon, years, values = archive.calculate_fields(group, CARBON_FIELDS, range(1, 13))
        yield group, {
            "calendar": "noleap",
            "yearType": "experiment" if group.startswith("1pct") else "calendar",
            "lat": lat, "lon": lon, "years": years,
            "variables": CARBON_FIELDS,
            "availability": {key: key in values for key in CARBON_FIELDS},
            "units": {key: UNITS[key] for key in CARBON_FIELDS},
            "frames": (
                {key: values[key][i] if key in values else None for key in CARBON_FIELDS}
                for i in range(len(years))
            ),
        }
