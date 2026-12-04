const coastalSites = [
  { id: 'manila', label: 'Manila Bay', file: 'manila-sea-level.json' },
  { id: 'san-diego', label: 'San Diego', file: 'san-diego-sea-level.json' },
];
const seaLevelBenchmark = 30;

export async function loadClimateImpacts(d3) {
  const [rain, ...coastal] = await Promise.allSettled([
    d3.json(new URL('wet-months.json', import.meta.url)),
    ...coastalSites.map(site => d3.json(new URL(site.file, import.meta.url))),
  ]);
  return {
    wet: rain.status === 'fulfilled' ? rain.value : null,
    coastal: coastal.flatMap((result, i) => result.status === 'fulfilled'
      ? [{ ...coastalSites[i], data: result.value }] : []),
  };
}

function pointAt(points, year) {
  if (!points?.length || year < points[0].year || year > points.at(-1).year) return null;
  const i = points.findIndex(point => point.year >= year);
  if (points[i].year === year) return points[i];
  const start = points[i - 1], end = points[i];
  const t = (year - start.year) / (end.year - start.year);
  return {
    year, interpolated: true,
    value: start.value + t * (end.value - start.value),
    low: start.low + t * (end.low - start.low), high: start.high + t * (end.high - start.high),
  };
}

function rainGeometry(indices, grid, path) {
  if (!indices?.length || !grid) return { outline: null, fill: null };
  const marked = new Set(indices);
  const width = grid.lon.length;
  const dx = Math.abs(grid.lon[1] - grid.lon[0]) / 2;
  const dy = Math.abs(grid.lat[1] - grid.lat[0]) / 2;
  const vertices = new Map();
  const neighbors = new Map();
  const edges = [], surfaces = [];
  const vertex = (column, row, point) => {
    const key = row * (width + 1) + column;
    if (!vertices.has(key)) vertices.set(key, point);
    return key;
  };
  function edge(a, b) {
    const index = edges.push([a, b]) - 1;
    for (const key of [a, b]) {
      if (!neighbors.has(key)) neighbors.set(key, []);
      neighbors.get(key).push(index);
    }
  }
  for (const index of indices) {
    const row = Math.floor(index / width);
    const column = index % width;
    const lon = (grid.lon[column] + 540) % 360 - 180;
    const lat = grid.lat[row];
    const sw = [lon - dx, lat - dy], nw = [lon - dx, lat + dy];
    const se = [lon + dx, lat - dy], ne = [lon + dx, lat + dy];
    const a = vertex(column, row, sw), b = vertex(column, row + 1, nw);
    const c = vertex(column + 1, row, se), d = vertex(column + 1, row + 1, ne);
    if (!marked.has(index - width)) edge(a, c);
    if (!marked.has(index + width)) edge(b, d);
    if (column === 0 || !marked.has(index - 1)) edge(a, b);
    if (column === width - 1 || !marked.has(index + 1)) edge(c, d);
    surfaces.push([[sw, nw, ne, se, sw]]);
  }
  const outlines = [];
  const visited = new Set();
  for (let start = 0; start < edges.length; start++) {
    if (visited.has(start)) continue;
    let key = edges[start][0];
    let next = start;
    const ring = [vertices.get(key)];
    while (next !== undefined) {
      visited.add(next);
      const [a, b] = edges[next];
      key = a === key ? b : a;
      ring.push(vertices.get(key));
      next = neighbors.get(key).find(index => !visited.has(index));
    }
    outlines.push(ring);
  }

  return {
    outline: path({ type: 'MultiLineString', coordinates: outlines }),
    fill: path({ type: 'MultiPolygon', coordinates: surfaces }),
  };
}

export function setupClimateImpacts(d3, root, sources, layer, projection, path, scenarios) {
  const events = [
    ...sources.coastal.map(site => ({
      ...site, kind: 'coastal', label: `${site.label} · Coastal water`,
      location: [site.data.location.lon, site.data.location.lat],
      title: `Rising coastal water at ${site.label}`, unit: 'cm', benchmark: seaLevelBenchmark,
      source: { label: 'Garner et al. · IPCC AR6 relative sea-level projections', href: site.data.url },
      method: 'The dashed outline locates the tide gauge once the median reaches +30 cm relative to 1995–2014. It is not an inundation boundary. The line gives relative sea-level rise; the shaded band is the 17th–83rd percentile range for the selected pathway. Estimates between decades are interpolated.',
      runs: scenarios.map(scenario => ({
        ...scenario, points: site.data.pathways[scenario.id].map(point => ({ ...point, value: point.median })),
      })),
    })),
    ...(sources.wet?.regions ?? []).map(region => ({
      ...region, kind: 'rain', label: `${region.label} · Wettest months`,
      title: `More intense wet months in ${region.label}`, unit: '%',
      source: { label: 'CMIP6 ScenarioMIP · NCAR CESM2 precipitation', href: 'https://metagrid.esgf-west.org/search/cmip6/?activity_id=ScenarioMIP&institution_id=NCAR&source_id=CESM2&variable_id=pr' },
      method: 'Lines show the share of study-region land outlined on the map. At each cell, the mean annual wettest-month total must be at least 15% greater than the cell’s 2015–2034 SSP5-8.5 reference. The calculation uses monthly precipitation and does not predict the location of individual floods or storms.',
      runs: scenarios.map(scenario => ({
        ...scenario, points: sources.wet.scenarios[scenario.id][region.id].map(point => ({ ...point, value: point.share })),
      })),
    })),
  ];
  const filter = root.select('#impact-filter');
  const shortcut = root.select('#impact-location');
  const dialog = root.select('#impact-detail');
  let activeScenario = scenarios[0];
  let year = 2070;
  let selected = null;
  const eventGroups = layer.selectAll('.impact-hotspot').data(events, event => event.id).join('g')
    .attr('class', 'impact-hotspot').attr('data-impact', event => event.id)
    .attr('data-kind', event => event.kind).attr('role', 'button').attr('tabindex', 0)
    .on('pointerenter', () => root.select('#projection-tooltip').style('display', 'none'))
    .on('click', (_, event) => open(event))
    .on('keydown', (input, event) => {
      if (input.key === ' ' || input.key === 'Enter') {
        input.preventDefault();
        open(event);
      }
    });
  eventGroups.append('title');
  eventGroups.append('path').attr('class', 'impact-outline-halo');
  eventGroups.append('path').attr('class', 'impact-outline');
  eventGroups.append('path').attr('class', 'impact-footprint-hit');
  eventGroups.append('circle').attr('class', 'impact-hit').attr('r', 5);
  eventGroups.append('circle').attr('class', 'impact-pin').attr('r', 3.8);

  function format(event, value) {
    if (!Number.isFinite(value)) return '—';
    return `${d3.format('.1f')(value)}${event.unit === '%' ? '%' : ' cm'}`;
  }

  function open(event) {
    selected = event;
    drawDetails(event);
    if (!dialog.property('open')) dialog.node().showModal();
  }

  function drawDetails(event) {
    const points = event.runs.find(run => run.id === activeScenario.id).points;
    const current = pointAt(points, year);
    const when = current?.start ? `${current.start}–${current.end}` : year;
    const value = format(event, current?.value);
    const headline = current && event.kind === 'rain'
      ? `${value} of study-region land outlined. Average wettest month: ${d3.format('.1f')(current.meanMm)} mm.`
      : current ? `${value} of relative sea-level rise${current.interpolated ? ' (interpolated)' : ''}.`
        : `The first tide-gauge projection is for ${points[0].year}.`;
    root.select('#impact-title').text(event.title);
    root.select('#impact-window').text(`${activeScenario.code} · ${when} · ${headline}`);
    const listed = root.select('#impact-values').selectAll('li').data(event.runs, run => run.id).join(enter => {
      const li = enter.append('li');
      li.append('span');
      li.append('strong');
      return li;
    }).style('--scenario', run => run.color).classed('is-current', run => run.id === activeScenario.id);
    listed.select('span').text(run => run.code);
    listed.select('strong').text(run => format(event, pointAt(run.points, year)?.value));
    root.select('#impact-method').text(event.method);
    root.select('#impact-source').attr('href', event.source.href).text(event.source.label);
    drawTrend(event, current);
  }

  function drawTrend(event, current) {
    const chart = root.select('#impact-chart').attr('aria-label', `${event.title}, four scenarios from ${event.runs[0].points[0].year} to 2100`);
    chart.selectAll('*').remove();
    const margin = { left: 52, right: 15, top: 22, bottom: 263 };
    const first = event.runs[0].points[0].year;
    const last = event.runs[0].points.at(-1).year;
    const top = event.kind === 'rain' ? 100 : d3.max(event.runs, run => d3.max(run.points, point => point.high));
    const x = d3.scaleLinear([first, last], [margin.left, 680 - margin.right]).clamp(true);
    const y = d3.scaleLinear([0, top], [margin.bottom, margin.top]).nice(5);
    if (event.kind === 'rain' && current) {
      chart.append('rect').attr('class', 'impact-interval').attr('x', x(current.start)).attr('y', margin.top)
        .attr('width', Math.max(1, x(current.end) - x(current.start))).attr('height', margin.bottom - margin.top);
    }
    chart.append('g').attr('class', 'city-grid').attr('transform', `translate(${margin.left},0)`)
      .call(d3.axisLeft(y).ticks(5).tickSize(-(680 - margin.right - margin.left)).tickFormat(() => ''));
    chart.append('g').attr('class', 'axis').attr('transform', `translate(${margin.left},0)`)
      .call(d3.axisLeft(y).ticks(5).tickFormat(n => event.kind === 'rain' ? n + '%' : n));
    chart.append('g').attr('class', 'axis').attr('transform', `translate(0,${margin.bottom})`)
      .call(d3.axisBottom(x).ticks(6).tickFormat(d3.format('d')));
    chart.append('text').attr('class', 'impact-axis-label').attr('x', margin.left).attr('y', 14)
      .text(event.kind === 'rain' ? 'Share of study-region land' : 'Relative sea-level rise (cm)');
    const active = event.runs.find(run => run.id === activeScenario.id);
    if (event.kind === 'coastal') {
      const band = d3.area().x(point => x(point.year)).y0(point => y(point.low)).y1(point => y(point.high));
      chart.append('path').datum(active.points).attr('d', band).attr('class', 'impact-uncertainty').attr('fill', active.color);
      chart.append('line').attr('class', 'impact-guide-line').attr('x1', margin.left).attr('x2', 680 - margin.right)
        .attr('y1', y(event.benchmark)).attr('y2', y(event.benchmark));
      chart.append('text').attr('class', 'impact-axis-label').attr('x', 675 - margin.right).attr('y', y(event.benchmark) - 5)
        .attr('text-anchor', 'end').text('+30 cm benchmark');
    }
    const line = d3.line().x(point => x(point.year)).y(point => y(point.value));
    chart.append('g').selectAll('path').data([...event.runs].sort((a, b) =>
      Number(a.id === activeScenario.id) - Number(b.id === activeScenario.id))).join('path')
      .attr('d', run => line(run.points)).attr('fill', 'none').attr('stroke', run => run.color)
      .attr('stroke-width', run => run.id === activeScenario.id ? 3.1 : 1.8)
      .attr('opacity', run => run.id === activeScenario.id ? 1 : 0.72);
    if (current) {
      chart.append('line').attr('class', 'impact-guide-line').attr('x1', x(year)).attr('x2', x(year))
        .attr('y1', margin.top).attr('y2', margin.bottom);
      chart.append('circle').attr('cx', x(year)).attr('cy', y(current.value)).attr('r', 5)
        .attr('fill', active.color).attr('stroke', '#fffdf7').attr('stroke-width', 1.5);
    }
  }

  function drawMap() {
    const mode = filter.property('value');
    let outlined = 0;
    const shown = event => mode === 'all' || mode === event.kind;
    eventGroups.each(function (event) {
      const group = d3.select(this);
      group.style('display', shown(event) ? null : 'none');
      if (!shown(event)) return;
      const point = pointAt(event.runs.find(run => run.id === activeScenario.id).points, year);
      const record = event.kind === 'rain'
        ? rainGeometry(point?.cells, sources.wet.grid, path)
        : { outline: point?.value >= event.benchmark ? path(d3.geoCircle().center(event.location).radius(3)()) : null, fill: null };
      outlined += Number(Boolean(record.outline));
      const [x, y] = projection(event.location);
      const annotation = `${event.label} · ${format(event, point?.value)} · Open four-pathway chart`;
      group.attr('aria-label', annotation).attr('data-outlined', String(Boolean(record.outline)));
      group.select('title').text(annotation);
      group.selectAll('.impact-outline, .impact-outline-halo').attr('d', record.outline);
      group.select('.impact-footprint-hit').attr('d', record.fill);
      group.selectAll('circle').attr('cx', x).attr('cy', y);
      group.select('.impact-pin').classed('is-active', Boolean(record.outline));
    });
    shortcut.selectAll('option[data-case]').data(events.filter(event => mode === 'off' || shown(event)), event => event.id).join('option')
      .attr('data-case', '').attr('value', event => event.id).text(event => event.label);
    root.select('#impact-hint').text(!events.length ? 'Local impact projections could not be loaded.'
      : mode === 'off' ? 'Map overlays hidden. Local charts are still available.'
        : outlined ? 'Black dashes mark benchmark exceedances. Select a region or dot to compare pathways.'
          : 'No locations cross the benchmark in this window. Select a dot to open its projection.');
  }

  filter.on('change', drawMap);
  shortcut.on('change', event => {
    const match = events.find(item => item.id === event.target.value);
    if (match) open(match);
    event.target.value = '';
  });
  dialog.on('close', () => { selected = null; });
  return {
    update(scenario, displayYear) {
      activeScenario = scenario;
      year = displayYear;
      drawMap();
      if (selected && dialog.property('open')) drawDetails(selected);
    },
  };
}
