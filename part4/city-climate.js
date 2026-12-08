export function setupCityClimate(d3, root, dataset, catalog, scenarios, options = {}) {
  const grid = dataset?.grids?.atmosphere ?? dataset;
  const cities = catalog.cities.map((city, cityIndex) => {
    let gridIndex;
    if (grid) {
      const row = d3.leastIndex(grid.lat, value => Math.abs(value - city.lat));
      const column = d3.leastIndex(grid.lon, value => Math.abs(((value - city.lon + 540) % 360) - 180));
      gridIndex = row * grid.lon.length + column;
    }
    const series = scenarios.map(scenario => {
      if (options.series) {
        const values = options.series.runs[scenario.id][cityIndex];
        const points = options.series.years.map((year, i) => ({year, value: values[i]}));
        return {...scenario, points};
      }
      const run = dataset.scenarios[scenario.id];
      return {...scenario, points: run.years.map((year, i) => ({year, value: run.frames[i].grid[gridIndex]}))};
    });
    return {...city, series};
  });
  const values = cities.flatMap(city => city.series.flatMap(run => run.points.map(point => point.value))).filter(Number.isFinite);
  const limits = d3.scaleLinear().domain([Math.min(0, d3.min(values)), Math.max(1, d3.max(values))]).nice(6).domain();
  const heat = d3.scaleSequential([0, limits[1]], d3.interpolateYlOrRd).clamp(true);
  const svg = root.select('#city-dots');
  const referenceLines = svg.append('g').attr('class', 'city-grid');
  const bubbles = svg.append('g');
  const bottomAxis = svg.append('g').attr('class', 'axis');
  const axisTitle = svg.append('text').attr('class', 'city-axis-label').attr('text-anchor', 'middle')
    .text('Air temperature change (°C)');
  const populationGuide = svg.append('g').attr('class', 'population-guide').attr('aria-hidden', 'true');
  const lineChart = root.select('#city-lines');
  const tooltip = root.select('#city-tooltip');
  const select = root.select('#city-select');
  const formatTemp = value => Number.isFinite(value) ? d3.format('+.2f')(value) + ' °C' : 'No data';
  const formatPopulation = value => d3.format('.2~s')(value).replace('G', 'B').replace('k', 'K');
  const firstYear = d3.min(cities[0].series, run => run.points[0].year);
  const lastYear = d3.max(cities[0].series, run => run.points.at(-1).year);
  const xLine = d3.scaleLinear([firstYear, lastYear], [36, 323]);
  const yLine = d3.scaleLinear(limits, [150, 18]);
  let selected = cities.find(city => city.id === 'san-diego') || cities[0];
  let activeRun, activeYear;
  let width = 0;

  function pointAt(run, year) {
    return d3.least(run.points, p => Math.abs(p.year - year));
  }

  function cityValue(city) {
    const run = city.series.find(run => run.id === activeRun);
    return pointAt(run, activeYear).value;
  }

  function hideTooltip() { tooltip.property('hidden', true); }
  function showTooltip(point) {
    tooltip.text(point.city.name + ' · ' + formatTemp(point.value) + ' · metro pop. ' + formatPopulation(point.city.population))
      .property('hidden', false);
  }

  function pickCity(id, notify = false) {
    const previous = selected;
    selected = cities.find(city => city.id === id) ?? previous;
    select.property('value', selected.id);
    bubbles.selectAll('.city-bubble').attr('aria-pressed', point => point.city.id === selected.id);
    if (activeRun) drawLines();
    if (notify && selected !== previous) options.onCityChange?.(selected.id);
  }

  select.selectAll('option').data(d3.sort(cities, city => city.name)).join('option')
    .attr('value', city => city.id).text(city => city.name + ', ' + city.country);
  select.on('change', event => pickCity(event.target.value, true));
  pickCity(selected.id);

  const chartLine = d3.line().defined(p => Number.isFinite(p.value)).x(p => xLine(p.year)).y(p => yLine(p.value));
  lineChart.append('g').attr('class', 'city-grid').attr('transform', 'translate(36,0)')
    .call(d3.axisLeft(yLine).ticks(5).tickSize(-287).tickFormat(() => ''));
  lineChart.append('g').attr('class', 'axis').attr('transform', 'translate(36,0)').call(d3.axisLeft(yLine).ticks(5));
  lineChart.append('g').attr('class', 'axis').attr('transform', 'translate(0,150)')
    .call(d3.axisBottom(xLine).ticks(4).tickFormat(d3.format('d')));
  lineChart.append('text').attr('class', 'city-axis-label').attr('x', 36).attr('y', 12).text('Change (°C)');
  const yearGuide = lineChart.append('line').attr('class', 'zero-line').attr('y1', 18).attr('y2', 150);
  const lines = lineChart.append('g');
  const highlights = lineChart.append('g');
  const keys = root.select('#city-key').selectAll('li').data(scenarios).join('li');
  keys.append('i').style('color', s => s.color).attr('aria-hidden', 'true');
  keys.append('span');

  function drawLines() {
    root.select('#city-population').text('Estimated metro population · ' + d3.format(',d')(selected.population));
    root.select('#city-warming').text(activeYear + ' · ' + formatTemp(cityValue(selected)));
    lineChart.attr('aria-label', 'Projected temperature change in ' + selected.name + ' under four emissions pathways');
    yearGuide.attr('x1', xLine(activeYear)).attr('x2', xLine(activeYear));
    lines.selectAll('path').data(selected.series, run => run.id).join('path')
      .attr('class', 'city-pathway-line').attr('data-pathway', run => run.id)
      .attr('fill', 'none').attr('stroke', run => run.color).attr('d', run => chartLine(run.points))
      .attr('stroke-dasharray', run => run.id === activeRun ? null : run.dash)
      .attr('opacity', run => run.id === activeRun ? 1 : .62)
      .attr('stroke-width', run => run.id === activeRun ? 2.7 : 1.65)
      .sort((a, b) => Number(a.id === activeRun) - Number(b.id === activeRun));
    const point = pointAt(selected.series.find(run => run.id === activeRun), activeYear);
    highlights.selectAll('circle').data(Number.isFinite(point.value) ? [point] : []).join('circle')
      .attr('cx', p => xLine(p.year)).attr('cy', p => yLine(p.value)).attr('r', 4.1)
      .attr('fill', scenarios.find(run => run.id === activeRun).color).attr('stroke', '#fffdf7');
    keys.classed('active', run => run.id === activeRun).select('span')
      .text(run => run.code + ' · ' + formatTemp(pointAt(selected.series.find(s => s.id === run.id), activeYear).value));
  }

  function drawCityDots() {
    const right = width - 29;
    const left = 29;
    const x = d3.scaleLinear(limits, [left, right]);
    const maxRadius = d3.scaleLinear([200, 330], [7, 10.5]).clamp(true)(width);
    const radius = d3.scaleSqrt([0, d3.max(cities, city => city.population)], [0, maxRadius]);
    const placed = [];
    // Displace dots vertically only. All horizontal positions stay on the temperature scale.
    for (const point of d3.sort(cities.map(city => ({ city, value: cityValue(city) }))
      .filter(d => Number.isFinite(d.value)), (a, b) => b.city.population - a.city.population)) {
      point.x = x(point.value);
      point.radius = radius(point.city.population);
      const neighbors = placed.filter(other => Math.abs(point.x - other.x) < point.radius + other.radius + 2);
      const candidates = [0];
      for (const other of neighbors) {
        const reach = Math.sqrt((point.radius + other.radius + 2) ** 2 - (point.x - other.x) ** 2);
        candidates.push(other.y - reach - .01, other.y + reach + .01);
      }
      point.y = d3.sort(candidates, Math.abs).find(y => neighbors.every(other =>
        Math.hypot(point.x - other.x, y - other.y) >= point.radius + other.radius + 1.99));
      placed.push(point);
    }
    const compactLegend = width < 300;
    const extent = Math.max(31, d3.max(placed, point => Math.abs(point.y) + point.radius) ?? 0);
    const origin = extent + (compactLegend ? 52 : 37);
    const axisY = origin + extent + 7;
    svg.attr('viewBox', '0 0 ' + width + ' ' + (axisY + 34));
    const ticks = x.ticks(width < 480 ? 5 : 8);
    referenceLines.attr('transform', 'translate(0,' + axisY + ')')
      .call(d3.axisBottom(x).tickValues(ticks).tickSize(-2 * extent - 20).tickFormat(() => ''));
    bottomAxis.attr('transform', 'translate(0,' + axisY + ')')
      .call(d3.axisBottom(x).tickValues(ticks).tickSizeOuter(0));
    axisTitle.attr('x', width / 2).attr('y', axisY + 31);

    populationGuide.selectAll('*').remove();
    populationGuide.append('text').attr('x', left).attr('y', compactLegend ? 13 : 18).text('Metro population');
    const guidePosition = compactLegend
      ? d3.scalePoint([0, 1, 2], [left + 6, right - 22])
      : d3.scalePoint([0, 1, 2], [left + 104, Math.min(right - 22, left + 242)]);
    const guide = populationGuide.selectAll('g').data([2e6, 10e6, 30e6]).join('g')
      .attr('transform', (_, index) => `translate(${guidePosition(index)},${compactLegend ? 29 : 15})`);
    guide.append('circle').attr('r', radius);
    guide.append('text').attr('x', value => radius(value) + 4).attr('dy', '.35em').text(formatPopulation);

    const group = bubbles.selectAll('.city-bubble').data(placed, point => point.city.id).join(enter => {
      const node = enter.append('g').attr('class', 'city-bubble').attr('tabindex', 0).attr('role', 'button');
      node.append('circle');
      return node;
    }).attr('transform', point => 'translate(' + point.x + ',' + (point.y + origin) + ')')
      .attr('aria-pressed', point => point.city.id === selected.id)
      .attr('aria-label', point => point.city.name + ', ' + formatTemp(point.value) + ', metro population ' + formatPopulation(point.city.population))
      .on('pointerenter focus', (_, point) => showTooltip(point))
      .on('pointerleave blur', hideTooltip)
      .on('click', (_, point) => pickCity(point.city.id, true))
      .on('keydown', (event, point) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          pickCity(point.city.id, true);
        }
      });
    group.select('circle').attr('r', point => point.radius)
      .attr('fill', point => point.value < 0 ? '#f2db85' : heat(point.value * .85 + limits[1] * .15));
    group.selectAll('title').data(point => [point]).join('title')
      .text(point => point.city.name + ' · ' + formatTemp(point.value));
  }

  root.select('#city-status').text('');
  root.select('#city-charts').property('hidden', false);
  function resize() {
    const next = Math.max(200, Math.floor(svg.node().getBoundingClientRect().width));
    if (width === next) return;
    width = next;
    if (activeRun) drawCityDots();
  }
  new ResizeObserver(resize).observe(svg.node().parentElement);
  resize();

  return {
    pickCity,
    update(scenario, year) {
      if (activeRun === scenario.id && activeYear === year) return;
      activeRun = scenario.id;
      activeYear = year;
      hideTooltip();
      root.select('#city-context').text(scenario.code + ' · ' + year + ' · ' + cities.length + ' cities');
      drawCityDots();
      drawLines();
    },
  };
}
