import { setupYangtzeMap } from './yangtze-map.js';
import { drawTrend, fiveSummerMean, periodMeans, setupUptakeTrajectory } from './yangtze-trends.js';
import { setupCrossSection } from './yangtze-mechanism.js';
import { createStressModel, defaultCutoffs, dryPercentiles, hotPercentiles, setupStressMap } from './yangtze-stress.js';

const d3 = window.d3;
const fixed = d3.format('.1f');
const percentChange = d3.format('+.0%');
const metrics = {
  runoff: {
    label: 'Total runoff', unit: 'mm/JJA', color: '#297185', palette: d3.interpolateBlues,
    copy: 'This is the water that leaves each land grid cell, including drainage through the soil. Rain replenishes the basin. Drier summers or higher evaporative losses can leave less water to run off, though storms, storage, and water management also shape downstream flows.',
  },
  surfaceTemperature: {
    label: 'Land-surface temperature', unit: '°C', color: '#aa492d', palette: d3.interpolateOranges,
    copy: 'The soil color shows the temperature of the land surface. When water is scarce, less energy can go into evaporation and more can heat the ground and nearby air.',
  },
  soil: {
    label: 'Surface soil moisture', unit: 'kg/m²', color: '#197882', palette: d3.interpolateGnBu,
    copy: 'The filled circles show water stored in the upper 10 cm of soil. When that layer dries, shallow-rooted plants have less water available. Access to deeper water varies by plant and soil.',
  },
  transpiration: {
    label: 'Plant transpiration', unit: 'mm/JJA', color: '#40765b', palette: d3.interpolateGreens,
    copy: 'Water leaving leaves can cool the surface. When soil dries or the air is very dry, plants can close their stomata, reducing both water loss and the CO₂ entering leaves for photosynthesis.',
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
  const reveal = d3.select('#reveal-co2');
  const evidence = d3.select('#co2-reveal');
  reveal.on('click', () => {
    const visible = evidence.property('hidden');
    evidence.property('hidden', !visible);
    reveal.attr('aria-expanded', String(visible)).text(visible ? 'Hide the explanation' : 'What drove the increase?');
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
  const first = data.frames[0].year;
  const last = data.frames.at(-1).year;
  const frames = new Map(data.frames.map(frame => [frame.year, frame]));
  const newFrames = new Map(extra.frames.map(frame => [frame.year, frame]));
  const mean = (year, key) => newFrames.get(year)?.[key]?.mean ?? frames.get(year).regional[key];
  const grid = (year, key) => newFrames.get(year)?.[key]?.grid ?? frames.get(year)[key];
  const times = Object.fromEntries(Object.keys(metrics).map(key => [
    key, series(data.frames, frame => mean(frame.year, key)),
  ]));
  const averaged = new Map([3, 5].map(length => [
    length, Object.fromEntries(Object.entries(times).map(([key, points]) => [key, periodMeans(points, length)])),
  ]));
  const period = d3.select('#metric-average');
  const ranges = Object.fromEntries(Object.entries(times).map(([key, values]) => [
    key, d3.scaleLinear().domain(d3.extent(values, d => d.value)).nice(3).domain(),
  ]));
  const limits = new Map();
  const co2 = series(extra.co2, frame => frame.ppm);
  const firstObserved = co2[0].year;
  const lastObserved = co2.at(-1).year;
  const air = fiveSummerMean(series(data.frames, frame => frame.regional.temperature))
    .filter(point => point.year >= firstObserved && point.year <= lastObserved);

  const stress = createStressModel(data, cells);
  const field = d3.select('#cross-section');
  const scene = setupCrossSection(field, ranges, selectMetric, selectYear);
  const mini = setupYangtzeMap(d3.select('#metric-map'), data, geography, {
    left: 2, right: 363, top: 2, bottom: 153,
  }, { mini: true });
  let selected = 'runoff';
  let year = stress.example;
  let chartYear = Math.max(firstObserved, Math.min(lastObserved, year));

  function cutoff(selector, values, chosen) {
    const select = d3.select(selector);
    select.selectAll('option').data(values).join('option').attr('value', d => d)
      .text(d => `${Math.round(d * 100)}th percentile`);
    return select.property('value', chosen).on('change', renderStress);
  }

  const hot = cutoff('#hot-threshold', hotPercentiles, defaultCutoffs.hot);
  const dry = cutoff('#dry-threshold', dryPercentiles, defaultCutoffs.dry);
  const detail = d3.select('#stress-detail');
  const drawBars = setupStressMap(d3.select('#stress-map'), geography, data, stress, item => {
    const note = {
      neither: 'Within both thresholds', 'heat-only': 'Above heat threshold only',
      'dry-only': 'Below moisture threshold only', compound: 'Crossed both thresholds',
    };
    detail.text(`${fixed(item.lat)}°N, ${fixed(item.lon)}°E · ${note[item.category]} · Air ${fixed(item.air)} °C (cutoff ${fixed(item.hotCutoff)} °C) · Soil water ${fixed(item.soil)} kg/m² (cutoff ${fixed(item.dryCutoff)} kg/m²)`);
  });

  d3.select('#context-year').attr('min', firstObserved).attr('max', lastObserved)
    .on('input', event => selectYear(Number(event.target.value)));
  d3.selectAll('#field-year, #stress-year').attr('min', first).attr('max', last)
    .on('input', event => selectYear(Number(event.target.value)));
  period.on('change', renderField);

  function selectMetric(key) {
    selected = key;
    renderField();
  }

  function selectYear(next) {
    year = next;
    d3.selectAll('#field-year, #stress-year').property('value', year);
    d3.selectAll('#field-year-label, #stress-year-label').text(year);
    if (year >= firstObserved && year <= lastObserved) chartYear = year;
    renderContext();
    renderField();
    renderStress();
  }

  function renderContext() {
    d3.select('#context-year').property('value', chartYear);
    d3.select('#context-year-label').text(chartYear);
    const co2Point = co2.find(point => point.year === chartYear);
    const airPoint = air.find(point => point.year === chartYear);
    const chartFocus = { focus: chartYear, onYear: selectYear };
    drawTrend(d3.select('#co2-trend'), co2, { ...chartFocus, unit: 'ppm', color: '#526e88' });
    drawTrend(d3.select('#temperature-trend'), air, { ...chartFocus, unit: '°C', color: '#a34a32' });
    d3.select('#context-co2').text(co2Point ? `${co2Point.value.toFixed(1)} ppm` : 'No observation');
    d3.select('#context-temperature').text(airPoint ? `${fixed(airPoint.value)} °C` : 'No data');
    d3.select('#context-span').text(`Paired period ${firstObserved}–${lastObserved}. Air temperature uses a centered five-summer average.`);
  }

  function renderField() {
    const metric = metrics[selected];
    const values = Object.fromEntries(Object.keys(metrics).map(key => [key, mean(year, key)]));
    scene(values, selected, year);
    d3.select('#metric-title').text(metric.label);
    d3.select('#metric-copy').text(metric.copy);
    d3.select('#metric-value').text(`${fixed(values[selected])} ${metric.unit}`);
    const length = Number(period.property('value'));
    const history = d3.select('#metric-history').attr('aria-label', `${metric.label}, means in ${length}-summer periods`);
    d3.select('#metric-average-caption').text(`Means in ${length}-summer periods`);
    const early = d3.mean(times[selected].slice(0, 30), point => point.value);
    const late = d3.mean(times[selected].slice(-30), point => point.value);
    d3.select('#metric-period').text(`1850–1879 mean: ${fixed(early)} · 1986–2015 mean: ${fixed(late)} ${metric.unit}`);
    drawTrend(history, averaged.get(length)[selected], {
      ...metric, focus: year, years: [first, last], smooth: true, onYear: selectYear,
    });
    if (!limits.has(selected)) {
      const values = Array.from(frames.keys()).flatMap(year => grid(year, selected)).filter(Number.isFinite);
      limits.set(selected, [d3.quantile(values, 0.02), d3.quantile(values, 0.98)]);
    }
    const extent = limits.get(selected);
    const scale = d3.scaleSequential(extent, metric.palette).clamp(true);
    const currentGrid = grid(year, selected);
    d3.select('#metric-map').attr('aria-label', `Distribution of ${metric.label} in summer ${year}`);
    mini.tiles.attr('fill', d => Number.isFinite(currentGrid[d.index]) ? scale(currentGrid[d.index]) : null)
      .selectAll('title').data(d => [d]).join('title')
      .text(d => `${fixed(d.lat)}°N, ${fixed(d.lon)}°E · ${fixed(currentGrid[d.index])} ${metric.unit}`);
    d3.select('#metric-map-note').text(`Map scale: ${fixed(extent[0])}–${fixed(extent[1])} ${metric.unit}. Darker cells indicate larger values.`);
  }

  function renderStress() {
    const items = stress.conditions(frames.get(year), Number(hot.property('value')), Number(dry.property('value')));
    drawBars(items);
    const total = stress.area(items);
    const share = category => d3.format('.1%')(total ? stress.area(items.filter(d => d.category === category)) / total : 0);
    d3.select('#stress-summary').text(`Basin area · Heat only ${share('heat-only')} · Dry only ${share('dry-only')} · Both ${share('compound')}`);
    detail.text('Select a cell to read temperature, soil moisture, and both local thresholds.');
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
