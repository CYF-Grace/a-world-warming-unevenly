(async function loadYangtze() {
  const $ = selector => document.querySelector(selector);
  let data, basin, world;
  try {
    [data, basin, world] = await Promise.all(
      ['yangtze.json', 'yangtze-basin.geojson', 'world.geojson'].map(file => d3.json(file))
    );
    if (!data.frames?.length || !data.regionalMask?.some(Boolean) ||
        data.basinId !== basin.properties.basinId || data.basinMask?.length !== data.lat.length * data.lon.length) {
      throw Error('The basin grid needs to be regenerated.');
    }
    if (!data.frames.every(frame => frame.anomalies?.temperature && frame.anomalies?.soil &&
        ['temperature', 'precipitation', 'soil', 'transpiration', 'gpp'].every(key => Number.isFinite(frame.regional?.[key])))) {
      throw Error('The file is missing historical climate data.');
    }
  } catch (error) {
    $('#status').className = 'error';
    $('#status').textContent = 'Could not load the Yangtze data. Run python part4/build_json.py --only yangtze from the repository root.';
    console.info(error);
    return;
  }
  $('#status').textContent = '';
  for (const id of ['#controls', '#lab-viz', '#map-controls', '#basin-trends']) $(id).hidden = false;

  const frames = data.frames;
  const slider = $('#year');
  const leafMask = $('#leaf-mask');
  const yearLabel = $('#year-label');
  slider.min = 0;
  slider.max = frames.length - 1;
  slider.step = 1;
  slider.value = frames.length - 1;
  leafMask.disabled = !data.availability.lai;
  const setYear = index => { slider.value = index; draw(); };
  const geography = { basin, world };
  const updateLab = setupYangtzeMechanism(data, geography, setYear);
  const updateTrends = setupYangtzeTrends(frames, setYear);

  const svg = d3.select('#map');
  const bounds = { left: 40, right: 744, top: 10, bottom: 315 };
  const { x, y, layer: mapData, tiles, cells, cellWidth, cellHeight } = setupYangtzeMap(svg, data, geography, bounds);
  svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${bounds.bottom})`)
    .call(d3.axisBottom(x).ticks(6).tickFormat(v => `${v}°E`));
  svg.append('g').attr('class', 'axis').attr('transform', `translate(${bounds.left},0)`)
    .call(d3.axisLeft(y).ticks(5).tickFormat(v => `${v}°N`));

  const maxGpp = Math.max(100, Math.ceil(data.domains.gpp[1] / 100) * 100);
  const radius = d3.scalePow().exponent(1.3).domain([0, maxGpp])
    .range([0, Math.min(cellWidth, cellHeight) * .64]).clamp(true);
  const dots = mapData.append('g').selectAll('circle').data(cells).join('circle')
    .attr('class', 'dot').attr('cx', d => x(d.lon)).attr('cy', d => y(d.lat));

  const number = d3.format(',.1f');
  const signed = d3.format('+.1f');
  const formatTick = value => value === 0 ? '0' : d3.format('+~g')(value);
  let layer = 'temperature';
  let current, activeCell, timer;
  let color = basinAnomalyColor(basinAnomalyLayers[layer]);

  function visible(d) {
    const lai = data.reference.lai?.[d.index];
    return !leafMask.checked || (Number.isFinite(lai) && lai >= 3);
  }

  function describeCell(d) {
    activeCell = d;
    if (!visible(d)) {
      $('#detail').textContent = 'This cell is hidden by the leaf area filter.';
      return;
    }
    const i = d.index;
    const describe = (key, unit) => {
      const value = current[key][i];
      const change = current.anomalies[key]?.[i];
      if (!Number.isFinite(value)) return 'missing';
      return `${number(value)} ${unit}${Number.isFinite(change) ? ` (${signed(change)} vs. baseline)` : ''}`;
    };
    $('#detail').textContent = [
      `Summer ${current.year} · ${d.lat.toFixed(2)}°N, ${d.lon.toFixed(2)}°E`,
      `Air temperature ${describe('temperature', '°C')}`,
      `Surface soil moisture ${describe('soil', 'kg/m²')}`,
      `Gross carbon uptake ${describe('gpp', 'g C/m²')}`,
    ].join(' | ');
  }

  tiles.attr('tabindex', 0).attr('role', 'button')
    .attr('aria-label', d => `Grid cell at ${d.lat.toFixed(2)}°N, ${d.lon.toFixed(2)}°E`)
    .on('pointerenter click focus', (_, d) => describeCell(d))
    .on('keydown', (event, d) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        describeCell(d);
      }
    });

  function drawLegend() {
    const { limit, label, unit } = basinAnomalyLayers[layer];
    const legend = d3.select('#legend');
    legend.selectAll('*').remove();

    const colors = legend.append('div').attr('class', 'map-key');
    colors.append('strong').text(`${label} change (${unit})`);
    const bar = colors.append('svg').attr('viewBox', '0 0 270 38').attr('role', 'img')
      .attr('aria-label', `Color scale from minus ${limit} to plus ${limit} ${unit}`);
    const scale = d3.scaleLinear([-limit, limit], [14, 254]);
    bar.selectAll('rect').data(d3.range(100)).join('rect')
      .attr('x', i => 14 + i * 2.4).attr('y', 2).attr('width', 2.44).attr('height', 10)
      .attr('fill', i => color(-limit + 2 * limit * i / 99));
    bar.append('g').attr('class', 'axis').attr('transform', 'translate(0,13)')
      .call(d3.axisBottom(scale).tickValues([-limit, -limit / 2, 0, limit / 2, limit])
        .tickFormat(formatTick).tickSizeOuter(0));
    colors.append('p').text(`Compared with 1981–2010. Values beyond ±${limit} ${unit} use the end colors.`);

    const circles = legend.append('div').attr('class', 'map-key carbon-key');
    circles.append('strong').text('Gross carbon uptake (g C/m² per summer)');
    const marks = circles.append('svg').attr('viewBox', '0 0 270 50').attr('role', 'img')
      .attr('aria-label', 'Circle size examples for gross carbon uptake');
    const examples = [maxGpp / 4, maxGpp / 2, maxGpp];
    marks.selectAll('circle').data(examples).join('circle').attr('class', 'dot')
      .attr('cx', (_, i) => 38 + i * 82).attr('cy', 17).attr('r', radius);
    marks.selectAll('text').data(examples).join('text')
      .attr('x', (_, i) => 38 + i * 82).attr('y', 46).attr('text-anchor', 'middle').text(d3.format('d'));
    circles.append('p').text('Circle size exaggerates differences. Select a grid cell for its exact value.');
  }

  function draw() {
    const index = +slider.value;
    current = frames[index];
    yearLabel.value = current.year;
    slider.setAttribute('aria-valuetext', String(current.year));
    updateLab(index);
    updateTrends(index);
    const anomalies = current.anomalies[layer];
    tiles.attr('fill', d => visible(d) && Number.isFinite(anomalies[d.index]) ? color(anomalies[d.index]) : 'transparent');
    dots.attr('r', d => visible(d) && Number.isFinite(current.gpp[d.index]) ? radius(current.gpp[d.index]) : 0);
    if (activeCell) describeCell(activeCell);
  }

  slider.addEventListener('input', draw);
  document.querySelectorAll('[name=layer]').forEach(input => input.addEventListener('change', () => {
    layer = input.value;
    color = basinAnomalyColor(basinAnomalyLayers[layer]);
    drawLegend();
    draw();
  }));
  leafMask.addEventListener('change', draw);
  const play = $('#play');
  function stop() {
    clearInterval(timer);
    timer = null;
    play.textContent = 'Play';
  }
  play.addEventListener('click', () => {
    if (timer) {
      stop();
    } else {
      play.textContent = 'Pause';
      timer = setInterval(() => setYear((+slider.value + 1) % frames.length), 650);
    }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  drawLegend();
  draw();
})();
