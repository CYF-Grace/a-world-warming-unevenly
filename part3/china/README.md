# Yangtze River Basin

Open `index.html` through the team site or a local HTTP server. The chapter uses the existing 1850–2015 CESM2 LS3MIP summer grid and two static JSON files:

- `yangtze.json` contains the existing per-cell and area-mean historical variables.
- `yangtze-context.json` adds `mrro` (total runoff), `ts` (land-surface temperature), and NOAA’s annual global mean CO₂ observations. To rebuild it, install `numpy`, `cftime`, and `numcodecs`, then run `python build_yangtze_context.py` with `yangtze.json` present.

The first map compares 1850–1879 with 1986–2015. Gray-blue cells show leaf area index and black circles show gross primary productivity. Both answers to the good-news/bad-news question reveal the atmospheric CO₂ and carbon-uptake trajectory.

Select a cross-section feature or a sentence in the causal chain to see the effect. The atmospheric CO₂, transpiration, temperature, soil moisture, and runoff trend views pair individual years with full non-overlapping five-year means. CO₂ is available in both the context plot and the cross-section detail. Each mean is placed in the middle of its group. A partial group is visible through its annual samples. The three outcome maps show heat, topsoil water deficit, or low runoff for the selected summer. They use local 1981–2010 cutoffs (temperature P60, soil moisture and runoff P40). Both color and column height show the same amount above or below the cutoff, capped for display at 1.5 °C, 8 kg/m², or 160 mm/JJA, respectively. Runoff is water leaving land cells and serves as a proxy for water supplied to rivers.

The wildlife markers show the Baiji survey with no detections in 2006, estimated paddlefish extinction during 2005–2010, and the documented Yangtze finless porpoise decline by 2012. The first two species appear in the cross-section through their last verified sighting, and the porpoise remains visible. The real-world cases and photos in the final section use separate sources. The heat photo loads from China News Service. The NASA Earth Observatory Landsat image and the Wikimedia Commons museum photograph are bundled. A single historical land-only simulation does not isolate the contribution of CO₂ to basin greening or represent land feedbacks on its prescribed weather.
