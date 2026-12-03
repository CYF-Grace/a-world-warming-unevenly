# Yangtze River Basin

Open `index.html` through the team site or a local HTTP server. The chapter uses the existing 1850–2015 CESM2 LS3MIP summer grid and two static JSON files:

- `yangtze.json` contains the existing per-cell and area-mean historical variables.
- `yangtze-context.json` adds `mrro` (total runoff), `ts` (land-surface temperature), and NOAA’s annual global mean CO₂ observations. To rebuild it, install `numpy`, `cftime`, and `numcodecs`, then run `python build_yangtze_context.py` with `yangtze.json` present.

The first map uses gray-blue cells for leaf area index and black circles for GPP. The first/last comparisons use 1850–1879 and 1986–2015. The reveal plots observed atmospheric CO₂ against modeled basin summer GPP for each overlapping year (1979–2015). GPP is gross photosynthesis, before respiration and other carbon losses. The paired CO₂ and air-temperature charts share a year marker across that observed period. The clickable cross-section encodes single-summer basin averages and shares its summer selector with the 3D map. Its detail line charts and the paired temperature chart use centered five-summer means, with shorter windows at the ends of the model record. Water height is scaled runoff, not river stage. The 3D map displays cells above a local summer air-temperature percentile and below a local surface-soil-moisture percentile, calculated over 1981–2010. The initial summer has the greatest modeled compound area from 1981 onward at the default cutoffs.

The 2022 impacts are sourced separately in the chapter. They occur after the model record ends. A single historical land-only simulation does not isolate the contribution of CO₂ to the basin's greening or simulate land feedbacks on the prescribed weather.
