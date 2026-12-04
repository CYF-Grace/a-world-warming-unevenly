const d3 = window.d3;
export const hotPercentiles = [0.5, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95];
export const dryPercentiles = [0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.5];
export const defaultCutoffs = { hot: 0.7, dry: 0.3 };
const dryStops = [0, 1, 2, 4, 6, 8];
const red = d3.scaleLinear(dryStops, ['#f8d9d5', '#f4afaa', '#eb7f78', '#d04745', '#a92336', '#78142c']).clamp(true);
const polygon = points => `M${points.map(point => point.join(',')).join('L')}Z`;
const number = d3.format('.1f');

function project(lon, lat, height = 0) {
  const x = lon - 106;
  const y = lat - 30;
  return [342 + 17.2 * x + 7.8 * y, 265 + 2.55 * x - 9.3 * y - height];
}

export function createStressModel(data, cells) {
  const reference = data.frames.filter(frame => frame.year >= data.baseline[0] && frame.year <= data.baseline[1]);
  const byCell = cells.map(cell => {
    const air = reference.map(d => d.temperature[cell.index]).filter(Number.isFinite).sort(d3.ascending);
    const soil = reference.map(d => d.soil[cell.index]).filter(Number.isFinite).sort(d3.ascending);
    return {
      ...cell,
      hotCutoffs: new Map(hotPercentiles.map(q => [q, d3.quantileSorted(air, q)])),
      dryCutoffs: new Map(dryPercentiles.map(q => [q, d3.quantileSorted(soil, q)])),
      area: Math.cos(cell.lat * Math.PI / 180),
    };
  });

  function conditions(frame, hotPercentile, dryPercentile) {
    return byCell.flatMap(cell => {
      const air = frame.temperature[cell.index];
      const soil = frame.soil[cell.index];
      const hotCutoff = cell.hotCutoffs.get(hotPercentile);
      const dryCutoff = cell.dryCutoffs.get(dryPercentile);
      if (![air, soil, hotCutoff, dryCutoff].every(Number.isFinite)) return [];
      const heat = Math.max(0, air - hotCutoff);
      const dryness = Math.max(0, dryCutoff - soil);
      const category = heat > 0 ? (dryness > 0 ? 'compound' : 'heat-only') : dryness > 0 ? 'dry-only' : 'neither';
      return [{ ...cell, air, soil, heat, dryness, hotCutoff, dryCutoff, category }];
    });
  }

  const maxHeat = Math.ceil(d3.max(byCell, cell => d3.max(data.frames, frame => frame.temperature[cell.index])
    - cell.hotCutoffs.get(hotPercentiles[0])) || 1);
  const recent = data.frames.filter(frame => frame.year >= data.baseline[0]);
  const area = items => d3.sum(items, d => d.area);
  const example = d3.greatest(recent, frame => area(conditions(frame, defaultCutoffs.hot, defaultCutoffs.dry)
    .filter(item => item.category === 'compound'))).year;
  return { conditions, area, maxHeat, example };
}

function drawLegend(svg, maximumHeat) {
  const gradient = svg.append('defs').append('linearGradient').attr('id', 'stress-dry-gradient');
  dryStops.forEach(amount => gradient.append('stop').attr('offset', amount / dryStops.at(-1)).attr('stop-color', red(amount)));
  const legend = svg.append('g').attr('transform', 'translate(595,17)').attr('class', 'chart-key stress-key');
  legend.append('rect').attr('x', -10).attr('y', -8).attr('width', 202).attr('height', 230).attr('rx', 5);
  legend.append('text').attr('class', 'key-title').attr('y', 10).text('Heat and dry soil');
  legend.append('text').attr('class', 'key-label').attr('y', 28).text('Height · heat above cutoff (°C)');
  const ruler = d3.scaleLinear([0, maximumHeat], [84, 40]);
  legend.append('line').attr('class', 'inset-axes').attr('x1', 8).attr('x2', 8).attr('y1', 40).attr('y2', 84);
  const ticks = legend.selectAll('.height-tick').data(d3.range(maximumHeat + 1)).join('g')
    .attr('class', 'height-tick').attr('transform', value => `translate(0,${ruler(value)})`);
  ticks.append('path').attr('class', 'inset-axes').attr('d', 'M4,0 H12');
  ticks.append('text').attr('class', 'key-tick').attr('x', 15).attr('dy', '.35em').text(d => d);
  legend.append('path').attr('d', 'M56,77 L82,77 L87,73 L61,73Z M56,77 V43 L82,43 V77 M82,43 L87,39 V73 L82,77')
    .attr('fill', red(0)).attr('stroke', '#9b6766').attr('stroke-width', .9);
  legend.append('text').attr('class', 'key-tick').attr('x', 100).attr('y', 61).text('Pale tall = hot only');
  legend.append('text').attr('class', 'key-label').attr('y', 107).text('Red · soil-water deficit (kg/m²)');
  legend.append('rect').attr('class', 'key-ramp').attr('y', 116).attr('width', 177).attr('height', 9)
    .attr('fill', 'url(#stress-dry-gradient)');
  const rampX = d3.scaleLinear([0, dryStops.at(-1)], [0, 177]);
  const moistureTicks = legend.selectAll('.moisture-tick').data(dryStops).join('g')
    .attr('class', 'moisture-tick').attr('transform', value => `translate(${rampX(value)},0)`);
  moistureTicks.append('line').attr('class', 'inset-axes').attr('y1', 125).attr('y2', 130);
  moistureTicks.append('text').attr('class', 'key-tick').attr('y', 142)
    .attr('text-anchor', (d, i) => i === 0 ? 'start' : i === dryStops.length - 1 ? 'end' : 'middle')
    .text(d => d === dryStops.at(-1) ? `${d}+` : d);
  legend.append('text').attr('class', 'key-tick').attr('y', 157).text('Flat dark = dry only');
  legend.append('text').attr('class', 'key-tick').attr('y', 172).text('Tall dark = hot and dry');
  legend.append('path').attr('class', 'inset-axes').attr('d', 'M7,208 V185 M4,189 L7,185 L10,189 M7,208 L27,212 M22,208 L27,212 L21,214');
  legend.append('text').attr('class', 'key-tick').attr('x', 14).attr('y', 192).text('N · latitude');
  legend.append('text').attr('class', 'key-tick').attr('x', 36).attr('y', 215).text('E · longitude');
}

export function setupStressMap(svg, geography, data, model, announce) {
  const xStep = Math.abs(data.lon[1] - data.lon[0]);
  const yStep = Math.abs(data.lat[1] - data.lat[0]);
  const footprint = (lon, lat, size, height = 0) => {
    const u = xStep * size / 2, v = yStep * size / 2;
    return [
      project(lon - u, lat + v, height), project(lon + u, lat + v, height),
      project(lon + u, lat - v, height), project(lon - u, lat - v, height),
    ];
  };
  const geoPath = d3.geoPath(d3.geoTransform({
    point(lon, lat) { this.stream.point(...project(lon, lat)); },
  }));
  const frame = [[88, 36.4], [123, 36.4], [123, 23.8], [88, 23.8]];
  svg.append('path').attr('class', 'stress-plane').attr('d', polygon(frame.map(point => project(...point))));
  const grid = svg.append('g').attr('class', 'stress-grid');
  grid.selectAll('path.lon').data(d3.range(90, 124, 5)).join('path')
    .attr('d', lon => `M${project(lon,23.8)}L${project(lon,36.4)}`);
  grid.selectAll('path.lat').data(d3.range(25, 36, 2)).join('path')
    .attr('d', lat => `M${project(88,lat)}L${project(123,lat)}`);
  svg.append('path').attr('d', geoPath(geography.basin)).attr('class', 'stress-basin');
  const ground = svg.append('g').attr('aria-label', 'Flat basin cells');
  const bars = svg.append('g').attr('aria-label', 'Cells above the air-temperature threshold');
  const annotations = svg.append('g').attr('class', 'stress-landmarks');
  const cities = [['Chongqing', 106.55, 29.56, -10], ['Wuhan', 114.31, 30.59, 12], ['Shanghai', 121.47, 31.23, 12]];
  const labels = annotations.selectAll('g').data(cities).join('g').attr('transform', d => `translate(${project(d[1],d[2])})`);
  labels.append('circle').attr('r', 2.5);
  labels.append('text').attr('x', d => d[3]).attr('y', 9).attr('text-anchor', d => d[3] < 0 ? 'end' : 'start').text(d => d[0]);

  const height = d3.scaleLinear([0, model.maxHeat], [0, 164]).clamp(true);
  drawLegend(svg, model.maxHeat);

  function bindReadout(selection) {
    return selection.attr('role', 'button').attr('tabindex', 0)
      .attr('data-stress', d => d.category)
      .attr('aria-label', d => `${number(d.lat)} north, ${number(d.lon)} east: ${number(d.air)} degrees Celsius, ${number(d.soil)} kilograms per square meter soil water`)
      .on('pointerenter focus click', (_, d) => announce(d))
      .on('keydown', (event, d) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          announce(d);
        }
      });
  }

  return items => {
    const tiles = ground.selectAll('.stress-tile').data(items, d => d.index).join('path')
      .attr('class', 'stress-tile').attr('d', d => polygon(footprint(d.lon, d.lat, .97)))
      .attr('fill', d => red(d.dryness));
    bindReadout(tiles).attr('tabindex', d => d.heat > 0 ? -1 : 0);
    const raised = bars.selectAll('.stress-bar').data(items.filter(d => d.heat > 0), d => d.index).join('g')
      .attr('class', 'stress-bar')
      .sort((a, b) => project(a.lon, a.lat)[1] - project(b.lon, b.lat)[1]);
    bindReadout(raised).each(function (d) {
      const bottom = footprint(d.lon, d.lat, .7);
      const top = footprint(d.lon, d.lat, .7, height(d.heat));
      const color = d3.color(red(d.dryness));
      d3.select(this).selectAll('path').data([
        { shape: [top[1], top[2], bottom[2], bottom[1]], fill: color.darker(.21) },
        { shape: [top[2], top[3], bottom[3], bottom[2]], fill: color },
        { shape: top, fill: color.brighter(.13) },
      ]).join('path').attr('d', face => polygon(face.shape)).attr('fill', face => face.fill);
    });
  };
}
