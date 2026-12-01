# Part 4 · Global Climate Futures

把压缩包里的 `part3/` 和 `part4/` 合并到团队仓库根目录。Part 3 的世界地图和根目录总导航已有 `part3/china/index.html` 和 `part4/index.html` 两个入口。

在仓库根目录运行以下命令，生成网页数据并启动本地服务器。已有最新版本的网页 JSON 也可以直接放到下表列出的路径。

```sh
python -m pip install numpy "xarray>=2025.3" gcsfs "zarr>=3,<4" cftime
python part4/build_json.py --only climate yangtze
python -m http.server 8000
```

打开 http://localhost:8000/#part4 或 http://localhost:8000/#part3/china。也可直接打开 `/part4/` 或 `/part3/china/`。

| JSON | 数据源 | 内容 |
| --- | --- | --- |
| `part4/climate.json` | ScenarioMIP 原始 Zarr | 四个 SSP 情景的气温、表层土壤水与动态海平面。气温和土壤水为 48×72 格点，动态海平面为 45×90 格点。每项保存逐格年值、十年平均变化、与 SSP5-8.5 的差值和区域统计。各指标的共同基准为 SSP5-8.5 的 2015–2034 年均值。 |
| `part3/china/yangtze.json` | LS3MIP 原始 Zarr | 长江流域的逐格夏季气温、表层土壤水、GPP、降水、植物蒸腾（`Lmon__tran`）、LAI、可用的 NBP 和相对 1981–2010 基准的差值。 |
| `part4/carbon.json` | C4MIP 原始 Zarr | 两个 1pctCO2 实验与 esm-ssp585 的原网格年统计。各实验按可用性保存气温、CO₂、近地表土壤水、GPP、植被碳、土壤碳和 NBP。土壤水统一取中心约 4 cm 的单层质量含量，`esm-ssp585` 缺少该变量。 |

程序通过 Google Cloud Storage 的 `gs://cmip6/CMIP6/` 直接读取公开的原始 CMIP6 Zarr，只请求所需变量。按原始时间块读取，长江页先选择目标区域和夏季月份。实际传输粒度取决于源分块，覆盖全球的块仍需下载。每个 JSON 完成后立即保存。

可在仓库根目录运行 `python part4/build_json.py --only climate`、`--only yangtze` 或 `--only carbon` 单独构建。要把所选输出都写到另一个目录，传入 `--output-dir`。

格点数组按纬度行、经度列展平。缺失值为 `null`。月均按无闰日历的月长加权，降水和碳通量按时间积分。时间缺失按格点传播，全球图的空间聚合对有值的格点使用面积权重。C4MIP 以实验或情景为单位保存可用性。当前三个页面读取 `climate.json` 和 `yangtze.json`，`carbon.json` 可供独立分析。

三个地图层均用以零为中心、跨年份与情景固定的发散色阶。气温用蓝红，土壤水用棕绿，动态海平面用棕紫。图例端点以外的数值使用端点色，悬停保留原统计值。右侧杠铃图用灰色空心点表示 SSP5-8.5，彩色实心点表示当前情景。

动态海平面来自 CMIP6 的 `Omon__zos`，换算成厘米。完整的沿海相对海平面预测还需加入全球热膨胀、陆地冰融化和陆地升降等分量。

- `index.html` 是英文总体气候变化页。桌面滚动视图将世界地图、右侧情景说明、城市点群和城市趋势放在同一屏，年龄和年份保持一致。窄屏或较矮窗口可用四个 SSP 按钮切换。世界地图上的黑圈定位圣地亚哥。
- `cities.json` 保存 33 个城市的坐标和 Natural Earth [Populated Places](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-populated-places/) v5.1.2 的 `POP_MAX` 都会区人口估计。城市点的横坐标取当前情景、当前年份下最近的 CESM2 气温格点，面积对应固定人口估计。四条城市曲线读取同一个 `climate.json`，无需额外构建。
- `manila-sea-level.json` 随包提供，供总体气候页下方的沿海淹水卡使用。数据为 [IPCC AR6 Sea Level Projections v20210809](https://zenodo.org/records/6382554) 的马尼拉南港潮位站（PSMSL 145）中等置信度总相对海平面预测，含 2020–2100 年每十年的第 17、50、83 百分位。数据以 1995–2014 年为基准，原单位毫米已换算为厘米。授权为 CC BY 4.0，网页内含数据和方法引用。
- `los-angeles-wildfires.json` 保存 2018–2025 年 CAL FIRE 事件目录中涉及洛杉矶县且过火面积至少 500 英亩的 27 起记录，以及 [Copernicus ERA5-Land 经 Open-Meteo](https://open-meteo.com/en/docs/historical-weather-api) 提供的伯班克附近单格点逐日最高气温、日均相对湿度。日期以洛杉矶当地日历为准。地图圆面积对应整个事件报告的过火面积（包括跨县部分），县界来自美国人口普查局 2024 年 1:500,000 地图边界。页面随日期显示前后各 30 天的数据，遇档案边界则截短。
- `regions.html` 提供独立地区、年份和情景选择。
- 长江历史专题位于 `part3/china/`。

前端只依赖 D3。网页通过静态 HTTP 自动载入已生成的数据。

团队首页的 Part 4 说明当前写着 `Not added yet`。入口地址已经正确，更新团队首页说明时可使用 `Global climate futures`。
