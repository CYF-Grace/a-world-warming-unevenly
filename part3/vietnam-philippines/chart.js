
(() => {
  "use strict";

  const $ = id => document.getElementById(id);

  const names = {
    vietnam: "Southern Vietnam coastal waters",
    philippines: "Selected Philippine coastal waters"
  };

  const scenarioKeys = [
    "ssp126", "ssp245", "ssp370", "ssp585"
  ];

  const state = {
    region: "vietnam",
    scenario: "ssp245",
    mode: "annual",
    year: 2015
  };

  let seaData;
  let co2Data;

  let seaLimit;
  let co2Domain;

  let playing = null;

  const formatSea = value =>
    `${value > 0 ? "+" : ""}${value.toFixed(2)} cm`;

  // -----------------------------------------
  // SELECTED DATA
  // -----------------------------------------

  function selectedSea() {
    return seaData.regions[state.region]
      .scenarios[state.scenario];
  }

  function displayedSeaValue() {
    const values = selectedSea();

    if (state.mode === "future") {
      return values.future_change_cm;
    }

    return values.annual_anomaly_cm[
      state.year - 2015
    ];
  }

  // -----------------------------------------
  // PLAYBACK
  // -----------------------------------------

  function stopPlayback() {
    if (playing !== null) {
      clearInterval(playing);
      playing = null;
    }

    $("play").textContent = "▶ Play years";
  }

  // -----------------------------------------
  // GENERIC D3 LINE CHART
  // -----------------------------------------

  function renderChart(type) {
    const isSea = type === "sea";

    const svg = d3.select(
      isSea ? "#sea-trend" : "#co2-trend"
    );

    svg.selectAll("*").remove();

    const width = isSea ? 620 : 900;
    const height = isSea ? 310 : 285;

    svg.attr(
      "viewBox",
      `0 0 ${width} ${height}`
    );

    const margin = {
      left: isSea ? 76 : 80,
      right: 22,
      top: 24,
      bottom: 44
    };

    const color = isSea
      ? "#3479b3"
      : "#c56e23";

    // Regional sea-level time series
    const seaSeries = isSea
      ? seaData.years.map((year, index) => ({
          year,
          value: selectedSea()
            .annual_anomaly_cm[index]
        }))
      : null;

    // Global CO2 concentration time series
    const co2Series = !isSea
      ? co2Data.scenarios[state.scenario]
      : null;

    const series = isSea
      ? seaSeries
      : co2Series;

    // Shared x scale
    const x = d3.scaleLinear()
      .domain([2015, 2100])
      .range([
        margin.left,
        width - margin.right
      ]);

    // Independent y scales
    const y = d3.scaleLinear()
      .domain(
        isSea
          ? [-seaLimit, seaLimit]
          : co2Domain
      )
      .range([
        height - margin.bottom,
        margin.top
      ]);

    const plotWidth =
      width - margin.left - margin.right;

    const plotHeight =
      height - margin.top - margin.bottom;

    // ---------------------------------------
    // Late-century period highlight
    // ---------------------------------------

    if (state.mode === "future") {
      svg.append("rect")
        .attr("x", x(2081))
        .attr("y", margin.top)
        .attr("width", x(2100) - x(2081))
        .attr("height", plotHeight)
        .attr("fill", "#eaf3f8");
    }

    // ---------------------------------------
    // Gridlines
    // ---------------------------------------

    svg.append("g")
      .attr("class", "grid")
      .attr(
        "transform",
        `translate(${margin.left},0)`
      )
      .call(
        d3.axisLeft(y)
          .ticks(5)
          .tickSize(-plotWidth)
          .tickFormat("")
      );

    // ---------------------------------------
    // Zero reference for sea-level anomaly
    // ---------------------------------------

    if (isSea) {
      svg.append("line")
        .attr("class", "reference")
        .attr("x1", margin.left)
        .attr("x2", width - margin.right)
        .attr("y1", y(0))
        .attr("y2", y(0));
    }

    // ---------------------------------------
    // Main line
    // ---------------------------------------

    const line = d3.line()
      .defined(d =>
        Number.isFinite(d.value)
      )
      .x(d => x(d.year))
      .y(d => y(d.value));

    svg.append("path")
      .datum(series)
      .attr("fill", "none")
      .attr("stroke", color)
      .attr("stroke-width", 2.7)
      .attr("stroke-linejoin", "round")
      .attr("stroke-linecap", "round")
      .attr("d", line);

    // ---------------------------------------
    // Horizontal axis: year
    // ---------------------------------------

    svg.append("g")
      .attr("class", "axis")
      .attr(
        "transform",
        `translate(0,${height - margin.bottom})`
      )
      .call(
        d3.axisBottom(x)
          .ticks(isSea ? 5 : 8)
          .tickFormat(d3.format("d"))
      );

    // ---------------------------------------
    // Vertical axis
    // ---------------------------------------

    svg.append("g")
      .attr("class", "axis")
      .attr(
        "transform",
        `translate(${margin.left},0)`
      )
      .call(
        d3.axisLeft(y)
          .ticks(5)
          .tickFormat(value =>
            isSea
              ? `${value} cm`
              : `${d3.format(",.0f")(value)} ppm`
          )
      );

    // ---------------------------------------
    // Units label above chart
    // ---------------------------------------

    svg.append("text")
      .attr("x", margin.left)
      .attr("y", 15)
      .attr("font-size", 12)
      .attr("font-weight", 600)
      .attr("fill", color)
      .text(
        isSea
          ? "Dynamic sea-level anomaly (cm)"
          : "Atmospheric CO₂ concentration (ppm)"
      );

    // ---------------------------------------
    // Future period annotation
    // ---------------------------------------

    if (state.mode === "future") {
      svg.append("text")
        .attr("x", x(2081) + 4)
        .attr("y", margin.top + 16)
        .attr("font-size", 10)
        .attr("fill", "#456a81")
        .text("2081–2100");
    }

    // ---------------------------------------
    // Selected year indicator
    // ---------------------------------------

    if (state.mode === "annual") {
      const point = series.find(
        d => d.year === state.year
      );

      if (point && Number.isFinite(point.value)) {

        // Vertical year marker
        svg.append("line")
          .attr("x1", x(point.year))
          .attr("x2", x(point.year))
          .attr("y1", margin.top)
          .attr("y2", height - margin.bottom)
          .attr("stroke", color)
          .attr("stroke-dasharray", "4 4")
          .attr("opacity", 0.35);

        // Point on the actual line
        svg.append("circle")
          .attr("cx", x(point.year))
          .attr("cy", y(point.value))
          .attr("r", 5)
          .attr("fill", color)
          .attr("stroke", "white")
          .attr("stroke-width", 1.5)
          .append("title")
          .text(
            `${point.year}: ` +
            `${point.value.toFixed(2)} ` +
            (isSea ? "cm" : "ppm")
          );
      }
    }
  }

  // -----------------------------------------
  // UPDATE BOTH CHARTS AND CONTROLS
  // -----------------------------------------

  function update() {
    $("region").value = state.region;
    $("scenario").value = state.scenario;

    $("year").value = state.year;
    $("year-label").textContent =
      String(state.year);

    const annual = state.mode === "annual";

    $("year").disabled = !annual;
    $("play").disabled = !annual;

    $("annual").setAttribute(
      "aria-pressed",
      String(annual)
    );

    $("future").setAttribute(
      "aria-pressed",
      String(!annual)
    );

    // Regional sea-level summary
    $("regional-value").textContent =
      formatSea(displayedSeaValue());

    $("regional-caption").textContent =
      `${names[state.region]} · ` +
      `${state.scenario.toUpperCase()} · ` +
      (annual
        ? state.year
        : "2081–2100 mean") +
      " · relative to 2015–2034";

    // Render the two independent charts
    renderChart("co2");
    renderChart("sea");
  }

  // -----------------------------------------
  // LOAD DATA AND INITIALIZE CONTROLS
  // -----------------------------------------

  async function initializeCharts() {
    if (typeof d3 === "undefined") {
      throw new Error("D3 did not load.");
    }

    const [sea, concentration] = await Promise.all([
      d3.json("./data.json"),
      d3.json("./co2_concentration.json")
    ]);

    seaData = sea;
    co2Data = concentration;

    // Validate sea-level data
    if (
      !Array.isArray(seaData?.years) ||
      !seaData?.regions?.vietnam?.scenarios?.ssp245
        ?.annual_anomaly_cm
    ) {
      throw new Error(
        "Invalid sea-level data.json."
      );
    }

    // Validate concentration data
    if (
      !co2Data?.scenarios ||
      !scenarioKeys.every(key =>
        Array.isArray(co2Data.scenarios[key]) &&
        co2Data.scenarios[key].length > 0
      )
    ) {
      throw new Error(
        "Invalid co2_concentration.json."
      );
    }

    // ---------------------------------------
    // Fixed sea-level scale
    // ---------------------------------------

    const allSeaValues = Object.values(
      seaData.regions
    ).flatMap(region =>
      Object.values(region.scenarios)
        .flatMap(s => s.annual_anomaly_cm)
    );

    const maxSeaAbs = d3.max(
      allSeaValues,
      value => Math.abs(value)
    );

    seaLimit = Math.max(
      1,
      Math.ceil(maxSeaAbs * 2) / 2
    );

    // ---------------------------------------
    // Fixed CO2 concentration scale
    // ---------------------------------------

    const allCo2Values = Object.values(
      co2Data.scenarios
    ).flatMap(series =>
      series.map(d => d.value)
    );

    co2Domain = [
      Math.floor(d3.min(allCo2Values) / 50) * 50,
      Math.ceil(d3.max(allCo2Values) / 50) * 50
    ];

    // ---------------------------------------
    // Region selector
    // ---------------------------------------

    $("region").addEventListener("change", e => {
      stopPlayback();
      state.region = e.target.value;
      update();
    });

    // ---------------------------------------
    // Scenario selector
    // ---------------------------------------

    $("scenario").addEventListener("change", e => {
      stopPlayback();
      state.scenario = e.target.value;
      update();
    });

    // ---------------------------------------
    // Single-year mode
    // ---------------------------------------

    $("annual").addEventListener("click", () => {
      stopPlayback();
      state.mode = "annual";
      update();
    });

    // ---------------------------------------
    // Late-century average mode
    // ---------------------------------------

    $("future").addEventListener("click", () => {
      stopPlayback();
      state.mode = "future";
      update();
    });

    // ---------------------------------------
    // Year slider
    // ---------------------------------------

    $("year").addEventListener("input", e => {
      stopPlayback();

      state.mode = "annual";
      state.year = Number(e.target.value);

      update();
    });

    // ---------------------------------------
    // Play/Pause
    // ---------------------------------------

    $("play").addEventListener("click", () => {
      if (playing !== null) {
        stopPlayback();
        return;
      }

      state.mode = "annual";

      if (state.year >= 2100) {
        state.year = 2015;
      }

      update();

      $("play").textContent = "❚❚ Pause";

      playing = setInterval(() => {
        if (state.year >= 2100) {
          stopPlayback();
          return;
        }

        state.year++;
        update();
      }, 240);
    });

    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden) {
          stopPlayback();
        }
      }
    );

    // Display loaded charts
    $("status").hidden = true;
    $("explorer").hidden = false;

    update();
  }

  // -----------------------------------------
  // SALTWATER INTRUSION ILLUSTRATION
  // -----------------------------------------

  function initializeCoast() {
    const diagram = d3.select("#coast-process");

    const sea = diagram.select("#sea-water");

    const caption = d3.select("#coast-caption");

    const buttons = d3.selectAll(
      "[data-coast-state]"
    );

    // Original sea height
    const freshSea =
      "M0 146 Q150 138 300 146 L352 170 V270 H0 Z";

    // Raised sea height
    const salineSea =
      "M0 121 Q150 113 300 121 L352 145 V270 H0 Z";

    const descriptions = {
      fresh:
        "Freshwater conditions help support rice farming. " +
        "Coastal fields depend on water and soil that are " +
        "sufficiently low in salinity.",

      saline:
        "Higher coastal water levels can make it easier " +
        "for saltwater to move inland through rivers and " +
        "canals. Saline soil can damage rice crops and " +
        "reduce freshwater availability."
    };

    function updateCoast(mode, immediate = false) {
      const isSaline = mode === "saline";

      // Existing CSS controls canal and soil changes
      diagram.classed(
        "coast-saline",
        isSaline
      );

      // Animate the sea surface
      sea.interrupt();

      const target = isSaline
        ? salineSea
        : freshSea;

      if (immediate) {
        sea.attr("d", target);
      } else {
        const reducedMotion = window.matchMedia(
          "(prefers-reduced-motion: reduce)"
        ).matches;

        sea.transition()
          .duration(reducedMotion ? 0 : 900)
          .ease(d3.easeCubicInOut)
          .attr("d", target);
      }

      // Update caption
      caption.text(descriptions[mode]);

      // Update active button
      buttons.attr(
        "aria-pressed",
        function() {
          return String(
            this.dataset.coastState === mode
          );
        }
      );
    }

    buttons.on("click", function() {
      updateCoast(this.dataset.coastState);
    });

    // Initial state
    updateCoast("fresh", true);
  }

  // -----------------------------------------
  // START
  // -----------------------------------------

  initializeCoast();

  initializeCharts().catch(error => {
    console.error("Coastal chapter:", error);

    $("status").className = "status-error";
    $("status").textContent =
      `Unable to load visualization: ${error.message}`;
  });

})();