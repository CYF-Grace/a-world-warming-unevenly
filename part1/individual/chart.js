
// ==========================================
// DATA CONFIGURATION
// ==========================================

// SEI Emissions Inequality Dashboard, 2022.
// Population ranked from lowest to highest income.
//
// Bottom 50%: 8% of CO2 emissions
// Middle 40%: 43% of CO2 emissions
// Top 10%: 49% of CO2 emissions
// Top 1%: 16.8% of CO2 emissions
//
// Intermediate points use linear interpolation.


const groups = [
  {
    id: "bottom",
    label: "Lowest-income 50%",
    pop: 50,
    share: 8,
    lo: 0,
    hi: 50,
    color: "#79B8D9"
  },
  {
    id: "middle",
    label: "Middle-income 40%",
    pop: 40,
    share: 43,
    lo: 50,
    hi: 90,
    color: "#9D84D5"
  },
  {
    id: "next9",
    label: "Next-highest 9%",
    pop: 9,
    share: 32.2,
    lo: 90,
    hi: 99,
    color: "#ED8D66"
  },
  {
    id: "top1",
    label: "Highest-income 1%",
    pop: 1,
    share: 16.8,
    lo: 99,
    hi: 100,
    color: "#C65345"
  }
];

// Cumulative population and emissions shares
let anchors = [
  { p: 0, e: 0 },
  { p: 50, e: 8 },
  { p: 90, e: 51 },
  { p: 99, e: 83.2 },
  { p: 100, e: 100 }
];

const highlights = Object.fromEntries(
  groups.map(d => [
    d.id,
    {
      lo: d.lo,
      hi: d.hi,
      color: d.color,
      label: d.label
    }
  ])
);

let selected = "bottom";
let activeHighlight = null;

const fmt = d3.format(".1f");
const percent = v => `${fmt(v)}%`;

// ==========================================
// HELPER FUNCTIONS
// ==========================================

// Get cumulative emissions share for a given
// cumulative population percentage.

function cumulativeShare(p) {
  const clamped = Math.max(0, Math.min(100, p));

  for (let i = 1; i < anchors.length; i++) {
    const a = anchors[i - 1];
    const b = anchors[i];

    if (clamped <= b.p) {
      return a.e +
        (clamped - a.p) *
        (b.e - a.e) /
        (b.p - a.p);
    }
  }

  return 100;
}

// Get curve points between two population values
function segment(lo, hi) {
  return [
    { p: lo, e: cumulativeShare(lo) },
    ...anchors.filter(a => a.p > lo && a.p < hi),
    { p: hi, e: cumulativeShare(hi) }
  ];
}

// ==========================================
// VISUALIZATION 1: DONUT CHART
// ==========================================

const donutSvg = d3.select("#donut");

const donutLayer = donutSvg.append("g")
  .attr("transform", "translate(180,145)");

const pie = d3.pie()
  .sort(null)
  .value(d => d.share);

const arc = d3.arc()
  .innerRadius(75)
  .outerRadius(112);

// Create pie slices
const arcs = donutLayer
  .selectAll("path.slice")
  .data(pie(groups), d => d.data.id)
  .join("path")
  .attr("class", "slice")
  .attr("fill", d => d.data.color)
  .attr("stroke", "white")
  .attr("stroke-width", 3)
  .style("cursor", "pointer")
  .on("click", (event, d) => {
    chooseGroup(d.data.id);
  })
  .on("mouseenter", (event, d) => {
    chooseGroup(d.data.id);
  });

// Text inside donut chart
const centerBig = donutLayer.append("text")
  .attr("text-anchor", "middle")
  .attr("y", -2)
  .style("font-size", "36px")
  .style("font-weight", 800)
  .style("fill", "#23364c");

const centerSmall = donutLayer.append("text")
  .attr("text-anchor", "middle")
  .attr("y", 23)
  .style("font-size", "12px")
  .style("fill", "#687b90");

// ==========================================
// DONUT LEGEND
// ==========================================

const legendData = groups;

const legend = d3.select("#legend")
  .selectAll("button")
  .data(legendData)
  .join("button")
  .attr("type", "button")
  .attr("class", "legend-button")
  .html(d => `
    <span class="legend-left">
      <span
        class="swatch"
        style="background:${d.color}"
      ></span>
      ${d.label}
    </span>
    <strong>${percent(d.share)}</strong>
  `)
  .on("click", (event, d) => {
    chooseGroup(d.id);
  });


function updateComparisonBars() {
  const comparisons = [
    {
      selector: "#population-stacked",
      getValue: d => d.pop,
      description: "population"
    },
    {
      selector: "#emissions-stacked",
      getValue: d => d.share,
      description: "CO₂ emissions"
    }
  ];

  comparisons.forEach(config => {
    d3.select(config.selector)
      .selectAll(".comparison-segment")
      .data(groups, d => d.id)
      .join("button")
      .attr("type", "button")
      .attr("class", "comparison-segment")
      .style("width", d =>
        `${config.getValue(d)}%`
      )
      .style("background-color", d => d.color)
      .attr("title", d =>
        `${d.label}: ${percent(config.getValue(d))} ` +
        `of global ${config.description}`
      )
      .attr("aria-label", d =>
        `${d.label}: ${percent(config.getValue(d))} ` +
        `of global ${config.description}`
      )
      .on("click", (event, d) => {
        chooseGroup(d.id);
      });
  });
}

// ==========================================
// VISUALIZATION 2: CUMULATIVE CURVE
// ==========================================

const svg = d3.select("#curve");

const W = 740;
const H = 435;

const margin = {
  top: 25,
  right: 35,
  bottom: 68,
  left: 70
};

// X-axis: cumulative population (%)
const x = d3.scaleLinear()
  .domain([0, 100])
  .range([
    margin.left,
    W - margin.right
  ]);

// Y-axis: cumulative CO2 emissions (%)
const y = d3.scaleLinear()
  .domain([0, 100])
  .range([
    H - margin.bottom,
    margin.top
  ]);

const chart = svg.append("g");

// ==========================================
// GRIDLINES
// ==========================================

// Horizontal gridlines
chart.append("g")
  .selectAll("line.horizontal")
  .data(d3.range(0, 101, 20))
  .join("line")
  .attr("x1", x(0))
  .attr("x2", x(100))
  .attr("y1", d => y(d))
  .attr("y2", d => y(d))
  .attr("stroke", "#e7edf4");

// Vertical gridlines
chart.append("g")
  .selectAll("line.vertical")
  .data(d3.range(0, 101, 20))
  .join("line")
  .attr("x1", d => x(d))
  .attr("x2", d => x(d))
  .attr("y1", y(0))
  .attr("y2", y(100))
  .attr("stroke", "#edf1f6");

// ==========================================
// AXES
// ==========================================

// X-axis
svg.append("g")
  .attr("class", "axis")
  .attr("transform", `translate(0,${y(0)})`)
  .call(
    d3.axisBottom(x)
      .tickValues([0, 20, 40, 50, 60, 80, 90, 100])
      .tickFormat(d => `${d}%`)
  );

// Y-axis
svg.append("g")
  .attr("class", "axis")
  .attr("transform", `translate(${x(0)},0)`)
  .call(
    d3.axisLeft(y)
      .ticks(5)
      .tickFormat(d => `${d}%`)
  );

// X-axis label
svg.append("text")
  .attr("class", "axis-label")
  .attr("x", (x(0) + x(100)) / 2)
  .attr("y", H - 14)
  .attr("text-anchor", "middle")
  .text("Cumulative population, ranked by income");

// Y-axis label
svg.append("text")
  .attr("class", "axis-label")
  .attr(
    "transform",
    `translate(18,${(y(0) + y(100)) / 2}) rotate(-90)`
  )
  .attr("text-anchor", "middle")
  .text("Cumulative share of global CO₂ emissions");

// ==========================================
// PERFECT EQUALITY LINE
// ==========================================

svg.append("line")
  .attr("x1", x(0))
  .attr("y1", y(0))
  .attr("x2", x(100))
  .attr("y2", y(100))
  .attr("stroke", "#8797ab")
  .attr("stroke-width", 2)
  .attr("stroke-dasharray", "6,6");

svg.append("text")
  .attr("x", x(30))
  .attr("y", y(41))
  .attr("fill", "#64748b")
  .attr("font-size", 12)
  .attr("font-weight", 600)
  .attr("stroke", "white")
  .attr("stroke-width", 4)
  .attr("paint-order", "stroke")
  .text("Equal shares");


// ==========================================
// SHADED INEQUALITY AREA
// ==========================================

// The shaded region lies between:
// 1. The perfect equality diagonal
// 2. The actual group-level concentration curve

const area = d3.area()
  .x(d => x(d.p))
  .y0(d => y(d.e))
  .y1(d => y(d.p));

const gap = svg.append("path")
  .datum(anchors)
  .attr("d", area)
  .attr("fill", "#c2afe9")
  .attr("opacity", 0);

// ==========================================
// CONCENTRATION CURVE
// ==========================================

const line = d3.line()
  .x(d => x(d.p))
  .y(d => y(d.e));

const curve = svg.append("path")
  .datum(anchors)
  .attr("d", line)
  .attr("fill", "none")
  .attr("stroke", "#B77900")
  .attr("stroke-width", 3.8)
  .attr("stroke-linejoin", "round");

// Segment highlight
const highlight = svg.append("path")
  .attr("fill", "none")
  .attr("stroke-width", 8)
  .attr("stroke-linecap", "round")
  .attr("opacity", 0.65)
  .attr("pointer-events", "none");

curve.raise();

// Display observed group boundary points
svg.append("g")
  .selectAll("circle.anchor")
  .data(anchors.slice(1, -1))
  .join("circle")
  .attr("class", "anchor")
  .attr("cx", d => x(d.p))
  .attr("cy", d => y(d.e))
  .attr("r", 4.5)
  .attr("fill", "#8057be")
  .attr("stroke", "white")
  .attr("stroke-width", 2);

// ==========================================
// INTERACTIVE GUIDE LINES
// ==========================================

const guide = svg.append("g")
  .attr("pointer-events", "none");

const vGuide = guide.append("line")
  .attr("y2", y(0))
  .attr("stroke", "#8057be")
  .attr("stroke-dasharray", "3,4");

const hGuide = guide.append("line")
  .attr("x1", x(0))
  .attr("stroke", "#8057be")
  .attr("stroke-dasharray", "3,4");

const marker = guide.append("circle")
  .attr("r", 7)
  .attr("fill", "#B77900")
  .attr("stroke", "white")
  .attr("stroke-width", 2.5);

const markerText = guide.append("text")
  .attr("font-size", 13)
  .attr("font-weight", 750)
  .attr("fill", "#B77900");

// ==========================================
// INTERACTIVE HOVER AREA
// ==========================================

svg.append("rect")
  .attr("class", "curve-target")
  .attr("x", x(0))
  .attr("y", y(100))
  .attr("width", x(100) - x(0))
  .attr("height", y(0) - y(100))
  .attr("fill", "transparent")
  .on("pointermove", function(event) {
    const [mx] = d3.pointer(event, svg.node());

    const population = Math.round(
      Math.max(
        0,
        Math.min(100, x.invert(mx))
      )
    );

    setPopulation(population);
  });

// ==========================================
// SLIDER INTERACTION
// ==========================================

const slider = d3.select("#population-slider")
  .on("input", function() {
    setPopulation(+this.value);
  });

function setPopulation(p, syncGroup = true) {
  const emission = cumulativeShare(p);
  const opposite = 100 - emission;

  slider.property("value", p);

  d3.select("#selection-label")
    .text(`Lowest-income ${p}% of people`);

  d3.select("#readout")
    .html(
      `The lowest-income <b>${p}%</b> account for ` +
      `approximately <b>${percent(emission)}</b> ` +
      `of emissions. ` +
      `The highest-income <b>${100 - p}%</b> ` +
      `account for approximately ` +
      `<b>${percent(opposite)}</b>.`
    );

  // Update vertical guide
  vGuide
    .attr("x1", x(p))
    .attr("x2", x(p))
    .attr("y1", y(emission));

  // Update horizontal guide
  hGuide
    .attr("x2", x(p))
    .attr("y1", y(emission))
    .attr("y2", y(emission));

  // Move marker
  marker
    .attr("cx", x(p))
    .attr("cy", y(emission));

  
  // Update marker label
  const labelOnRight = p < 25;

  markerText
    .attr("x", labelOnRight ? x(p) + 16 : x(p) - 16)
    .attr(
      "y",
      Math.max(margin.top + 16, y(emission) - 20)
    )
    .attr("text-anchor", labelOnRight ? "start" : "end")
    .attr("stroke", "white")
    .attr("stroke-width", 5)
    .attr("stroke-linejoin", "round")
    .attr("paint-order", "stroke")
    .text(`${p}% → ${percent(emission)}`);

  // Find the income group containing this percentile
    if (syncGroup) {
    const group = groups.find((d, i) =>
        p >= d.lo &&
        (
        p < d.hi ||
        (i === groups.length - 1 && p <= d.hi)
        )
    );

    if (group) {
        highlightGroup(group.id);
    }
  }
}

// ==========================================
// LINK DONUT AND CURVE
// ==========================================

function highlightGroup(id, force = false) {
  // Avoid restarting animations on every mouse movement
  if (id === activeHighlight && !force) return;

  activeHighlight = id;
  selected = id;

  const h = highlights[id];

  // Highlight the corresponding donut legend
  legend
    .classed("active", d => d.id === id)
    .attr("aria-pressed", d =>
      d.id === id ? "true" : "false"
    );

  // Highlight the corresponding donut slice
  arcs.interrupt()
    .transition()
    .duration(200)
    .attr("d", d =>
      d3.arc()
        .innerRadius(75)
        .outerRadius(d.data.id === id ? 119 : 112)(d)
    )
    .attr("opacity", d =>
      d.data.id === id ? 1 : 0.35
    );

  // Highlight the corresponding Lorenz curve segment
  highlight
    .datum(segment(h.lo, h.hi))
    .attr("d", line)
    .attr("stroke", h.color);

  // Highlight the corresponding stacked bar segments
  d3.selectAll(".comparison-segment")
    .style("opacity", d =>
      d.id === id ? 1 : 0.35
    )
    .attr("aria-pressed", d =>
      d.id === id ? "true" : "false"
    );

  // Update donut center
  const share =
    cumulativeShare(h.hi) - cumulativeShare(h.lo);

  centerBig.text(percent(share));
  centerSmall.text(h.label);

  // Update comparison description
  const group = groups.find(d => d.id === id);

  d3.select("#comparison-readout")
    .text(
      `${group.label}: ${percent(group.pop)} ` +
      `of the population accounts for ` +
      `${percent(share)} of global CO₂ emissions.`
    );
}

function chooseGroup(id) {
  highlightGroup(id, true);

  // Move marker without changing the selected group
  setPopulation(highlights[id].hi, false);
}

// ==========================================
// INTRO ANIMATION
// ==========================================

function replay() {
  // Fade in shaded inequality gap
  gap.interrupt()
    .attr("opacity", 0)
    .transition()
    .delay(300)
    .duration(1100)
    .attr("opacity", 0.48);

  // Draw curve progressively
  const length = curve.node().getTotalLength();

  curve.interrupt()
    .attr("stroke-dasharray", `${length} ${length}`)
    .attr("stroke-dashoffset", length)
    .transition()
    .duration(1600)
    .ease(d3.easeCubicInOut)
    .attr("stroke-dashoffset", 0)
    .on("end", function() {
      d3.select(this)
        .attr("stroke-dasharray", null);
    });
}

// ==========================================
// INITIALIZE
// ==========================================

d3.select("#replay")
  .on("click", replay);


// ==========================================
// LOAD DETAILED SEI INCOME-GROUP DATA
// ==========================================

async function loadDetailedData() {
  const raw = await d3.json(new URL("../sei-2022.json", import.meta.url));

  // Allow common API response structures
  const records = Array.isArray(raw)
    ? raw
    : raw.data ?? raw.records ?? raw.result;

  if (!Array.isArray(records)) {
    throw new Error(
      "Unexpected JSON structure. Inspect the downloaded file."
    );
  }

  
    const rows = records
    .filter(d => +d.Year === 2022)
    .map(d => {
        // Example: "p50p51" means the population
        // between the 50th and 51st percentiles.

        const match = String(d.PercentileLabel)
        .match(/^p(\d+(?:\.\d+)?)p(\d+(?:\.\d+)?)$/);

        if (!match) {
        throw new Error(
            `Invalid percentile label: ${d.PercentileLabel}`
        );
        }

        return {
        lower: +match[1],
        upper: +match[2],
        populationWidth: +d.PercentileValue,
        emissions: +d.EmissionShare
        };
    })
    .sort((a, b) => a.lower - b.lower);

    // Validate the income slices
    if (rows.length < 100) {
    throw new Error(
        `Expected at least 100 slices; found ${rows.length}`
    );
    }

    let expectedLower = 0;

    for (const row of rows) {
    if (
        Math.abs(row.lower - expectedLower) > 1e-7 ||
        Math.abs(
        row.populationWidth -
        (row.upper - row.lower) / 100
        ) > 1e-7 ||
        !Number.isFinite(row.emissions) ||
        row.emissions < 0
    ) {
        throw new Error(
        `Invalid income slice at ${row.lower}%`
        );
    }

    expectedLower = row.upper;
    }

    if (Math.abs(expectedLower - 100) > 1e-7) {
    throw new Error(
        "Income slices do not cover 100% of population"
    );
    }

    const totalEmissions = d3.sum(
    rows, d => d.emissions
    );

    if (Math.abs(totalEmissions - 1) > 1e-6) {
    throw new Error(
        `Emission shares sum to ${totalEmissions}, not 1`
    );
    }

    // Construct the cumulative emissions curve
    let emissions = 0;

    const detailedAnchors = [
    { p: 0, e: 0 }
    ];

    for (const row of rows) {
    emissions += row.emissions * 100;

    detailedAnchors.push({
        p: row.upper,
        e: emissions
    });
    }

    // Fix floating-point rounding at the endpoint
    detailedAnchors[detailedAnchors.length - 1] = {
    p: 100,
    e: 100
    };


  // Check the data against known published shares
  function shareAt(p) {
    for (let i = 1; i < detailedAnchors.length; i++) {
      const a = detailedAnchors[i - 1];
      const b = detailedAnchors[i];

      if (p <= b.p) {
        return a.e +
          (p - a.p) *
          (b.e - a.e) / (b.p - a.p);
      }
    }

    return 100;
  }

  const bottom50 = shareAt(50);
  const top10 = 100 - shareAt(90);

  if (
    Math.abs(bottom50 - 8) > 2 ||
    Math.abs(top10 - 49) > 2
  ) {
    throw new Error(
      "Income slice ordering failed validation. " +
      "Check PercentileValue and share fields."
    );
  }

  // Replace the approximate curve data
  anchors = detailedAnchors;

  // Update the actual SVG paths
  curve.datum(anchors)
    .attr("d", line);

  gap.datum(anchors)
    .attr("d", area);

  // Refresh the reference points at 50%, 90%, 99%
  svg.selectAll("circle.anchor")
    .data([50, 90, 99].map(p => ({
      p,
      e: cumulativeShare(p)
    })), d => d.p)
    .join("circle")
    .attr("class", "anchor")
    .attr("cx", d => x(d.p))
    .attr("cy", d => y(d.e))
    .attr("r", 4.5)
    .attr("fill", "#B77900")
    .attr("stroke", "white")
    .attr("stroke-width", 2)
    .attr("pointer-events", "none");

  
    // Recalculate group shares from detailed SEI data
    groups.forEach(group => {
    group.share =
        cumulativeShare(group.hi) -
        cumulativeShare(group.lo);
    });

    // Update donut geometry
    arcs.data(pie(groups), d => d.data.id);

    // Update legend percentages
    legend.select("strong")
    .text(d => percent(d.share));

    // Update comparison bars
    updateComparisonBars();

  console.log(
    "Loaded income slices:", rows.length
  );

  console.table({
    "Bottom 50%": bottom50,
    "Top 10%": top10,
    "Top 1%": legendData[3].share
  });

  chooseGroup("bottom");
  replay();
}

// Draw initial comparison bars using rounded shares
updateComparisonBars();

loadDetailedData().catch(error => {
  console.error("Could not load SEI data:", error);

  // Continue with the original approximate chart,
  // rather than displaying an empty visualization.
  chooseGroup("bottom");
  replay();

  d3.select("#selection-label")
    .text("Approximate curve — detailed data unavailable");
});