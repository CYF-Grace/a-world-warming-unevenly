# Part 3 · Yangtze River Basin

Team navigation already opens `part3/china/index.html`. The former `yangtze.html` URL forwards to this page. The future scenario comparison is in `part4/regions.html`.

Run these commands from the repository root. The build writes `part3/china/yangtze.json` beside the chapter.

```sh
python -m pip install numpy "xarray>=2025.3" gcsfs "zarr>=3,<4" cftime
python part4/build_json.py --only yangtze
python -m http.server 8000
```

Open http://localhost:8000/part3/china/. An existing `yangtze.json` from the basin-boundary version can also be placed beside `index.html`.

The Yangtze maps use fixed color scales for departures from each grid cell’s 1981–2010 summer average. The ranges are ±1 °C for air temperature and ±4 kg/m² for surface soil moisture. Carbon circle radii use a power scale with exponent 1.3 to emphasize differences in GPP. The trend cards show individual summers and a centered 15-year mean, with the first and last 30 years highlighted for comparison. The page reads the same `yangtze.json` schema as the previous basin-boundary version.

`yangtze-basin.geojson` 从世界银行 [Major River Basins of the World](https://datacatalog.worldbank.org/search/dataset/0041426/major-river-basins-of-the-world) 提取 `Yangtze`（`BASWC4_ID = 105`），以保拓扑简化（容差 0.045°）导出为 GeoJSON。原数据采用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。

