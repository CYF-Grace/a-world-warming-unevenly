const d3 = window.d3;
const fixed = d3.format('.1f');

const outcomes = {
  temperature: { unit: '°C', percentile: 0.6, direction: 1, cap: 1.5, label: 'Heat above cutoff', measure: 'Air temperature' },
  soil: { unit: 'kg/m²', percentile: 0.4, direction: -1, cap: 8, label: 'Soil-water shortfall', measure: 'Surface soil moisture' },
  runoff: { unit: 'mm/JJA', percentile: 0.4, direction: -1, cap: 160, label: 'Runoff shortfall', measure: 'Local runoff' },
};
const red = d3.scaleLinear([0, 0.2, 0.45, 0.7, 1], ['#f8e2dd', '#f1b6aa', '#e47c75', '#c6444b', '#7b2036']).clamp(true);
const polygon = points => `M${points.map(point => point.join(',')).join('L')}Z`;

function project(lon, lat, height = 0) {
  const x = lon - 106;
  const y = lat - 30;
  return [228 + 10.5 * x + 4.3 * y, 146 + 1.48 * x - 5.8 * y - height];
}

function drawKey(svg) {
  const gradient = svg.append('defs').append('linearGradient').attr('id', 'outcome-red');
  red.domain().forEach(stop => gradient.append('stop').attr('offset', stop).attr('stop-color', red(stop)));
  const key = svg.append('g').attr('class', 'chart-key outcome-key').attr('transform', 'translate(288,13)');
  key.append('rect').attr('x', -7).attr('y', -7).attr('width', 178).attr('height', 88).attr('rx', 4);
  const title = key.append('text').attr('class', 'key-label').attr('y', 8);
  key.append('path').attr('class', 'inset-axes').attr('d', 'M2,38 H15 V29 H28 V21');
  key.append('text').attr('class', 'key-tick').attr('x', 35).attr('y', 33).text('Taller + darker = larger');
  key.append('rect').attr('class', 'key-ramp').attr('y', 44).attr('width', 161).attr('height', 9)
    .attr('fill', 'url(#outcome-red)');
  key.append('text').attr('class', 'key-tick').attr('y', 68).text('0');
  const limit = key.append('text').attr('class', 'key-tick').attr('x', 161).attr('y', 68).attr('text-anchor', 'end');
  return config => {
    title.text(config.label);
    limit.text(`${config.cap}+ ${config.unit}`);
  };
}

export function setupOutcomeMap(svg, geography, data, cells, grid) {
  const reference = data.frames.filter(frame => frame.year >= data.baseline[0] && frame.year <= data.baseline[1]);
  const thresholds = Object.fromEntries(Object.entries(outcomes).map(([key, config]) => {
    const grids = reference.map(frame => grid(frame.year, key));
    return [key, cells.map(cell => d3.quantile(grids.map(values => values[cell.index]).filter(Number.isFinite), config.percentile))];
  }));
  const lonStep = Math.abs(data.lon[1] - data.lon[0]);
  const latStep = Math.abs(data.lat[1] - data.lat[0]);
  function footprint(cell, size, height = 0) {
    const { lon, lat } = cell;
    const dx = lonStep * size / 2, dy = latStep * size / 2;
    return [
      project(lon - dx, lat + dy, height), project(lon + dx, lat + dy, height),
      project(lon + dx, lat - dy, height), project(lon - dx, lat - dy, height),
    ];
  }
  const geoPath = d3.geoPath(d3.geoTransform({
    point(lon, lat) { this.stream.point(...project(lon, lat)); },
  }));
  const extent = [[88, 36.4], [123, 36.4], [123, 23.8], [88, 23.8]];
  svg.append('path').attr('class', 'stress-plane').attr('d', polygon(extent.map(point => project(...point))));
  const graticule = svg.append('g').attr('class', 'stress-grid');
  graticule.selectAll('.lon').data(d3.range(90, 124, 5)).join('path')
    .attr('d', lon => `M${project(lon,23.8)}L${project(lon,36.4)}`);
  graticule.selectAll('.lat').data(d3.range(25, 36, 2)).join('path')
    .attr('d', lat => `M${project(88,lat)}L${project(123,lat)}`);
  svg.append('path').attr('d', geoPath(geography.basin)).attr('class', 'stress-basin');
  const ground = svg.append('g');
  const bars = svg.append('g');
  const landmarks = svg.append('g').attr('class', 'stress-landmarks');
  const cities = [['Chongqing', 106.55, 29.56, -5], ['Wuhan', 114.31, 30.59, 5], ['Shanghai', 121.47, 31.23, 5]];
  const markers = landmarks.selectAll('g').data(cities).join('g').attr('transform', d => `translate(${project(d[1], d[2])})`);
  markers.append('circle').attr('r', 2);
  markers.append('text').attr('x', d => d[3]).attr('y', 10)
    .attr('text-anchor', d => d[3] < 0 ? 'end' : 'start').text(d => d[0]);
  const key = drawKey(svg);
  const readout = d3.select('#metric-outcome-detail');

  function describe(d, config) {
    return `${fixed(d.lat)}°N, ${fixed(d.lon)}°E · ${config.measure} ${fixed(d.value)} ${config.unit} · cutoff ${fixed(d.threshold)} ${config.unit} · ${config.label.toLowerCase()} ${fixed(d.severity)} ${config.unit}`;
  }

  function attach(selection, config) {
    function read(_, d) { readout.text(describe(d, config)); }
    selection.attr('role', 'button').attr('tabindex', 0).attr('aria-label', d => describe(d, config))
      .on('pointerenter focus click', read).on('keydown', (event, d) => {
        if (event.key === ' ' || event.key === 'Enter') {
          event.preventDefault();
          read(event, d);
        }
      });
  }

  return (mode, year) => {
    const config = outcomes[mode];
    const values = grid(year, mode);
    const items = cells.flatMap((cell, i) => {
      const value = values[cell.index], threshold = thresholds[mode][i];
      if (!Number.isFinite(value) || !Number.isFinite(threshold)) return [];
      const severity = Math.max(0, config.direction * (value - threshold));
      return [{ ...cell, value, threshold, severity, intensity: Math.min(1, severity / config.cap) }];
    });
    const affected = items.filter(d => d.severity > 0);
    svg.attr('aria-label', `${config.label} across the Yangtze basin in summer ${year}`);
    key(config);

    const tiles = ground.selectAll('.stress-tile').data(items, d => d.index).join('path')
      .attr('class', 'stress-tile').attr('d', d => polygon(footprint(d, 0.94)))
      .attr('fill', d => red(d.intensity));
    attach(tiles, config);
    tiles.attr('tabindex', d => d.severity ? -1 : 0);

    const columns = bars.selectAll('.stress-bar').data(affected, d => d.index).join('g')
      .attr('class', 'stress-bar').sort((a, b) => project(a.lon, a.lat)[1] - project(b.lon, b.lat)[1]);
    attach(columns, config);
    columns.each(function (d) {
      const base = footprint(d, 0.71);
      const top = footprint(d, 0.71, d.intensity * 72);
      const fill = d3.color(red(d.intensity));
      d3.select(this).selectAll('path').data([
        { face: [top[1], top[2], base[2], base[1]], color: fill.darker(0.25) },
        { face: [top[2], top[3], base[3], base[2]], color: fill },
        { face: top, color: fill.brighter(0.15) },
      ]).join('path').attr('d', d => polygon(d.face)).attr('fill', d => d.color);
    });

    const weight = cell => Math.cos(cell.lat * Math.PI / 180);
    const share = d3.sum(affected, weight) / d3.sum(items, weight);
    const comparator = config.direction > 0 ? 'above' : 'below';
    d3.select('#metric-outcome-summary').text(items.length
      ? `${d3.format('.0%')(share)} of modeled basin area ${comparator} its local cutoff.`
      : 'No values for this summer.');
    readout.text(`Select a cell to see its value and local ${Math.round(config.percentile * 100)}th-percentile cutoff.`);
  };
}
