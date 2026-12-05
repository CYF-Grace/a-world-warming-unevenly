# Regional data provenance and reproduction

These scripts are optional. The website loads the processed JSON files already supplied in `part3/`; it never downloads the large source data at runtime.

## India: historical heat and forest burning

From the repository root, using Python 3.11+:

```text
python -m pip install numpy xarray netCDF4 shapely pyproj
python tools/regional-data/download_india_sources.py
python tools/regional-data/prepare_india.py
```

Public input files are downloaded to `tools/regional-data/cache/`. The downloader reports their SHA-256 hashes against the reviewed inputs. Some upstream URLs change over time: a mismatch means a new upstream version, not a license to silently claim exact reproduction. Preserve the delivered JSON until you have reviewed any updated inputs. Do not commit the cache.

The processing joins 36 source fire regions to 35 harmonized map regions. It retains all 9,936 source region-month records for 2002–2024; only the `forest` class is used. Source hectares are divided by 100. Cropland burning and satellite hotspot counts are not included.

Temperature uses native 1° Berkeley Earth monthly anomalies plus the supplied monthly 1951–1980 absolute climatology. Native grid intersections with the harmonized boundaries are measured in equal-area EPSG:6933, multiplied by source land fraction, and normalized within each region. This produces spatial averages, not downscaled local observations. Lakshadweep has no resolved temperature cell and remains `null` rather than being filled with a nearby mainland value. National temperature covers the resolved land grid; national fire area sums all harmonized regions.

The baseline is 2002–2011. Selected ten-year windows start in 2002 through 2015. Monthly points average the same calendar month over each window. Annual temperature weights months by Gregorian day count within a year, then averages years equally. Fire maps sum monthly areas into each year's amount, then average years. Maps show absolute annual burned area using one fixed square-root color scale, not forest-area-normalized risk.

CO₂ comes from the India rows of the OWID / Global Carbon Budget dataset: territorial fossil and industrial CO₂, excluding land-use change. `co2` is million tonnes/year; `co2_per_capita` is tonnes/person/year. It is separate from the forest-fire area and is not an attribution estimate.

Source URLs, versions, attribution, input hashes and limits are embedded in `part3/india-data.json`. Berkeley Earth data are beta and CC BY-NC 4.0 (non-commercial academic use). Boundary data are geoBoundaries gbOpen, credited to William & Mary geoLab, the DataMeet India community and Election Commission of India, under CC BY 2.5 India. Retain these credits. Other sources: European Commission JRC / GWIS, NASA MODIS MCD64A1 and Global Carbon Budget / Our World in Data.

## Brazil: supplementary modeled temperature

```text
python -m pip install numpy "zarr<3"
python tools/regional-data/add_brazil_temperature.py
```

This optional script reads the matching CESM2 SSP5-8.5 r1i1p1f1 tas archive. It downloads full source time chunks and can require substantial space and time. It reads the original native grid centers (`grid_lat`, `grid_lon`), not clipped polygon centroids, and uses exactly the 687 retained cells and weights in the existing Brazil JSON. Temperatures are converted from Kelvin to °C, then averaged into twenty-year calendar-month means. The browser uses the existing model-day counts for annual means.

Only `context_temperature` is added to the Brazil JSON. The original rainfall, soil water, transpiration, plant carbon, geometry, state-transition values and metadata are retained without changes. The page labels this as a full-scenario simulation, not an isolated CO₂ experiment or observations.
