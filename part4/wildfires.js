const d3 = window.d3;
const disclosure = document.querySelector('#wildfire-story');
const status = document.querySelector('#wildfire-status');

async function loadWildfires() {
  if (!disclosure.open) return;
  disclosure.removeEventListener('toggle', loadWildfires);
  status.textContent = 'Loading the wildfire archive and weather data…';
  try {
    const [catalog, geography] = await Promise.all([
      d3.json('./los-angeles-wildfires.json'),
      d3.json('./la-county-context.geojson'),
    ]);
    setupExplorer(catalog, geography);
    status.textContent = '';
  } catch (error) {
    status.textContent = 'Could not load the wildfire data. Reopen the card to try again.';
    disclosure.addEventListener('toggle', loadWildfires);
    console.error(error);
  }
}
disclosure.addEventListener('toggle', loadWildfires);
if (disclosure.open) loadWildfires();

function setupExplorer(catalog, geography) {
  const parse = d3.utcParse('%Y-%m-%d');
  const formatDate = d3.utcFormat('%b %d, %Y');
  const fullDate = d3.utcFormat('%B %d, %Y');
  const acres = d3.format(',.0f');
  const startDate = parse(catalog.weather[0].date);
  const weather = catalog.weather.map(row => ({ ...row, day: parse(row.date) }));
  const dayIndex = day => d3.utcDay.count(startDate, d3.utcDay.round(day));
  const fires = catalog.fires.map(record => ({ ...record, day: parse(record.date), index: dayIndex(parse(record.date)) }));
  const range = d3.select('#fire-date').attr('max', weather.length - 1);
  const dateLabel = d3.select('#fire-date-value');
  const map = d3.select('#fire-map');
  const timeline = d3.select('#fire-timeline');
  const incidentColor = '#b95433';
  const radius = d3.scaleSqrt([0, d3.max(fires, fire => fire.acres)], [0, 20]);
  const lineX = d3.scaleUtc().range([43, 579]);
  let index = dayIndex(parse('2025-01-07'));
  let selectedId = fires.find(fire => fire.date === '2025-01-07' && fire.title === 'Eaton Fire').id;

  function fireLabel(fire) {
    return fire.title + ', ' + formatDate(fire.day) + ', ' + acres(fire.acres) + ' acres';
  }

  function selectFire(fire) {
    index = fire.index;
    selectedId = fire.id;
    update();
  }

  function controlMarks(marks) {
    return marks.attr('role', 'button').attr('tabindex', 0).attr('aria-label', fireLabel)
      .on('click', (event, fire) => { event.stopPropagation(); selectFire(fire); })
      .on('keydown', (event, fire) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          selectFire(fire);
        }
      });
  }

  const timeX = d3.scaleUtc([weather[0].day, weather.at(-1).day], [25, 825]);
  const laneEnds = [];
  const lanes = fires.map(fire => {
    const x = timeX(fire.day);
    const openLane = laneEnds.findIndex(previous => x - previous > 12);
    const lane = openLane < 0 ? laneEnds.length : openLane;
    laneEnds[lane] = x;
    return lane;
  });
  const axisY = 15 + 12 * laneEnds.length;
  timeline.attr('viewBox', '0 0 850 ' + (axisY + 29));
  const windowBand = timeline.append('rect').attr('class', 'fire-window-band').attr('y', 4).attr('height', axisY - 4);
  timeline.append('g').attr('class', 'axis').attr('transform', 'translate(0,' + axisY + ')')
    .call(d3.axisBottom(timeX).tickValues(d3.utcYear.every(2).range(startDate, weather.at(-1).day))
      .tickFormat(d3.utcFormat('%Y')).tickSizeOuter(0));
  const timelineDots = controlMarks(timeline.append('g').selectAll('circle').data(fires).join('circle')
    .attr('class', 'fire-timeline-dot').attr('r', 5).attr('cx', fire => timeX(fire.day))
    .attr('cy', (_, i) => axisY - 12 - lanes[i] * 12));
  timelineDots.append('title').text(fireLabel);
  const timelineGuide = timeline.append('line').attr('class', 'fire-date-guide')
    .attr('y1', 4).attr('y2', axisY).attr('pointer-events', 'none');
  timeline.on('click', event => {
    index = Math.max(0, Math.min(weather.length - 1, dayIndex(timeX.invert(d3.pointer(event, timeline.node())[0]))));
    selectedId = null;
    update();
  });

  function weatherChart(selector, key, domain, unit) {
    const chart = d3.select(selector);
    const y = d3.scaleLinear(domain, [108, 12]).nice(4);
    chart.append('g').attr('class', 'city-grid').attr('transform', 'translate(43,0)')
      .call(d3.axisLeft(y).ticks(4).tickSize(-536).tickFormat(() => ''));
    chart.append('g').attr('class', 'axis').attr('transform', 'translate(43,0)')
      .call(d3.axisLeft(y).ticks(4).tickSizeOuter(0).tickFormat(v => v + unit));
    const axis = chart.append('g').attr('class', 'axis').attr('transform', 'translate(0,108)');
    const line = d3.line().defined(row => Number.isFinite(row[key])).x(row => lineX(row.day)).y(row => y(row[key]));
    const trace = chart.append('path').attr('class', 'fire-weather-line').attr('data-measure', key);
    const guide = chart.append('line').attr('class', 'fire-date-guide').attr('y1', 12).attr('y2', 108);
    const cursor = chart.append('circle').attr('class', 'fire-weather-cursor').attr('data-measure', key).attr('r', 3.6);
    return (window, day) => {
      axis.call(d3.axisBottom(lineX).ticks(5).tickSizeOuter(0).tickFormat(d3.utcFormat('%b %d')));
      trace.datum(window).attr('d', line);
      guide.attr('x1', lineX(day.day)).attr('x2', lineX(day.day));
      cursor.attr('cx', lineX(day.day)).attr('cy', y(day[key]));
    };
  }

  const tempDomain = d3.extent(weather, row => row.temperature);
  const drawTemperature = weatherChart('#fire-temperature', 'temperature', tempDomain, '°');
  const drawHumidity = weatherChart('#fire-humidity', 'humidity', [0, 100], '%');

  const mapX = d3.scaleLinear([-119.72, -116.89], [12, 443]);
  const mapY = d3.scaleLinear([33.63, 35.10], [289, 18]);
  const path = d3.geoPath(d3.geoTransform({
    point(lon, lat) { this.stream.point(mapX(lon), mapY(lat)); },
  }));
  map.append('defs').append('clipPath').attr('id', 'fire-map-window')
    .append('rect').attr('x', 6).attr('y', 6).attr('width', 443).attr('height', 289);
  const backdrop = map.append('g').attr('clip-path', 'url(#fire-map-window)');
  backdrop.append('rect').attr('x', 6).attr('y', 6).attr('width', 443).attr('height', 289).attr('class', 'fire-map-water');
  backdrop.append('g').selectAll('path').data(geography.features).join('path')
    .attr('d', path).attr('fill-rule', 'evenodd')
    .attr('class', feature => feature.properties.name === 'Los Angeles' ? 'fire-map-county focus-county' : 'fire-map-county');
  const points = backdrop.append('g');
  const places = [
    { name: 'Los Angeles', lon: -118.244, lat: 34.053, labelY: 13 },
    { name: 'Burbank weather', lon: catalog.weatherGrid.lon, lat: catalog.weatherGrid.lat, labelY: -7 },
  ];
  const labels = backdrop.append('g').attr('class', 'fire-map-label').selectAll('g').data(places).join('g')
    .attr('transform', p => 'translate(' + mapX(p.lon) + ',' + mapY(p.lat) + ')');
  labels.append('circle').attr('r', 2.2);
  labels.append('text').attr('x', 5).attr('y', p => p.labelY).text(p => p.name);

  const sizeKey = map.append('g').attr('class', 'fire-map-key').attr('aria-label', 'Circle area scale');
  sizeKey.append('text').attr('x', 12).attr('y', 310).text('Acres burned');
  const guideMarks = sizeKey.selectAll('g').data([1_000, 10_000, 50_000]).join('g')
    .attr('transform', (_, i) => 'translate(' + (98 + i * 107) + ',304)');
  guideMarks.append('circle').attr('r', radius).attr('fill', incidentColor).attr('opacity', '.55');
  guideMarks.append('text').attr('x', size => radius(size) + 6).attr('dy', '.35em').text(size => acres(size));

  function update() {
    range.property('value', index).attr('aria-valuetext', fullDate(weather[index].day));
    const day = weather[index];
    const start = Math.max(0, index - 30);
    const end = Math.min(weather.length - 1, index + 30);
    const visibleWeather = weather.slice(start, end + 1);
    const recent = fires.filter(fire => fire.index >= start && fire.index <= end);
    const selected = recent.find(fire => fire.id === selectedId) || recent.find(fire => fire.index === index);
    selectedId = selected?.id;

    dateLabel.property('value', fullDate(day.day));
    const first = visibleWeather[0].day;
    const last = visibleWeather.at(-1).day;
    d3.select('#fire-window').text(formatDate(first) + ' – ' + formatDate(last));
    d3.select('#fire-temp-value').text(d3.format('.1f')(day.temperature) + ' °C');
    d3.select('#fire-humidity-value').text(d3.format('.0f')(day.humidity) + '%');
    lineX.domain([first, last]);
    drawTemperature(visibleWeather, day);
    drawHumidity(visibleWeather, day);
    windowBand.attr('x', timeX(first)).attr('width', timeX(last) - timeX(first));
    timelineGuide.attr('x1', timeX(day.day)).attr('x2', timeX(day.day));
    timelineDots.classed('is-visible', fire => fire.index >= start && fire.index <= end)
      .attr('aria-pressed', fire => fire.id === selectedId);

    const mapDots = controlMarks(points.selectAll('g').data(d3.sort(recent, fire => -fire.acres), fire => fire.id)
      .join(enter => {
        const group = enter.append('g').attr('class', 'fire-map-dot');
        group.append('circle').attr('fill', 'transparent').attr('r', fire => Math.max(9, radius(fire.acres))).attr('pointer-events', 'all');
        group.append('circle').attr('class', 'fire-acreage').attr('r', fire => radius(fire.acres)).attr('fill', incidentColor);
        group.append('title').text(fireLabel);
        return group;
      })
      .attr('transform', fire => 'translate(' + mapX(fire.lon) + ',' + mapY(fire.lat) + ')')
      .attr('aria-pressed', fire => fire.id === selectedId));
    mapDots.filter(fire => fire.id === selectedId).raise();

    const readout = d3.select('#fire-readout').text('');
    if (selected) {
      readout.append('a').attr('href', selected.url).text(selected.title);
      readout.append('span').text(' · ' + formatDate(selected.day) + ' · ' + acres(selected.acres) + ' acres');
    } else {
      readout.text(recent.length ? 'No listed fire started on this date. Select a nearby start below.'
        : 'No listed fires started in this date window.');
    }
    d3.select('#fire-nearby').selectAll('button').data(recent, fire => fire.id).join('button')
      .attr('type', 'button').attr('aria-label', fireLabel).attr('aria-pressed', fire => fire.id === selectedId)
      .text(fire => fire.title).on('click', (_, fire) => selectFire(fire));
  }

  range.on('input', event => {
    index = Number(event.target.value);
    selectedId = null;
    update();
  });
  d3.select('#wildfire-evidence').property('hidden', false);
  update();
}
