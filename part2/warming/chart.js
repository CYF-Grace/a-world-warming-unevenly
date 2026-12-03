const CO2_URL =
  "https://ourworldindata.org/grapher/annual-co2-emissions-per-country.csv?v=1&csvType=full&useColumnShortNames=false";

const TEMP_URL =
  "https://ourworldindata.org/grapher/annual-temperature-anomalies.csv?v=1&csvType=full&useColumnShortNames=false";

const COUNTRY_CODES = [
  "USA", "CHN", "DEU", "JPN",
  "GBR", "AUS", "NGA", "ZAF",
  "TJK", "KAZ", "NOR", "BTN"
];

const width = 1000;
const height = 520;

const margin = {
  top: 20,
  right: 130,
  bottom: 60,
  left: 180
};

const formatNumber = d3.format(",.0f");

function formatTemp(value) {
  return `${value >= 0 ? "+" : ""}${value.toFixed(2)}°C`;
}

function parseDataset(rawData) {
  const valueColumn = rawData.columns.find(
    c => !["Entity", "Code", "Year"].includes(c)
  );

  if (!valueColumn) {
    throw new Error("Missing data column");
  }

  return rawData
    .filter(d =>
      COUNTRY_CODES.includes(d.Code) &&
      d[valueColumn] !== ""
    )
    .map(d => ({
      code: d.Code,
      country: d.Entity,
      year: +d.Year,
      value: +d[valueColumn]
    }))
    .filter(d => Number.isFinite(d.value));
}

async function init() {
  const status = d3.select("#status");

  try {
    const [co2Raw, tempRaw] = await Promise.all([
      d3.csv(CO2_URL),
      d3.csv(TEMP_URL)
    ]);

    const co2Data = parseDataset(co2Raw);
    const tempData = parseDataset(tempRaw);

    const co2Lookup = new Map(
      co2Data.map(d => [`${d.code}-${d.year}`, d])
    );

    const tempLookup = new Map(
      tempData.map(d => [`${d.code}-${d.year}`, d])
    );

    // Use latest year available for all countries
    const years = [...new Set(
      co2Data.map(d => d.year)
    )].sort((a, b) => b - a);

    const year = years.find(y =>
      COUNTRY_CODES.every(code =>
        co2Lookup.has(`${code}-${y}`) &&
        tempLookup.has(`${code}-${y}`)
      )
    );

    if (year === undefined) {
      throw new Error("No complete common year found");
    }

    const data = COUNTRY_CODES.map(code => {
      const emissions = co2Lookup.get(`${code}-${year}`);
      const temperature = tempLookup.get(`${code}-${year}`);

      return {
        code,
        country: emissions.country,
        emissions: emissions.value / 1_000_000,
        temperature: temperature.value
      };
    });

    // Keep country order fixed in both views
    data.sort((a, b) => b.emissions - a.emissions);

    d3.select("#year-label").text(year);

    status.text(
      `Showing ${year} data for ${data.length} countries.`
    );

    // =====================================
    // CHART SETUP
    // =====================================

    const chart = d3.select("#chart");

    const svg = chart.append("svg")
      .attr("viewBox", `0 0 ${width} ${height}`);

    const tooltip = chart.select(".tooltip");

    const y = d3.scaleBand()
      .domain(data.map(d => d.code))
      .range([margin.top, height - margin.bottom])
      .padding(0.22);

    const xCO2 = d3.scaleLinear()
      .domain([
        0,
        d3.max(data, d => d.emissions) * 1.1
      ])
      .nice()
      .range([margin.left, width - margin.right]);

    // Keep a stable temperature scale for guessing.
    // Negative anomalies are allowed.
    const minTemp = d3.min(data, d => d.temperature);
    const maxTemp = d3.max(data, d => d.temperature);

    const tempMin = Math.min(
      -1,
      Math.floor((minTemp - 0.2) * 2) / 2
    );

    const tempMax = Math.max(
      3.5,
      Math.ceil((maxTemp + 0.2) * 2) / 2
    );

    const xTemp = d3.scaleLinear()
      .domain([tempMin, tempMax])
      .range([margin.left, width - margin.right]);

    const xAxis = svg.append("g")
      .attr("class", "axis")
      .attr(
        "transform",
        `translate(0, ${height - margin.bottom})`
      );

    svg.append("g")
      .attr("class", "axis")
      .attr("transform", `translate(${margin.left}, 0)`)
      .call(
        d3.axisLeft(y)
          .tickFormat(code =>
            data.find(d => d.code === code)?.country
          )
      );

    const zeroLine = svg.append("line")
      .attr("y1", margin.top)
      .attr("y2", height - margin.bottom)
      .attr("stroke", "#8195aa")
      .attr("stroke-dasharray", "4,4")
      .attr("opacity", 0);

    const barsGroup = svg.append("g");
    const guessGroup = svg.append("g");
    const labelsGroup = svg.append("g");

    const axisTitle = svg.append("text")
      .attr("x", width / 2)
      .attr("y", height - 20)
      .attr("text-anchor", "middle")
      .attr("fill", "#334155")
      .attr("font-size", 14);

    const bars = barsGroup
      .selectAll(".bar")
      .data(data, d => d.code)
      .join("rect")
      .attr("class", "bar")
      .attr("x", xCO2(0))
      .attr("y", d => y(d.code))
      .attr("width", 0)
      .attr("height", y.bandwidth())
      .attr("rx", 3);

    const labels = labelsGroup
      .selectAll(".value-label")
      .data(data, d => d.code)
      .join("text")
      .attr("class", "value-label")
      .attr("dominant-baseline", "middle")
      .attr("y", d => y(d.code) + y.bandwidth() / 2);

    // =====================================
    // PREDICTION STATE
    // =====================================

    let currentMode = "emissions";
    let replayTimer = null;
    let activeDrag = null;

    // Map from country code to predicted anomaly
    const predictions = new Map();

    const toggleButton = d3.select("#toggle-button");
    const replayButton = d3.select("#replay-button");
    const predictButton = d3.select("#predict-button");
    const revealButton = d3.select("#reveal-button");
    const predictionStatus = d3.select("#prediction-status");

    // =====================================
    // TOOLTIPS
    // =====================================

    function moveTooltip(event) {
      const bounds = chart.node().getBoundingClientRect();
      const tip = tooltip.node();

      let left = event.clientX - bounds.left + 12;
      let top = event.clientY - bounds.top + 12;

      left = Math.min(
        left,
        bounds.width - tip.offsetWidth - 8
      );

      top = Math.min(
        top,
        bounds.height - tip.offsetHeight - 8
      );

      tooltip
        .style("left", `${Math.max(8, left)}px`)
        .style("top", `${Math.max(8, top)}px`);
    }

    function showTooltip(event, d) {
      let description = `${d.country}\nYear: ${year}\n`;

      if (currentMode === "emissions") {
        description +=
          `CO₂ emissions: ${formatNumber(d.emissions)} million tonnes`;

      } else if (currentMode === "predict") {
        description += predictions.has(d.code)
          ? `Your estimate: ${formatTemp(predictions.get(d.code))}`
          : "Drag across this row to make a prediction";

      } else {
        description +=
          `Observed anomaly: ${formatTemp(d.temperature)}`;

        if (predictions.has(d.code)) {
          const guess = predictions.get(d.code);
          const error = Math.abs(guess - d.temperature);

          description +=
            `\nYour prediction: ${formatTemp(guess)}` +
            `\nDifference: ${error.toFixed(2)}°C`;
        }
      }

      tooltip
        .style("display", "block")
        .text(description);

      moveTooltip(event);
    }

    bars
      .on("mouseenter", showTooltip)
      .on("mousemove", moveTooltip)
      .on("mouseleave", () => {
        tooltip.style("display", "none");
      });

    // =====================================
    // PREDICTION BARS
    // =====================================

    function drawPredictions() {
      const guessData = data.filter(d =>
        predictions.has(d.code)
      );

      const predicting = currentMode === "predict";
      const visible = currentMode !== "emissions";

      guessGroup
        .style("display", visible ? null : "none")
        .selectAll(".guess-bar")
        .data(guessData, d => d.code)
        .join("rect")
        .attr("class", "guess-bar")
        .attr("x", d => {
          const guess = predictions.get(d.code);
          return Math.min(xTemp(0), xTemp(guess));
        })
        .attr("y", d => y(d.code))
        .attr("width", d => {
          const guess = predictions.get(d.code);
          return Math.abs(xTemp(guess) - xTemp(0));
        })
        .attr("height", y.bandwidth())
        .attr("rx", 3)
        .attr("fill", "#8057be")
        .attr("fill-opacity", predicting ? 0.4 : 0.08)
        .attr("stroke", "#8057be")
        .attr("stroke-width", 2)
        .attr(
          "stroke-dasharray",
          predicting ? null : "6,4"
        );
    }

    function updatePredictionStatus() {
      if (currentMode === "predict") {
        predictionStatus.text(
          `${predictions.size} of ${data.length} countries predicted`
        );

        revealButton.property(
          "disabled",
          predictions.size === 0
        );
      } else if (
        currentMode === "temperature" &&
        predictions.size > 0
      ) {
        predictionStatus.text(
          "Purple outlines = your predictions"
        );
      } else {
        predictionStatus.text("");
      }
    }

    function setPrediction(d, value) {
      const rounded = Math.round(
        Math.max(tempMin, Math.min(tempMax, value)) * 10
      ) / 10;

      predictions.set(d.code, rounded);

      drawPredictions();
      updatePredictionStatus();

      hitRows.attr("aria-valuenow", row =>
        predictions.get(row.code) ?? 0
      );
    }

    function drawFromPointer(event, d) {
      const [mouseX] = d3.pointer(event, svg.node());

      const boundedX = Math.max(
        margin.left,
        Math.min(width - margin.right, mouseX)
      );

      setPrediction(d, xTemp.invert(boundedX));
      showTooltip(event, d);
    }

    // Transparent interaction area for each row
    const hitRows = svg.append("g")
      .selectAll(".prediction-hit-row")
      .data(data, d => d.code)
      .join("rect")
      .attr("class", "prediction-hit-row")
      .attr("x", margin.left)
      .attr("y", d => y(d.code))
      .attr("width", width - margin.left - margin.right)
      .attr("height", y.bandwidth())
      .attr("fill", "transparent")
      .style("pointer-events", "none")
      .style("cursor", "crosshair")

      .on("pointerdown", function(event, d) {
        if (currentMode !== "predict") return;

        event.preventDefault();
        activeDrag = d.code;

        this.setPointerCapture(event.pointerId);
        drawFromPointer(event, d);
      })

      .on("pointermove", function(event, d) {
        if (currentMode !== "predict") return;

        if (activeDrag === d.code) {
          drawFromPointer(event, d);
        } else {
          showTooltip(event, d);
        }
      })

      .on("pointerup", function(event, d) {
        if (activeDrag === d.code) {
          drawFromPointer(event, d);
        }

        activeDrag = null;

        if (this.hasPointerCapture(event.pointerId)) {
          this.releasePointerCapture(event.pointerId);
        }
      })

      .on("pointercancel", () => {
        activeDrag = null;
      })

      .on("pointerleave", () => {
        if (activeDrag === null) {
          tooltip.style("display", "none");
        }
      })

      // Keyboard support: arrows adjust predictions
      .on("keydown", function(event, d) {
        if (currentMode !== "predict") return;

        if (!["ArrowLeft", "ArrowRight"].includes(event.key)) {
          return;
        }

        event.preventDefault();

        const current = predictions.get(d.code) ?? 0;
        const step = event.key === "ArrowRight" ? 0.1 : -0.1;

        setPrediction(d, current + step);
      });

    // =====================================
    // COLORS AND INSIGHTS
    // =====================================

    
    function getColor(d, mode) {
      // All countries use the same color for emissions
      if (mode === "emissions") {
        return "#519bd0";
      }

      // Temperature anomalies use warm/cool colors
      return d.temperature >= 0
        ? "#e5684a"
        : "#4ca6db";
    }

    function updateInsight(mode) {
      const insight = d3.select("#insight");

      if (mode === "emissions") {
        const highest = data[0];
        const lowest = data[data.length - 1];

        const ratio = highest.emissions /
          lowest.emissions;

        insight.text(
          `In ${year}, among these ${data.length} countries, ` +
          `${highest.country} emitted ${ratio.toFixed(1)} ` +
          `times as much CO₂ as ${lowest.country} ` +
          `in total annual emissions.`
        );

      } else if (mode === "predict") {
        insight.text(
          "Your turn: draw how much warmer or cooler " +
          `each country was in ${year} relative to its ` +
          "1991–2020 average. Click or drag across the " +
          "rows, then reveal the observed values."
        );

      } else {
        const highest = d3.greatest(
          data,
          d => d.temperature
        );

        let message =
          `In ${year}, ${highest.country} had the ` +
          `highest temperature anomaly among these countries: ` +
          `${formatTemp(highest.temperature)}. `;

        if (predictions.size > 0) {
          const attempted = data.filter(d =>
            predictions.has(d.code)
          );

          const meanError = d3.mean(attempted, d =>
            Math.abs(
              predictions.get(d.code) - d.temperature
            )
          );

          message +=
            `You predicted ${attempted.length} countries. ` +
            `Your average absolute difference was ` +
            `${meanError.toFixed(2)}°C. `;
        }

        message +=
          "Annual local temperature anomalies are " +
          "influenced by the global climate system " +
          "and regional variability, not simply a " +
          "country's own annual emissions.";

        insight.text(message);
      }
    }

    // =====================================
    // MAIN RENDERING FUNCTION
    // =====================================

    function render(mode, duration = 1000) {
      currentMode = mode;

      const emissionsMode = mode === "emissions";
      const predicting = mode === "predict";

      const x = emissionsMode ? xCO2 : xTemp;

      const value = emissionsMode
        ? d => d.emissions
        : d => d.temperature;

      tooltip.style("display", "none");

      // Interface state
      toggleButton
        .property("disabled", predicting)
        .text(
          emissionsMode
            ? "Show Temperature"
            : "Show CO₂ Emissions"
        );

      replayButton.property("disabled", predicting);

      revealButton
        .property("hidden", !predicting)
        .property(
          "disabled",
          predictions.size === 0
        );

      predictButton.text(
        predicting ? "Start Over" : "Predict Warming"
      );

      hitRows
        .style(
          "pointer-events",
          predicting ? "all" : "none"
        )
        .attr("tabindex", predicting ? 0 : null)
        .attr("role", predicting ? "slider" : null)
        .attr("aria-label", d =>
          `Predicted temperature anomaly for ${d.country}`
        )
        .attr("aria-valuemin", tempMin)
        .attr("aria-valuemax", tempMax)
        .attr("aria-valuenow", d =>
          predictions.get(d.code) ?? 0
        );

      d3.select("#metric-title").text(
        emissionsMode
          ? `Annual CO₂ Emissions — ${year}`
          : predicting
            ? `Predict Temperature Anomalies — ${year}`
            : `Observed Temperature Anomalies — ${year}`
      );

      d3.select("#metric-description").text(
        emissionsMode
          ? "Annual territorial CO₂ emissions (million tonnes)"
          : predicting
            ? "Drag each row to draw your estimated temperature anomaly (°C)."
            : "Annual temperature relative to the 1991–2020 average (°C)"
      );

      axisTitle.text(
        emissionsMode
          ? "Annual CO₂ emissions (million tonnes)"
          : "Temperature anomaly (°C)"
      );

      const t = svg.transition()
        .duration(duration)
        .ease(d3.easeCubicInOut);

      xAxis.transition(t)
        .call(
          d3.axisBottom(x)
            .ticks(7)
            .tickFormat(
              emissionsMode
                ? d => formatNumber(d)
                : d => `${d.toFixed(1)}°`
            )
        );

      zeroLine.transition(t)
        .attr("x1", x(0))
        .attr("x2", x(0))
        .attr("opacity", emissionsMode ? 0 : 1);

      // Hide observed temperature bars while guessing
      bars.transition(t)
        .attr("x", d =>
          predicting
            ? xTemp(0)
            : Math.min(x(0), x(value(d)))
        )
        .attr("width", d =>
          predicting
            ? 0
            : Math.abs(x(value(d)) - x(0))
        )
        .attr("fill", d => getColor(d, mode));

      labels
        .text(d =>
          predicting
            ? ""
            : emissionsMode
              ? formatNumber(d.emissions)
              : formatTemp(d.temperature)
        )
        .transition(t)
        .attr("x", d =>
          predicting
            ? xTemp(0)
            : x(value(d)) + (value(d) < 0 ? -8 : 8)
        )
        .attr("y", d =>
          y(d.code) + y.bandwidth() / 2
        )
        .attr("text-anchor", d =>
          value(d) < 0 ? "end" : "start"
        )
        .attr("opacity", predicting ? 0 : 1);

      drawPredictions();
      updatePredictionStatus();
      updateInsight(mode);
    }

    // =====================================
    // BUTTON CONTROLS
    // =====================================

    toggleButton.on("click", () => {
      clearTimeout(replayTimer);

      render(
        currentMode === "emissions"
          ? "temperature"
          : "emissions",
        1200
      );
    });

    predictButton.on("click", () => {
      clearTimeout(replayTimer);

      // Start a fresh prediction activity
      predictions.clear();
      activeDrag = null;

      render("predict", 500);
    });

    revealButton.on("click", () => {
      if (predictions.size === 0) return;

      clearTimeout(replayTimer);

      // Reveal actual bars, keeping guesses
      // visible as purple dashed outlines.
      render("temperature", 1400);
    });

    replayButton.on("click", () => {
      clearTimeout(replayTimer);

      predictions.clear();
      activeDrag = null;

      render("emissions", 500);

      replayTimer = setTimeout(() => {
        render("temperature", 1450);
      }, 850);
    });

    // Initial display
    render("emissions", 1100);

  } catch (error) {
    console.error(error);

    status.text(
      "Unable to load data: " + error.message
    );
  }
}

init();