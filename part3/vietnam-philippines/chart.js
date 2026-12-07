(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  const names = {vietnam: "Vietnam regional waters", philippines: "Philippines regional waters"};
  const bounds = {
    vietnam: {west: 103.5, east: 110.5, south: 7.5, north: 13.5},
    philippines: {west: 117.5, east: 125.5, south: 8.5, north: 19.5},
  };
  const W = 680, H = 510;
  const fmt = value => `${value > 0 ? "+" : ""}${Number(value).toFixed(2)} cm`;
  const state = {region: "vietnam", scenario: "ssp245", mode: "annual", year: 2015};
  let data, land, mapLimit, chartLimit, mapColors, playing = null;

  function stopPlayback() {
    if (playing !== null) clearInterval(playing);
    playing = null;
    $("play").textContent = "▶ Play years";
  }

  function selected() { return data.regions[state.region].scenarios[state.scenario]; }
  function displayedCellValue(cell) {
    return state.mode === "future"
      ? cell.future_change_cm
      : cell.annual_anomaly_cm[state.year - 2015];
  }
  function displayedRegionalValue() {
    const s = selected();
    return state.mode === "future"
      ? s.future_change_cm
      : s.annual_anomaly_cm[state.year - 2015];
  }

  function renderMap() {
    const svg = d3.select("#sea-map");
    svg.selectAll("*").remove();
    const b = bounds[state.region];
    const projection = d3.geoMercator()
      .fitExtent([[40, 25], [W - 25, H - 32]], {
        type: "MultiPoint",
        coordinates: [[b.west, b.south], [b.east, b.north]],
      });
    projection.clipExtent([[0, 0], [W, H]]);
    const path = d3.geoPath(projection);

    svg.append("rect").attr("width", W).attr("height", H).attr("fill", "#f0f7fa");
    const graticule = d3.geoGraticule()
      .extent([[b.west, b.south], [b.east, b.north]])
      .step([2, 2]);
    svg.append("path").datum(graticule()).attr("class", "graticule").attr("d", path);

    const cells = selected().cells;
    svg.append("g").selectAll("rect.coastal-cell")
      .data(cells, d => `${d.lat},${d.lon}`)
      .join("rect")
      .attr("class", "coastal-cell")
      .attr("x", d => projection([d.lon - .5, d.lat + .5])[0])
      .attr("y", d => projection([d.lon - .5, d.lat + .5])[1])
      .attr("width", d => projection([d.lon + .5, d.lat])[0] - projection([d.lon - .5, d.lat])[0])
      .attr("height", d => projection([d.lon, d.lat - .5])[1] - projection([d.lon, d.lat + .5])[1])
      .attr("fill", d => mapColors(displayedCellValue(d)))
      .attr("tabindex", 0)
      .attr("role", "img")
      .attr("aria-label", d => `${d.lat} degrees north, ${d.lon} degrees east, ${fmt(displayedCellValue(d))}`)
      .on("mouseenter focus click", (event, d) => {
        $("cell-detail").textContent =
          `Ocean cell at ${d.lat.toFixed(1)}°N, ${d.lon.toFixed(1)}°E: ${fmt(displayedCellValue(d))} relative to the 2015–2034 mean.`;
      })
      .append("title")
      .text(d => `${d.lat.toFixed(1)}°N, ${d.lon.toFixed(1)}°E\n${fmt(displayedCellValue(d))}`);

    if (land) {
      svg.append("path").datum(land).attr("class", "land").attr("d", path);
    }
    const [x0, y0] = projection([b.west, b.north]);
    const [x1, y1] = projection([b.east, b.south]);
    svg.append("rect").attr("class", "map-border")
      .attr("x", x0).attr("y", y0).attr("width", x1 - x0).attr("height", y1 - y0);
    svg.append("text").attr("class", "map-label")
      .attr("x", 45).attr("y", 18).text(names[state.region]);
    $("cell-detail").textContent =
      `Explore ${cells.length} ocean cells. Hover, focus or click a square to inspect its anomaly.`;
  }

  function renderTrend() {
    const svg = d3.select("#sea-trend");
    svg.selectAll("*").remove();
    const margin = {left: 68, right: 24, top: 18, bottom: 36};
    const width = 900, height = 270;
    const x = d3.scaleLinear().domain([2015, 2100]).range([margin.left, width - margin.right]);
    const y = d3.scaleLinear().domain([-chartLimit, chartLimit]).range([height - margin.bottom, margin.top]);
    const series = data.years.map((year, i) => ({year, value: selected().annual_anomaly_cm[i]}));

    svg.append("rect")
      .attr("x", x(2081)).attr("y", margin.top)
      .attr("width", x(2100) - x(2081))
      .attr("height", height - margin.top - margin.bottom)
      .attr("fill", "#eaf3f8");
    svg.append("g").attr("class", "grid")
      .attr("transform", `translate(${margin.left},0)`)
      .call(d3.axisLeft(y).ticks(5).tickSize(-(width - margin.left - margin.right)).tickFormat(""));
    svg.append("line").attr("class", "reference")
      .attr("x1", margin.left).attr("x2", width - margin.right)
      .attr("y1", y(0)).attr("y2", y(0));
    svg.append("path").datum(series).attr("class", "trend")
      .attr("d", d3.line().x(d => x(d.year)).y(d => y(d.value)));
    svg.append("g").attr("class", "axis")
      .attr("transform", `translate(0,${height - margin.bottom})`)
      .call(d3.axisBottom(x).ticks(8).tickFormat(d3.format("d")));
    svg.append("g").attr("class", "axis")
      .attr("transform", `translate(${margin.left},0)`)
      .call(d3.axisLeft(y).ticks(5).tickFormat(d => `${d} cm`));
    svg.append("text").attr("x", x(2081) + 5).attr("y", margin.top + 15)
      .attr("fill", "#456a81").attr("font-size", 11).text("2081–2100");
    if (state.mode === "annual") {
      const p = series[state.year - 2015];
      svg.append("circle").attr("cx", x(p.year)).attr("cy", y(p.value))
        .attr("r", 5).attr("fill", "#ba583b").attr("stroke", "white").attr("stroke-width", 1.5);
    }
  }

  function update() {
    $("region").value = state.region;
    $("scenario").value = state.scenario;
    $("year").value = state.year;
    $("year-label").textContent = String(state.year);
    $("year").disabled = state.mode !== "annual";
    $("play").disabled = state.mode !== "annual";
    $("future").setAttribute("aria-pressed", String(state.mode === "future"));
    $("annual").setAttribute("aria-pressed", String(state.mode === "annual"));
    $("regional-value").textContent = fmt(displayedRegionalValue());
    $("regional-caption").textContent =
      `${names[state.region]} · ${state.scenario.toUpperCase()} · ${state.mode === "future" ? "2081–2100 mean" : state.year} · relative to 2015–2034`;
    renderMap();
    renderTrend();
  }

  async function start() {
    if (typeof d3 === "undefined") throw Error("D3 did not load. Check ../../part4/d3.min.js.");
    data = await d3.json("./data.json");
    if (!data?.regions?.vietnam?.scenarios?.ssp245?.cells || !Array.isArray(data.years)) {
      throw Error("Invalid data.json format. Rerun the Python processing script.");
    }

    try { land = await d3.json("./land.geojson"); }
    catch (error) { console.warn("Coastline is unavailable; the grid will still render.", error); }

    const cellAbs = [];
    const lineAbs = [];
    for (const region of Object.values(data.regions)) {
      for (const scenario of Object.values(region.scenarios)) {
        lineAbs.push(...scenario.annual_anomaly_cm.map(Math.abs));
        for (const cell of scenario.cells) {
          cellAbs.push(Math.abs(cell.future_change_cm));
          cellAbs.push(...cell.annual_anomaly_cm.map(Math.abs));
        }
      }
    }
    mapLimit = Math.max(2, Math.ceil(d3.max(cellAbs) || 0));
    chartLimit = Math.max(1, Math.ceil((d3.max(lineAbs) || 0) * 2) / 2);
    mapColors = d3.scaleDiverging(
      [-mapLimit, 0, mapLimit],
      d3.interpolateRgbBasis(["#286b9a", "#f5f6f3", "#ba583b"])
    ).clamp(true);
    $("sea-legend-gradient").style.background = `linear-gradient(to right, ${mapColors(-mapLimit)}, ${mapColors(0)}, ${mapColors(mapLimit)})`;
    $("legend-min").textContent = `−${mapLimit} cm`;
    $("legend-max").textContent = `+${mapLimit} cm`;

    $("region").addEventListener("change", e => { stopPlayback(); state.region = e.target.value; update(); });
    $("scenario").addEventListener("change", e => { stopPlayback(); state.scenario = e.target.value; update(); });
    $("future").addEventListener("click", () => { stopPlayback(); state.mode = "future"; update(); });
    $("annual").addEventListener("click", () => { stopPlayback(); state.mode = "annual"; update(); });
    $("year").addEventListener("input", e => { stopPlayback(); state.mode = "annual"; state.year = +e.target.value; update(); });
    $("play").addEventListener("click", () => {
      if (playing !== null) { stopPlayback(); return; }
      state.mode = "annual";
      if (state.year >= 2100) state.year = 2015;
      update();
      $("play").textContent = "❚❚ Pause";
      playing = setInterval(() => {
        if (state.year >= 2100) { stopPlayback(); return; }
        state.year++;
        update();
      }, 240);
    });
    document.addEventListener("visibilitychange", () => { if (document.hidden) stopPlayback(); });
    $("status").hidden = true;
    $("explorer").hidden = false;
    update();
  }

  start().catch(error => {
    console.error("Coastal chapter:", error);
    $("status").className = "status-error";
    $("status").textContent = `Unable to load visualization: ${error.message}`;
  });
})();

(() => {
  const diagram = d3.select("#coast-process");
  const caption = d3.select("#coast-caption");
  const buttons = d3.selectAll("[data-coast-state]");

  const descriptions = {
    fresh:
      "Freshwater conditions help support rice farming. " +
      "Coastal fields depend on water and soil that are " +
      "sufficiently low in salinity.",

    saline:
      "Saltwater can move inland through rivers and canals, " +
      "or enter coastal fields during flooding. Increased " +
      "soil salinity can damage rice crops and reduce " +
      "access to freshwater."
  };

  function updateCoast(state) {
    const isSaline = state === "saline";

    diagram.classed("coast-saline", isSaline);

    caption.text(descriptions[state]);

    buttons.attr("aria-pressed", function () {
      return String(this.dataset.coastState === state);
    });
  }

  buttons.on("click", function () {
    updateCoast(this.dataset.coastState);
  });

  updateCoast("fresh");
})();
