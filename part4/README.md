# Part 4 · Global Climate Futures

从地区故事或首页进入时，先到独立的 `part4/age.html` 选择年龄，再到 `part4/outlook.html` 查看四条路径。预测从所选年份和最高排放路径起步，年份可手动改，滚动切换情景。

压缩包已包含网页所需的 JSON。在仓库根目录运行 `python -m http.server 8000` 即可预览。需要重建模型数据时再运行以下命令。

```sh
python -m pip install numpy "xarray>=2025.3" gcsfs "zarr>=3,<4" cftime numcodecs
python part4/build_json.py --only climate yangtze
python part4/build_wet_months.py
```

打开 `/part4/` 直接看全球展望，也可以打开 `/part3/china/index.html#part4` 检查地区故事如何接到全球展望。

| JSON | 数据源 | 内容 |
| --- | --- | --- |
| `part4/climate.json` | ScenarioMIP 原始 Zarr | 四个 SSP 情景的气温、表层土壤水与动态海平面。气温和土壤水为 48×72 格点，动态海平面为 45×90 格点。每项保存逐格年值、十年平均变化、与 SSP5-8.5 的差值和区域统计。各指标的共同基准为 SSP5-8.5 的 2015–2034 年均值。 |
| `part4/wet-months.json` | ScenarioMIP `Amon/pr` 原始 Zarr | 四个情景、2015–2100 年的最湿月降水强度、超出阈值的陆地面积占比和地图格点。 |
| `part3/china/yangtze.json` | LS3MIP 原始 Zarr | 长江流域的逐格夏季气温、表层土壤水、GPP、降水、植物蒸腾（`Lmon__tran`）、LAI、可用的 NBP 和相对 1981–2010 基准的差值。 |
| `part4/carbon.json` | C4MIP 原始 Zarr | 两个 1pctCO2 实验与 esm-ssp585 的原网格年统计。各实验按可用性保存气温、CO₂、近地表土壤水、GPP、植被碳、土壤碳和 NBP。土壤水统一取中心约 4 cm 的单层质量含量，`esm-ssp585` 缺少该变量。 |

程序通过 Google Cloud Storage 的 `gs://cmip6/CMIP6/` 直接读取公开的原始 CMIP6 Zarr，只请求所需变量。按原始时间块读取，长江页先选择目标区域和夏季月份。实际传输粒度取决于源分块，覆盖全球的块仍需下载。每个 JSON 完成后立即保存。

可在仓库根目录运行 `python part4/build_json.py --only climate`、`--only yangtze` 或 `--only carbon` 单独构建。要把所选输出都写到另一个目录，传入 `--output-dir`。

格点数组按纬度行、经度列展平。缺失值为 `null`。月均按无闰日历的月长加权，降水和碳通量按时间积分。时间缺失按格点传播，全球图的空间聚合对有值的格点使用面积权重。C4MIP 以实验或情景为单位保存可用性。当前三个页面读取 `climate.json` 和 `yangtze.json`，`carbon.json` 可供独立分析。

三个地图层均用以零为中心、跨年份与情景固定的发散色阶。气温用蓝红，土壤水用棕绿，动态海平面用棕紫。图例端点以外的数值使用端点色，悬停保留原统计值。右侧杠铃图用灰色空心点表示 SSP5-8.5，彩色实心点表示当前情景。

动态海平面来自 CMIP6 的 `Omon__zos`，换算成厘米。完整的沿海相对海平面预测还需加入全球热膨胀、陆地冰融化和陆地升降等分量。

<<<<<<< HEAD
- `index.html` 转到独立的年龄选择页 `age.html`。确认后进入 `outlook.html`。下方地区对比拥有独立的情景和年份控件。结尾也可以单独打开 `ending.html`。
=======
- `age.html` 选择出生年份和年龄，确认后跳到 `index.html` 或进入时所在地区页的全球展望。滚动切换四种情景，拖动年份滑条会同步更新年龄、地图和城市图。
>>>>>>> parent of 6cb8f87 (choose_age)
- `cities.json` 保存 33 个城市的坐标和 Natural Earth [Populated Places](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-populated-places/) v5.1.2 的 `POP_MAX` 都会区人口估计。点的横坐标取最近的 CESM2 气温格点，面积对应固定人口估计。
- `manila-sea-level.json` 和 `san-diego-sea-level.json` 为 [IPCC AR6 Sea Level Projections v20210809](https://zenodo.org/records/6382554) 的两处相对海平面预测。数据为 2020–2100 年每十年的第 17、50、83 百分位，以 1995–2014 年为基准，单位厘米，跨十年插值。黑色虚线在中值达到 +30 cm 时标记潮位站附近位置。这个基准用于对比，实际淹没范围需要单独的海岸模型。
- `wet-months.json` 比较南亚、东亚、东南亚和美国东部。降水从月均通量转换为月累计量，网格以 2×2 原生格点按陆地面积聚合。保留陆地比例至少 50%、基期最湿月平均至少 60 mm 的格点。取每年最湿月，再取选中年份前四年和后五年共十年的平均，序列端点缩短。超过同一格点 SSP5-8.5 2015–2034 基准至少 15% 的地方以黑虚线描边。打开地图上的区域，可以对比四种情景的达标陆地占比和选中窗口的平均最湿月降水。统计的是月尺度降水，洪水和单日暴雨需要额外数据。
- 原洛杉矶山火记录保留在数据包中。它只有历史观测，这版只在地图上展示具备四种情景预测的影响。
- `regions.html` 提供独立地区、年份和情景选择。
- 长江历史专题位于 `part3/china/`。

前端只依赖 D3。网页通过静态 HTTP 自动载入已生成的数据。

团队首页的 Part 4 说明当前写着 `Not added yet`。入口地址已经正确，更新团队首页说明时可使用 `Global climate futures`。
