# Yangtze River Basin

Open `index.html` through the team site or a local HTTP server. The chapter uses the existing 1850–2015 CESM2 LS3MIP summer grid and two static JSON files:

- `yangtze.json` contains the existing per-cell and area-mean historical variables.
- `yangtze-context.json` adds `mrro` (total runoff), `ts` (land-surface temperature), and NOAA’s annual global mean CO₂ observations. To rebuild it, install `numpy`, `cftime`, and `numcodecs`, then run `python build_yangtze_context.py` with `yangtze.json` present.

The first map uses gray-blue cells for leaf area index and black circles for GPP. The first/last comparisons use 1850–1879 and 1986–2015. The reveal plots observed atmospheric CO₂ against modeled basin summer GPP for each overlapping year (1979–2015). GPP is gross photosynthesis, before respiration and other carbon losses. The paired CO₂ and air-temperature charts share a year marker across that observed period. The clickable cross-section encodes single-summer basin averages and shares its year with the wildlife record and 3D map. The detail line chart switches between non-overlapping three- and five-summer means; the final period uses the remaining years. The paired temperature chart uses a centered five-summer average. In the wildlife illustration, Baiji and Chinese paddlefish disappear after their last verified records in 2002 and 2003; this is a convention for the display. The 3D map uses independent local thresholds calculated over 1981–2010. Height encodes positive heat exceedance and the red spectrum encodes positive soil-water shortfall, capped visually at 8 kg/m². The default thresholds are the local 70th percentile of air temperature and 30th percentile of soil moisture.

The 2022 impacts are sourced separately in the chapter. They occur after the model record ends. A single historical land-only simulation does not isolate the contribution of CO₂ to the basin's greening or simulate land feedbacks on the prescribed weather.
