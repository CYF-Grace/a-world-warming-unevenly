# Frozen concentration sources for the focused Part 3 stories

These files contain global annual atmospheric CO₂ dry-air mole fractions (ppm). They are not national emissions or vegetation-carbon amounts. Retrieved 7 December 2026 (America/Los_Angeles).

- `hist.txt`: 165 annual values in year order, 1850–2014. https://seib-dgvm.com/data/CO2/co2_1850_2014_hist.txt
- `ssp585.txt`: 86 annual scenario values, 2015–2100. https://seib-dgvm.com/data/CO2/co2_2015_2100_ssp585.txt
- `noaa.csv`: unmodified NOAA snapshot, including metadata and its own usage/citation notice. The generated page data use only complete years 2002–2024. https://gml.noaa.gov/webdata/ccgg/trends/co2/co2_annmean_gl.csv

The SEIB-DGVM forcing documentation https://seib-dgvm.com/en/?page_id=102 credits ISIMIP3b atmospheric composition input data v1.1 (Buchner & Reyer, 2022), https://doi.org/10.48364/ISIMIP.482153.1. It describes the historical values as literature-derived through 2005 with NOAA ESRL supplementation for 2006–2014. Future concentrations are based on Meinshausen et al. (2020), https://doi.org/10.5194/gmd-13-3571-2020. These are context series aligned with the scenario and dates; they have not been verified as the exact CESM2 forcing-file version used by the existing regional dataset. All SSP5-8.5 values, including past calendar years after 2014, remain scenario values and are labelled accordingly.

NOAA citation: Lan, X., Tans, P. and K. W. Thoning, Trends in globally-averaged CO₂ determined from NOAA Global Monitoring Laboratory measurements, https://doi.org/10.15138/9N0H-ZH07. The source snapshot reports file creation 19 November 2026. NOAA global means average marine surface sites. The `unc` column is retained; the chart reports it as NOAA annual uncertainty without assuming a confidence level. Do not call these individual countries' measured concentrations.

Run `python tools/regional-data/prepare_focused_co2.py` at the project root to reproduce both `co2-context-data.json` and the compact national subset `brazil-process-data.json`. The script checks source hashes, copies existing Brazilian national values without alteration and never downloads substitute climate values. Original climate and India fire datasets remain available with their metadata; unused legacy arrays are not plotted on these focused pages.

## Compatibility with main at e552f54

The main branch restored a monsoon-model dataset at `part3/india-data.json`. The historical satellite forest-burning story now loads `part3/india-fire-data.json`, an unchanged copy of the reviewed `india-data.json` from commit 8ed88d3. This preserves both datasets and avoids feeding monsoon model values into the forest-burning maps. Its schema, years, units, provenance and 35 harmonized regions are unchanged.

Main also removed `context_temperature` from its large Brazil data file while retaining identical national and period arrays. The compact Brazil process file retains the separately sourced, reviewed temperature supplement. Rebuilding reuses that frozen supplement only after exact equality checks on national values and periods; a changed national dataset stops the rebuild for review.

All Yifei continuation links now open `part4/index.html`, the teammate's new future-year landing page, while the world-map checkpoint remains deliberate. Main's other page changes, Back to home links, SEA destination/preview settings, and Part 4 files are preserved.
