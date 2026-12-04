import { setupYangtzeMap } from './yangtze-map.js';
import { fiveYearGroups, drawTrend, setupUptakeTrajectory } from './yangtze-trends.js?v=5';
import { setupCrossSection } from './yangtze-mechanism.js?v=5';
import { setupOutcomeMap } from './yangtze-stress.js?v=4';
import { setupWildlifeMarkers } from './yangtze-wildlife.js?v=5';

const d3 = window.d3;
const fixed = d3.format('.1f');
const percentChange = d3.format('+.0%');
const metrics = {
  co2: {
    label: 'CO₂ in the atmosphere', unit: 'ppm', color: '#526e88', view: 'trend',
    copy: 'Emissions add CO₂ to the atmosphere. Land and ocean absorb some of it, and the remainder builds up. This is NOAA’s observed global annual concentration.',
  },
  temperature: {
    label: 'Higher summer air temperature', unit: '°C', color: '#a64830', view: 'map',
    copy: 'More CO₂ traps more heat. Columns show how much warmer the selected summer was than each cell’s own 1981–2010 heat cutoff.',
  },
  transpiration: {
    label: 'Water leaving plants', unit: 'mm/JJA', color: '#40765b', view: 'trend',
    copy: 'Plants can transpire more when the air’s demand for water rises, provided their roots can keep up. When soil gets too dry, plants can close their stomata and this water loss can fall.',
  },
  soil: {
    label: 'Drier topsoil', unit: 'kg/m²', color: '#98734a', view: 'map',
    copy: 'When water lost to the air exceeds what rain replaces, the surface soil dries. Columns show the water shortfall in the upper 10 cm of soil.',
  },
  runoff: {
    label: 'Less water to feed rivers', unit: 'mm/JJA', color: '#2f7589', view: 'map',
    copy: 'Dry summers can leave less water to drain from the land into rivers. The columns locate low runoff, a proxy for river water supply. Rain, dams, and withdrawals also shape river flow.',
  },
  wildlife: {
    label: 'Aquatic wildlife loses habitat', view: 'wildlife',
    copy: 'When water gets low, shallow channels can no longer connect animals to deeper refuges. The historical sightings below illustrate earlier biodiversity losses with several documented drivers.',
  },
  feedback: {
    label: 'Dry land amplifies the heat', key: 'temperature', view: 'map',
    copy: 'Drier soils cool the land less through evaporation. More of the available energy goes into heating the surface and nearby air, which increases atmospheric drying demand again.',
  },
};

function bindPress(selection, handler) {
  return selection.on('click', handler).on('keydown', (event, d) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      handler(event, d);
    }
  });
}

function areaMean(values, cells) {
  const valid = cells.filter(d => Number.isFinite(values[d.index]));
  const weight = d => Math.cos(d.lat * Math.PI / 180);
  return d3.sum(valid, d => values[d.index] * weight(d)) / d3.sum(valid, weight);
}

function series(data, getValue) {
  return data.map(frame => ({ year: frame.year, value: getValue(frame) }));
}

function drawGreening(data, co2, geography) {
  const svg = d3.select('#map');
  const { cells, layer, tiles, x, y } = setupYangtzeMap(svg, data, geography, {
    left: 12, right: 748, top: 12, bottom: 373,
  });
  const lai = d3.scaleLinear([0, 2, 4, 6, 8], ['#edf1f4', '#c7d2df', '#93a9be', '#617a96', '#3d546f']).clamp(true);
  const maxGPP = Math.ceil(data.domains.gpp[1] / 100) * 100;
  const bubble = d3.scaleSqrt([0, maxGPP], [0, 11]).clamp(true);
  const rings = layer.append('g').attr('pointer-events', 'none').selectAll('circle').data(cells).join('circle')
    .attr('class', 'carbon-dot').attr('cx', d => x(d.lon)).attr('cy', d => y(d.lat));
  const gradient = svg.append('defs').append('linearGradient').attr('id', 'leaf-ramp');
  d3.range(9).forEach(n => gradient.append('stop').attr('offset', `${n * 12.5}%`).attr('stop-color', lai(n)));
  const key = svg.append('g').attr('transform', 'translate(571,24)').attr('class', 'chart-key')
    .attr('pointer-events', 'none');
  key.append('rect').attr('x', -10).attr('y', -10).attr('width', 174).attr('height', 119).attr('rx', 5);
  key.append('text').attr('class', 'key-title').attr('y', 8).text('Leaf area index');
  key.append('rect').attr('class', 'key-ramp').attr('y', 17).attr('width', 151).attr('height', 8).attr('fill', 'url(#leaf-ramp)');
  key.append('text').attr('class', 'key-tick').attr('y', 40).text('0');
  key.append('text').attr('class', 'key-tick').attr('x', 151).attr('y', 40).attr('text-anchor', 'end').text('8 m²/m²');
  key.append('text').attr('class', 'key-title').attr('y', 60).text('Gross carbon uptake');
  const symbols = key.selectAll('g').data([maxGPP / 4, maxGPP]).join('g')
    .attr('transform', (_, i) => `translate(${20 + i * 69},79)`);
  symbols.append('circle').attr('class', 'carbon-dot').attr('r', bubble);
  symbols.append('text').attr('class', 'key-tick').attr('x', 0).attr('y', 25)
    .attr('text-anchor', 'middle').text(d => d);
  key.append('text').attr('class', 'key-tick').attr('x', 151).attr('y', 91).attr('text-anchor', 'end').text('g C/m²');

  const frames = data.frames;
  const early = frames.slice(0, 30), late = frames.slice(-30);
  const byYear = new Map(frames.map(frame => [frame.year, frame]));
  const timeSeries = {
    lai: series(frames, frame => areaMean(frame.lai, cells)),
    gpp: series(frames, frame => frame.regional.gpp),
  };
  const selector = d3.select('#green-year').attr('min', frames[0].year).attr('max', frames.at(-1).year);
  const summary = d3.select('#green-detail');
  for (const [name, values] of Object.entries(timeSeries)) {
    const first = d3.mean(values.slice(0, 30), d => d.value);
    const last = d3.mean(values.slice(-30), d => d.value);
    d3.select(`#${name}-change`).text(percentChange(last / first - 1))
      .attr('title', `${fixed(first)} to ${fixed(last)}`);
  }
  const pairs = co2.flatMap(({ year, ppm }) => {
    const gpp = byYear.get(year)?.regional.gpp;
    return Number.isFinite(gpp) ? [{ year, ppm, gpp }] : [];
  });
  const updateTrajectory = setupUptakeTrajectory(d3.select('#co2-uptake'), pairs, year => update(year));
  const choices = d3.selectAll('[data-guess]').attr('aria-pressed', 'false');
  choices.on('click', function () {
    const picked = this;
    d3.select('#co2-reveal').property('hidden', false);
    choices.attr('aria-expanded', 'true').attr('aria-pressed', function () {
      return String(this === picked);
    });
  });

  let values;
  let currentPeriod;
  let activeCell;
  function readCell(cell) {
    activeCell = cell;
    summary.text(`${fixed(cell.lat)}°N, ${fixed(cell.lon)}°E · Leaf area ${fixed(values.lai[cell.index])} m²/m² · Gross uptake ${fixed(values.gpp[cell.index])} g C/m² per summer`);
    tiles.classed('is-cell-selected', d => d.index === cell.index);
  }
  tiles.attr('role', 'button').attr('tabindex', 0).on('pointerenter focus', (_, cell) => readCell(cell));
  bindPress(tiles, (_, cell) => readCell(cell));

  function update(year, period = null) {
    currentPeriod = period;
    const batch = period === 'early' ? early : late;
    values = period ? Object.fromEntries(['lai', 'gpp'].map(name => [
      name, d3.range(data.lat.length * data.lon.length).map(index => d3.mean(batch, frame => frame[name][index])),
    ])) : byYear.get(year);
    const label = period ? `${batch[0].year}–${batch.at(-1).year} mean` : year;
    selector.property('value', year);
    d3.select('#green-year-label').text(label);
    d3.selectAll('#green-periods button').attr('aria-pressed', function () {
      return String(this.dataset.period === currentPeriod);
    });
    tiles.attr('fill', d => Number.isFinite(values.lai[d.index]) ? lai(values.lai[d.index]) : null)
      .attr('aria-label', d => `See leaf area and uptake at ${fixed(d.lat)} north, ${fixed(d.lon)} east`);
    rings.attr('r', d => Number.isFinite(values.gpp[d.index]) ? bubble(values.gpp[d.index]) : 0);
    updateTrajectory(period ? null : year);
    if (activeCell) readCell(activeCell);
  }
  selector.on('input', event => update(Number(event.target.value)));
  d3.selectAll('#green-periods button').on('click', function () {
    const period = this.dataset.period;
    update(period === 'early' ? early.at(-1).year : late.at(-1).year, period);
  });
  d3.select('#greening-controls').property('hidden', false);
  update(late.at(-1).year, 'late');
  return cells;
}

function regionalContext(data, extra, geography, cells) {
  const years = [data.frames[0].year, data.frames.at(-1).year];
  const historical = new Map(data.frames.map(frame => [frame.year, frame]));
  const hydrology = new Map(extra.frames.map(frame => [frame.year, frame]));
  const co2 = series(extra.co2, frame => frame.ppm);
  const observed = new Map(co2.map(point => [point.year, point.value]));
  const mean = (year, key) => hydrology.get(year)?.[key]?.mean ?? historical.get(year).regional[key];
  const grid = (year, key) => hydrology.get(year)?.[key]?.grid ?? historical.get(year)[key];
  const variables = ['temperature', 'soil', 'runoff', 'transpiration'];
  const annual = Object.fromEntries(variables.map(key => [key, series(data.frames, frame => mean(frame.year, key))]));
  annual.co2 = co2;
  const groups = Object.fromEntries(Object.entries(annual).map(([key, points]) => [key, fiveYearGroups(points)]));
  const ranges = Object.fromEntries(variables.map(key => [
    key, d3.scaleLinear().domain(d3.extent(data.frames, frame => mean(frame.year, key))).nice(3).domain(),
  ]));

  const scene = setupCrossSection(d3.select('#cross-section'), ranges, selectMetric);
  const showOutcome = setupOutcomeMap(d3.select('#metric-outcome'), geography, data, cells, grid);
  const showWildlifeYear = setupWildlifeMarkers(selectYear);
  const buttons = d3.selectAll('[data-effect]').attr('aria-controls', 'effect-panel').on('click', function () {
    selectMetric(this.dataset.effect);
    const panel = document.getElementById('effect-panel');
    const heading = panel.querySelector('h3').getBoundingClientRect();
    if (heading.top < 8 || heading.bottom > window.innerHeight) panel.scrollIntoView({ block: 'nearest' });
  });
  const sliders = d3.selectAll('#context-year, #field-year').attr('min', years[0]).attr('max', years[1])
    .on('input', event => selectYear(Number(event.target.value)));
  const outcome = d3.select('#metric-outcome-panel');
  const trend = d3.select('#metric-trend-panel');
  const wildlife = d3.select('#wildlife-link');
  let selected = 'temperature';
  let year = Math.max(years[0], Math.min(years[1], 2013));

  function selectMetric(key) {
    selected = key;
    renderField();
  }

  function selectYear(next) {
    year = next;
    sliders.property('value', year).attr('aria-valuetext', String(year));
    d3.selectAll('#field-year-label, #context-year-label').text(year);
    showWildlifeYear(year);
    renderTrend('co2', '#co2-trend', '#co2-period-value');
    d3.select('#context-co2').text(observed.has(year) ? `${fixed(observed.get(year))} ppm` : 'NOAA series begins in 1979');
    renderField();
  }

  function renderTrend(key, chart, readout) {
    const metric = metrics[key];
    const svg = d3.select(chart).attr('aria-label', `${metric.label}: yearly values and non-overlapping five-year averages`);
    const group = drawTrend(svg, groups[key], { ...metric, annual: annual[key], focus: year, onYear: selectYear });
    const text = group
      ? `${group.start}–${group.end} mean · ${fixed(group.value)} ${metric.unit}`
      : Number.isFinite(annual[key].find(point => point.year === year)?.value)
        ? `${year} is shown in the annual series only.`
        : 'No value for the selected year.';
    d3.select(readout).text(text);
  }

  function renderField() {
    const metric = metrics[selected];
    const key = metric.key ?? selected;
    const values = Object.fromEntries(Object.keys(ranges).map(key => [key, mean(year, key)]));
    values.co2 = observed.get(year);
    scene(values, key, year);
    buttons.attr('aria-pressed', function () { return String(this.dataset.effect === selected); });
    d3.select('#metric-title').text(metric.label);
    d3.select('#metric-copy').text(metric.copy);
    const latest = key === 'co2' ? values.co2 : values[key];
    d3.select('#metric-value').text(Number.isFinite(latest) ? `${fixed(latest)} ${metrics[key].unit}` : '');
    outcome.property('hidden', metric.view !== 'map');
    trend.property('hidden', metric.view === 'wildlife');
    wildlife.property('hidden', metric.view !== 'wildlife');
    if (metric.view === 'map') showOutcome(key, year);
    if (metric.view !== 'wildlife') renderTrend(key, '#metric-history', '#metric-period-value');
  }

  selectYear(year);
}

try {
  const [data, extra, basin, world] = await Promise.all([
    d3.json('yangtze.json'), d3.json('yangtze-context.json'),
    d3.json('yangtze-basin.geojson'), d3.json('world.geojson'),
  ]);
  if (data.frames.length !== extra.frames.length || data.frames.some((d, i) => d.year !== extra.frames[i].year)) {
    throw new Error('Climate and hydrology years do not align.');
  }
  const geography = { basin, world };
  const cells = drawGreening(data, extra.co2, geography);
  regionalContext(data, extra, geography, cells);
  d3.select('#status').text('Historical CESM2 land simulation · June–August · 1850–2015');
} catch (error) {
  d3.select('#status').text(`Unable to load the Yangtze data. ${error.message}`);
  console.error(error);
}
