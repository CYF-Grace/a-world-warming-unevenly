const basinAnomalyLayers = {
  temperature: { label: 'Air temperature', unit: '°C', limit: 1, colors: ['#3378ab', '#f8f5ea', '#bf4d26'] },
  soil: { label: 'Surface soil moisture', unit: 'kg/m²', limit: 4, colors: ['#a9652a', '#f8f5ea', '#22786b'] },
};

function basinAnomalyColor({ limit, colors }) {
  return d3.scaleLinear([-limit, 0, limit], colors).interpolate(d3.interpolateRgb).clamp(true);
}

window.setupYangtzeMap = function (svg, data, geography, bounds, { mini = false } = {}) {
  const { basin, world } = geography;
  const { left, right, top, bottom } = bounds;
  const [west, south, east, north] = basin.bbox;
  const centerLon = (west + east) / 2;
  const centerLat = (south + north) / 2;
  const longitudeRatio = Math.cos(centerLat * Math.PI / 180);
  const scale = Math.min((right - left) / ((east - west + 8) * longitudeRatio),
    (bottom - top) / (north - south + 5));
  const halfLon = (right - left) / (2 * scale * longitudeRatio);
  const halfLat = (bottom - top) / (2 * scale);
  const x = d3.scaleLinear([centerLon - halfLon, centerLon + halfLon], [left, right]);
  const y = d3.scaleLinear([centerLat - halfLat, centerLat + halfLat], [bottom, top]);
  const path = d3.geoPath(d3.geoTransform({
    point(lon, lat) { this.stream.point(x(lon), y(lat)); },
  }));
  const frameId = `${svg.attr('id')}-frame`;
  const clipId = `${svg.attr('id')}-basin`;
  const outline = path(basin);
  const defs = svg.append('defs');
  const frame = { x: left, y: top, width: right - left, height: bottom - top };
  const setFrame = rect => Object.entries(frame).forEach(([key, value]) => rect.attr(key, value));
  defs.append('clipPath').attr('id', frameId).append('rect').call(setFrame);
  defs.append('clipPath').attr('id', clipId).append('path')
    .attr('d', outline).attr('clip-rule', 'evenodd');

  const map = svg.append('g').attr('clip-path', `url(#${frameId})`);
  map.append('rect').call(setFrame).attr('class', 'basin-water');
  const land = world.features.filter(feature => {
    const [[x0, y0], [x1, y1]] = path.bounds(feature);
    return x0 < right && x1 > left && y0 < bottom && y1 > top;
  });
  map.append('g').selectAll('path').data(land).join('path')
    .attr('class', 'basin-land').attr('d', path).attr('fill-rule', 'evenodd');
  map.append('path').attr('class', 'basin-underlay').attr('d', outline).attr('fill-rule', 'evenodd');
  const layer = map.append('g').attr('clip-path', `url(#${clipId})`);
  map.append('path').attr('class', 'basin-border').attr('d', outline);

  const cities = [
    ['Chongqing', 106.55, 29.56], ['Wuhan', 114.31, 30.59], ['Nanjing', 118.80, 32.06], ['Shanghai', 121.47, 31.23],
  ];
  const labels = map.append('g').attr('class', mini ? 'mini-landmark' : 'city').selectAll('g')
    .data(mini ? cities.filter(d => d[0] !== 'Nanjing') : cities).join('g')
    .attr('transform', d => `translate(${x(d[1])},${y(d[2])})`);
  labels.append('circle').attr('r', mini ? 1.5 : 2.3);
  labels.append('text').attr('y', mini ? -4 : -7)
    .attr('text-anchor', d => mini && d[0] === 'Shanghai' ? 'end' : 'middle')
    .attr('dy', d => mini && d[0] === 'Wuhan' ? 15 : 0).text(d => d[0]);

  const cells = data.lat.flatMap((lat, row) => data.lon.map((lon, column) => ({
    lat, lon, index: row * data.lon.length + column,
  }))).filter(d => data.basinMask[d.index] && (!mini || data.regionalMask[d.index]));
  const dx = Math.abs(data.lon[1] - data.lon[0]);
  const dy = Math.abs(data.lat[1] - data.lat[0]);
  const cellWidth = x(dx) - x(0);
  const cellHeight = y(0) - y(dy);
  const tiles = layer.append('g').selectAll('rect').data(cells).join('rect').attr('class', 'cell')
    .attr('x', d => x(d.lon - dx / 2)).attr('y', d => y(d.lat + dy / 2))
    .attr('width', cellWidth).attr('height', cellHeight);
  return { x, y, layer, tiles, cells, cellWidth, cellHeight };
};
