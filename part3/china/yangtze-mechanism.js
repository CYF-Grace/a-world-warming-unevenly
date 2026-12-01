(() => {
  const variables = {
    temperature: { name: 'Near-surface air temperature', unit: '°C', code: 'tas', season: 'summer mean', color: '#aa4b2d' },
    precipitation: { name: 'Rainfall', unit: 'mm', code: 'pr', season: 'summer total', color: '#286c91', palette: d3.interpolateBlues },
    soil: { name: 'Surface soil moisture', unit: 'kg/m²', code: 'mrsos', season: 'summer mean', color: '#2e7771' },
    transpiration: { name: 'Plant transpiration', unit: 'mm', code: 'tran', season: 'summer total', color: '#6e8558', palette: d3.interpolateGnBu },
    gpp: { name: 'Gross photosynthetic carbon uptake', axis: 'Gross carbon uptake', unit: 'g C/m²', code: 'gpp', season: 'summer total', color: '#45613a', palette: d3.interpolateGreens },
  };
  const metrics = Object.keys(variables);
  const cards = [
    { x: 'precipitation', y: 'soil', title: 'How much rain stays in the soil?',
      body: 'Rain replenishes soil moisture when it soaks into the ground. Heavy downpours can run off, and the soil can dry between storms. The same seasonal rainfall total can leave very different amounts of water in the soil.' },
    { x: 'temperature', y: 'soil', title: 'What does heat do to soil moisture?',
      body: 'At similar humidity, warmer air tends to draw more water from the surface when moisture is available. The amount of drying also depends on rainfall, sunlight, and how much water the ground can supply.' },
    { x: 'soil', y: 'transpiration', title: 'Why do plants transpire less in dry soil?',
      body: 'When roots cannot draw enough water, plants can close the small pores in their leaves and release less water vapor. The chart tracks surface soil moisture. Deep roots may still draw on water farther below ground.' },
    { x: 'soil', y: 'gpp', title: 'What does water stress do to carbon uptake?',
      body: 'Closing leaf pores conserves water and restricts CO₂ entry for photosynthesis. That can lower gross carbon uptake. Sunlight, temperature, and plant type help determine the size of the response.' },
    { x: 'temperature', y: 'gpp', title: 'When does heat limit photosynthesis?',
      body: 'Plants can photosynthesize faster as temperatures approach their preferred range. Uptake can fall above that range, especially when heat arrives with water stress. Brief extremes can be hidden in a summer average.' },
    { x: 'transpiration', y: 'temperature', title: 'How can plants cool the air?',
      body: 'Water evaporating from leaves carries away heat. When plants transpire less, the loss of evaporative cooling can make local heat worse. This simulation compares transpiration with prescribed air temperature, so it cannot measure the strength of that feedback.' },
  ];

  const number = d3.format(',.1f');
  const finite = Number.isFinite;
  const valueLabel = (key, v) => finite(v) ? `${number(v)} ${variables[key].unit}` : 'Missing';
  // A fixed crown silhouette doubles as a clip for the GPP fill.
  const canopyShape = 'M0,-1 C.34,-1 .56,-.77 .59,-.62 C.95,-.65 1.09,-.28 .95,0 C1.08,.31 .82,.67 .55,.69 C.42,.92 .17,1 0,.90 C-.22,1 -.46,.86 -.55,.69 C-.92,.71 -1.12,.35 -.95,.02 C-1.09,-.29 -.92,-.63 -.58,-.65 C-.49,-.84 -.29,-1 0,-1Z';

  function extent(values) {
    const [lo, hi] = d3.extent(values.filter(finite));
    return lo === hi ? [lo - 1, hi + 1] : [lo, hi];
  }

  function axisLabel(svg, x, y, text, options = {}) {
    const label = svg.append('text').attr('class', 'chart-label')
      .attr('x', x).attr('y', y).attr('text-anchor', options.anchor || 'start').text(text);
    if (options.rotate) label.attr('transform', `rotate(-90,${x},${y})`);
    return label;
  }

  window.setupYangtzeMechanism = function (data, geography, setYear) {
    const frames = data.frames;
    const regionRanges = Object.fromEntries(metrics.map(key => [key, extent(frames.map(f => f.regional[key]))]));
    const gridColors = Object.fromEntries(metrics.map(key => [
      key, basinAnomalyLayers[key]
        ? basinAnomalyColor(basinAnomalyLayers[key])
        : d3.scaleSequential(variables[key].palette).domain(data.domains[key]).clamp(true),
    ]));
    const sceneSoil = d3.scaleSequential(d3.interpolateRgb('#d4ad77', '#175e5d')).domain(regionRanges.soil).clamp(true);
    const scene = d3.select('#water');
    const history = d3.select('#metric-history');
    const mini = d3.select('#metric-map');
    const trajectory = d3.select('#trajectory');
    let selected = 'temperature';
    let cardIndex = 0;
    let index = frames.length - 1;

    function chooseMetric(key) {
      selected = key;
      drawSelection();
      drawEvidence();
    }

    const buttons = d3.select('#metric-buttons').selectAll('button').data(metrics).join('button')
      .attr('type', 'button').text(key => variables[key].name).on('click', (_, key) => chooseMetric(key));
    const cardDots = d3.select('#card-dots').selectAll('button').data(cards).join('button')
      .attr('type', 'button').attr('aria-label', d => d.title)
      .text((_, i) => i + 1).on('click', (_, card) => chooseCard(cards.indexOf(card)));
    d3.select('#card-prev').on('click', () => chooseCard(cardIndex - 1));
    d3.select('#card-next').on('click', () => chooseCard(cardIndex + 1));

    function chooseCard(next) {
      cardIndex = (next + cards.length) % cards.length;
      drawTrajectory();
    }

    function figureElement(key, label) {
      return scene.append('g').attr('class', 'scene-mark').attr('data-metric', key)
        .attr('tabindex', 0).attr('role', 'button').attr('aria-label', label)
        .on('click', () => chooseMetric(key))
        .on('keydown', (event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            chooseMetric(key);
          }
        });
    }

    const groundY = 230;
    const treeX = 235;
    const crownRx = 64;
    const crownRy = 40;
    const crownShapeTransform = `translate(0,${crownRy}) scale(${crownRx},${crownRy})`;
    const soil = figureElement('soil', 'Explore surface soil moisture');
    const soilRect = soil.append('rect').attr('class', 'soil-surface')
      .attr('x', 24).attr('y', groundY).attr('width', 472).attr('height', 45);
    const soilLabel = soil.append('text').attr('class', 'scene-value').attr('x', 36).attr('y', 258);

    const rain = figureElement('precipitation', 'Explore summer rainfall');
    const rainScale = d3.scaleLinear()
      .domain([0, Math.max(1, regionRanges.precipitation[1])]).nice(4)
      .range([26, 150]).clamp(true);
    rain.append('text').attr('class', 'scene-name').attr('x', 26).attr('y', 90).text('Summer rainfall');
    const rainLabel = rain.append('text').attr('class', 'scene-value').attr('x', 26).attr('y', 111);
    rain.append('line').attr('class', 'rain-track').attr('x1', rainScale(0)).attr('x2', rainScale.range()[1])
      .attr('y1', 124).attr('y2', 124);
    const rainBar = rain.append('rect').attr('class', 'rain-bar')
      .attr('x', rainScale(0)).attr('y', 121).attr('height', 6);
    rain.append('g').attr('class', 'axis scene-rain-axis').attr('transform', 'translate(0,130)')
      .call(d3.axisBottom(rainScale).ticks(4).tickSize(4).tickSizeOuter(0));

    const air = figureElement('temperature', 'Explore near-surface air temperature');
    air.append('circle').attr('class', 'sun')
      .attr('cx', 476).attr('cy', 45).attr('r', 12).attr('fill', '#c99559');
    air.append('text').attr('class', 'scene-name').attr('x', 342).attr('y', 174).text('Air temperature');
    const airLabel = air.append('text').attr('class', 'scene-value')
      .attr('x', 342).attr('y', 193);
    const airBand = air.append('rect').attr('class', 'air-band')
      .attr('x', 342).attr('y', groundY - 30).attr('width', 152).attr('height', 10);
    const airColor = d3.scaleSequential(d3.piecewise(d3.interpolateRgb, ['#406c91', '#eee6d6', '#ad472e']))
      .domain(regionRanges.temperature).clamp(true);

    const treeHeight = d3.scaleLinear()
      .domain([0, Math.max(1, regionRanges.transpiration[1])]).range([0, 164]).clamp(true);
    const transpiration = figureElement('transpiration', 'Explore plant transpiration, shown by tree height');
    const stem = transpiration.append('path').attr('class', 'tree-stem').attr('fill', '#735d47');
    const leader = transpiration.append('path').attr('class', 'tree-guide');
    transpiration.append('text').attr('class', 'scene-name').attr('x', 144).attr('y', 205).text('Transpiration');
    const transpirationValue = transpiration.append('text').attr('class', 'scene-value').attr('x', 144).attr('y', 222);

    const gppMax = Math.max(100, Math.ceil(regionRanges.gpp[1] * 1.12 / 100) * 100);
    const carbonHeight = d3.scaleLinear().domain([0, gppMax]).range([0, 2 * crownRy]).clamp(true);
    scene.append('defs').append('clipPath').attr('id', 'gpp-crown-clip')
      .append('path').attr('d', canopyShape).attr('transform', crownShapeTransform);
    const canopy = figureElement('gpp', 'Explore gross carbon uptake, shown by the height of the dark canopy fill');
    const crown = canopy.append('g');
    crown.append('path').attr('class', 'tree-crown').attr('d', canopyShape)
      .attr('transform', crownShapeTransform).attr('fill', '#d9e6d0').attr('stroke', '#779480')
      .attr('vector-effect', 'non-scaling-stroke');
    const fill = crown.append('rect').attr('class', 'canopy-fill').attr('x', -1.1 * crownRx)
      .attr('width', 2.2 * crownRx).attr('clip-path', 'url(#gpp-crown-clip)').attr('fill', '#315f47');
    const canopyLeader = canopy.append('path').attr('class', 'canopy-guide');
    const canopyName = canopy.append('text').attr('class', 'scene-name').attr('x', 342).text('Gross carbon uptake');
    const canopyValue = canopy.append('text').attr('class', 'scene-value').attr('x', 342);

    const legend = [
      ['Rainfall', `Blue bar length shows the summer total · 0–${rainScale.domain()[1]} mm`],
      ['Air temperature', `Near-ground color runs from cool blue to warm rust · ${regionRanges.temperature.map(number).join('–')} °C`, 'air-swatch'],
      ['Soil moisture', `Brown to deep teal shows the basin average · ${regionRanges.soil.map(number).join('–')} kg/m²`, 'soil-swatch'],
      ['Transpiration', 'Tree height is proportional to the summer total'],
      ['Carbon uptake', `The height of the dark canopy fill shows GPP · 0–${gppMax} g C/m²`],
    ];
    d3.select('#scene-legend').selectAll('li').data(legend).join('li')
      .call(items => items.append('strong').text(d => d[0]))
      .call(items => items.append('span').text(d => d[1]))
      .filter(d => d[2])
      .append('i').attr('class', d => d[2]).attr('aria-hidden', 'true');

    function drawScene(row) {
      const {temperature, precipitation, soil: moisture, transpiration: flux, gpp} = row;
      const soilColor = sceneSoil(moisture);
      soilRect.attr('fill', soilColor);
      const {r, g, b} = d3.rgb(soilColor);
      soilLabel.attr('fill', .299 * r + .587 * g + .114 * b < 125 ? '#fff' : '#173730')
        .text(`Surface soil moisture  ${valueLabel('soil', moisture)}`);
      rainLabel.text(valueLabel('precipitation', precipitation));
      rainBar.attr('width', rainScale(precipitation) - rainScale(0));
      airLabel.text(valueLabel('temperature', temperature));
      airBand.attr('fill', airColor(temperature));

      const top = groundY - treeHeight(flux);
      const trunkTop = Math.min(groundY, top + crownRy);
      stem.attr('d', `M${treeX - 7},${groundY} L${treeX - 3},${trunkTop} H${treeX + 3} L${treeX + 7},${groundY}Z`);
      leader.attr('d', `M${treeX - 15},${groundY} h-5 V${top} h5`);
      crown.attr('transform', `translate(${treeX},${top})`);

      const height = carbonHeight(gpp);
      const level = 2 * crownRy - height;
      fill.attr('y', level).attr('height', height);
      const labelY = Math.min(top + level, groundY - 69);
      canopyLeader.attr('d', `M${treeX - 11},${top + level} H${treeX + 85} L332,${labelY}`);
      canopyName.attr('y', labelY - 8);
      canopyValue.attr('y', labelY + 12).text(valueLabel('gpp', gpp));
      transpirationValue.text(valueLabel('transpiration', flux));
    }

    function drawSelection() {
      buttons.attr('aria-pressed', key => key === selected);
      scene.selectAll('.scene-mark').attr('aria-pressed', function () { return this.dataset.metric === selected; });
    }

    function drawHistory(key, color) {
      history.selectAll('*').remove();
      history.attr('aria-label', `Summer record of ${variables[key].name.toLowerCase()}`);
      const x = d3.scaleLinear().domain(d3.extent(frames, f => f.year)).range([48, 333]);
      const y = d3.scaleLinear().domain(regionRanges[key]).nice(3).range([138, 23]);
      const cur = frames[index];
      history.append('g').attr('class', 'axis').attr('transform', 'translate(48,0)').call(d3.axisLeft(y).ticks(4));
      history.append('g').attr('class', 'axis').attr('transform', 'translate(0,138)')
        .call(d3.axisBottom(x).ticks(5).tickFormat(d3.format('d')));
      axisLabel(history, 47, 13, variables[key].unit);
      history.append('path').datum(frames).attr('fill', 'none').attr('stroke', color).attr('stroke-width', 1.6)
        .attr('d', d3.line().x(f => x(f.year)).y(f => y(f.regional[key])));
      history.append('line').attr('class', 'selected-guide').attr('x1', x(cur.year)).attr('x2', x(cur.year)).attr('y1', 23).attr('y2', 138);
      history.append('circle').attr('cx', x(cur.year)).attr('cy', y(cur.regional[key])).attr('r', 4.5)
        .attr('fill', color).attr('stroke', '#fff').attr('stroke-width', 1.5)
        .append('title').text(`${cur.year} · ${valueLabel(key, cur.regional[key])}`);
      history.append('rect').attr('x', 48).attr('y', 23).attr('width', 285).attr('height', 115)
        .attr('fill', 'transparent').attr('class', 'chart-hit')
        .on('click', function (event) {
          const year = x.invert(d3.pointer(event, history.node())[0]);
          setYear(d3.leastIndex(frames, f => Math.abs(f.year - year)));
        });
    }

    const { x: mapX, tiles } = setupYangtzeMap(mini, data, geography,
      { left: 8, right: 240, top: 8, bottom: 126 }, { mini: true });
    tiles.append('title');
    mini.append('g').attr('class', 'axis').attr('transform', 'translate(0,126)')
      .call(d3.axisBottom(mapX).ticks(3).tickSize(3).tickFormat(d => `${d}°E`));
    const ramp = mini.append('g');
    const rampBars = ramp.selectAll('rect').data(d3.range(56)).join('rect')
      .attr('x', i => 24+i*216/56).attr('y', 148).attr('width', 216/56+.2).attr('height', 8);
    const rampAxis = ramp.append('g').attr('class', 'axis').attr('transform', 'translate(0,157)');

    function drawEvidence() {
      const key = selected;
      const v = variables[key];
      const f = frames[index];
      const isAnomaly = Boolean(basinAnomalyLayers[key]);
      const values = isAnomaly ? f.anomalies[key] : f[key];
      d3.select('#metric-title').text(v.name);
      d3.select('#metric-source').text(`CESM2 ${v.code} · ${v.season}`);
      d3.select('#metric-value').style('color', v.color).text(valueLabel(key, f.regional[key]));
      d3.select('#mini-map-title').text(`Summer ${f.year} · ${isAnomaly ? 'change in ' : ''}${v.unit}`);
      drawHistory(key, v.color);
      mini.attr('aria-label', `Summer ${f.year} map of ${v.name.toLowerCase()}${isAnomaly ? ' departures from average' : ''}`);
      const color = gridColors[key];
      tiles.attr('fill', d => finite(values[d.index]) ? color(values[d.index]) : 'transparent').select('title')
        .text(d => `${number(d.lat)}°N, ${number(d.lon)}°E · ${valueLabel(key, values[d.index])}${isAnomaly ? ' from average' : ''}`);
      const [lo, hi] = [color.domain()[0], color.domain().at(-1)];
      rampBars.attr('fill', i => color(lo + (hi - lo) * i / 55));
      rampAxis.call(d3.axisBottom(d3.scaleLinear().domain([lo, hi]).range([24,240])).ticks(3).tickSize(3));
    }

    function drawTrajectory() {
      const card = cards[cardIndex];
      const xKey = card.x;
      const yKey = card.y;
      const xVar = variables[xKey];
      const yVar = variables[yKey];
      d3.select('#card-count').text(`${cardIndex+1} / ${cards.length}`);
      d3.select('#card-title').text(card.title);
      d3.select('#card-copy').text(card.body);
      cardDots.attr('aria-pressed', (_, i) => i === cardIndex);
      trajectory.selectAll('*').remove();
      const x = d3.scaleLinear().domain(regionRanges[xKey]).nice().range([73, 486]);
      const y = d3.scaleLinear().domain(regionRanges[yKey]).nice().range([172, 21]);
      const pointX = f => x(f.regional[xKey]);
      const pointY = f => y(f.regional[yKey]);
      const current = frames[index];
      const start = Math.max(0, index - 9);
      const recent = frames.slice(start, index + 1);
      trajectory.append('g').attr('class', 'axis').attr('transform', 'translate(73,0)').call(d3.axisLeft(y).ticks(4));
      trajectory.append('g').attr('class', 'axis').attr('transform', 'translate(0,172)').call(d3.axisBottom(x).ticks(5));
      axisLabel(trajectory, 278, 215, `${xVar.name} (${xVar.unit})`, {anchor:'middle'});
      axisLabel(trajectory, 12, 99, `${yVar.axis || yVar.name} (${yVar.unit})`, {anchor:'middle', rotate:true});
      const makeLine = d3.line().x(pointX).y(pointY);
      trajectory.append('path').datum(frames).attr('class', 'history-trail').attr('d', makeLine);
      trajectory.append('path').datum(recent).attr('class', 'recent-trail').attr('d', makeLine);
      trajectory.append('defs').append('marker').attr('id', 'time-arrow').attr('viewBox', '0 0 8 8')
        .attr('refX', 7).attr('refY', 4).attr('markerWidth', 5).attr('markerHeight', 5).attr('orient', 'auto')
        .append('path').attr('d', 'M0 0L8 4L0 8Z').attr('fill', '#1c6b62');
      trajectory.selectAll('.time-segment').data(d3.pairs(recent)).join('line').attr('class', 'time-segment')
        .attr('x1', ([a]) => pointX(a)).attr('y1', ([a]) => pointY(a))
        .attr('x2', ([a,b]) => (pointX(a)+pointX(b))/2).attr('y2', ([a,b]) => (pointY(a)+pointY(b))/2)
        .attr('marker-end', 'url(#time-arrow)');
      trajectory.selectAll('.year-point').data(frames).join('circle').attr('class', 'year-point')
        .attr('cx', pointX).attr('cy', pointY).attr('r', 2)
        .on('click', (_, f) => setYear(frames.indexOf(f)))
        .append('title').text(f => `${f.year} · ${valueLabel(xKey,f.regional[xKey])} / ${valueLabel(yKey,f.regional[yKey])}`);
      trajectory.append('circle').attr('class', 'current-point').attr('cx', pointX(current)).attr('cy', pointY(current)).attr('r', 5)
        .append('title').text(String(current.year));
      d3.select('#trajectory-year').text(`Summer ${current.year} · ${xVar.name} ${valueLabel(xKey,current.regional[xKey])} / ${yVar.name} ${valueLabel(yKey,current.regional[yKey])}`);
    }

    return function update(next) {
      index = next;
      drawScene(frames[index].regional);
      drawSelection();
      drawEvidence();
      drawTrajectory();
    };
  };
})();
