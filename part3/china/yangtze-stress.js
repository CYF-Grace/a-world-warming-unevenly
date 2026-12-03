const d3 = window.d3;
const hotOptions = [0.8, 0.9, 0.95];
const dryOptions = [0.05, 0.1, 0.2];
const polygon = points => `M${points.map(point => point.join(',')).join('L')}Z`;
const f = d3.format('.1f');
const excess = value => value < 0.05 ? 'less than 0.05' : f(value);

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
      hot: new Map(hotOptions.map(q => [q, d3.quantileSorted(air, q)])),
      dry: new Map(dryOptions.map(q => [q, d3.quantileSorted(soil, q)])),
      area: Math.cos(cell.lat * Math.PI / 180),
    };
  });

  function extremes(frame, hotPercentile, dryPercentile) {
    return byCell.flatMap(cell => {
      const air = frame.temperature[cell.index];
      const soil = frame.soil[cell.index];
      const hotCutoff = cell.hot.get(hotPercentile);
      const dryCutoff = cell.dry.get(dryPercentile);
      const hot = air - hotCutoff;
      const dry = dryCutoff - soil;
      return Number.isFinite(air) && Number.isFinite(soil) && hot > 0 && dry > 0
        ? [{ ...cell, air, soil, hot, dry, hotCutoff, dryCutoff }]
        : [];
    });
  }
  const room = data.frames.flatMap(frame => extremes(frame, hotOptions[0], dryOptions.at(-1)));
  const maxHeat = Math.ceil(d3.max(room, d => d.hot) || 1);
  const maxDry = Math.ceil(d3.max(room, d => d.dry) || 1);
  const totalArea = d3.sum(byCell, d => d.area);
  const share = items => d3.sum(items, d => d.area) / totalArea;
  const recent = data.frames.filter(frame => frame.year >= data.baseline[0]);
  const example = d3.greatest(recent, frame => share(extremes(frame, 0.9, 0.1))).year;
  return { extremes, share, maxHeat, maxDry, example };
}

export function setupStressMap(svg, geography, data, cells, model, announce) {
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
  svg.append('g').selectAll('path').data(cells).join('path').attr('class', 'stress-cell')
    .attr('d', cell => polygon(footprint(cell.lon, cell.lat, 0.94)));
  const bars = svg.append('g').attr('aria-label', 'Grid cells above both thresholds');
  const annotations = svg.append('g').attr('class', 'stress-landmarks');
  const cities = [['Chongqing', 106.55, 29.56, -10], ['Wuhan', 114.31, 30.59, 12], ['Shanghai', 121.47, 31.23, 12]];
  const labels = annotations.selectAll('g').data(cities).join('g').attr('transform', d => `translate(${project(d[1],d[2])})`);
  labels.append('circle').attr('r', 2.5);
  labels.append('text').attr('x', d => d[3]).attr('y', 9).attr('text-anchor', d => d[3] < 0 ? 'end' : 'start').text(d => d[0]);

  const height = d3.scaleLinear([0, model.maxHeat], [0, 159]).clamp(true);
  const red = d3.scaleLinear([0, model.maxDry / 4, model.maxDry], ['#f3c5b1', '#c94c42', '#7c1e29']).clamp(true);
  const gradient = svg.append('defs').append('linearGradient').attr('id', 'stress-dry-gradient');
  red.domain().forEach(amount => gradient.append('stop')
    .attr('offset', amount / model.maxDry).attr('stop-color', red(amount)));
  const legend = svg.append('g').attr('transform', 'translate(615,17)').attr('class', 'chart-key stress-key');
  legend.append('rect').attr('x', -10).attr('y', -8).attr('width', 179).attr('height', 181).attr('rx', 5);
  legend.append('text').attr('class', 'key-title').attr('y', 10).text('Heat + dry soil');
  legend.append('path').attr('class', 'inset-axes').attr('d', 'M7,65 V31 M3,35 L7,31 L11,35 M3,65 H11');
  legend.append('text').attr('class', 'key-tick').attr('x', 18).attr('y', 37).text(`+${model.maxHeat} °C`);
  legend.append('text').attr('class', 'key-tick').attr('x', 18).attr('y', 65).text('0 °C');
  legend.append('text').attr('class', 'key-label').attr('x', 66).attr('y', 42).text('Height = heat');
  legend.append('text').attr('class', 'key-tick').attr('x', 66).attr('y', 57).text('above local cutoff');
  legend.append('text').attr('class', 'key-label').attr('y', 88).text('Red = moisture deficit');
  legend.append('rect').attr('class', 'key-ramp').attr('y', 96).attr('width', 155).attr('height', 7)
    .attr('fill', 'url(#stress-dry-gradient)');
  legend.append('text').attr('class', 'key-tick').attr('y', 118).text('0');
  legend.append('text').attr('class', 'key-tick').attr('x', 155).attr('y', 118).attr('text-anchor', 'end')
    .text(`${model.maxDry} kg/m² drier`);
  legend.append('path').attr('class', 'inset-axes').attr('d', 'M7,157 L7,134 M4,138 L7,134 L10,138 M7,157 L27,161 M22,157 L27,161 L21,163');
  legend.append('text').attr('class', 'key-tick').attr('x', 14).attr('y', 141).text('N · latitude');
  legend.append('text').attr('class', 'key-tick').attr('x', 36).attr('y', 164).text('E · longitude');

  return items => {
    const groups = bars.selectAll('.stress-bar').data(items, d => d.index).join('g')
      .attr('class', 'stress-bar').attr('tabindex', 0).attr('role', 'button')
      .attr('aria-label', d => `${f(d.lat)} north, ${f(d.lon)} east: ${excess(d.hot)} degrees above the heat cutoff, ${excess(d.dry)} kilograms per square meter below the moisture cutoff`)
      .sort((a, b) => project(a.lon, a.lat)[1] - project(b.lon, b.lat)[1]);
    groups.each(function (d) {
      const bottom = footprint(d.lon, d.lat, 0.66);
      const top = footprint(d.lon, d.lat, 0.66, height(d.hot));
      const color = d3.color(red(d.dry));
      d3.select(this).selectAll('path').data([
        { shape: [top[1], top[2], bottom[2], bottom[1]], fill: color.darker(0.4) },
        { shape: [top[2], top[3], bottom[3], bottom[2]], fill: color },
        { shape: top, fill: color.brighter(0.35) },
      ]).join('path').attr('d', face => polygon(face.shape)).attr('fill', face => face.fill);
    });
    groups.on('pointerenter focus click', (_, d) => announce(d))
      .on('keydown', (event, d) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          announce(d);
        }
      });
  };
}
