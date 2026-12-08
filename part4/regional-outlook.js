import { FIRST_YEAR, LAST_YEAR, readFutureYear } from './future-year.js';

const d3 = window.d3;
const root = d3.select('[data-outlook]');
const get = selector => root.select(selector);
const pathways = [
  {id: 'ssp585', code: 'SSP5-8.5', label: 'Very high emissions', color: '#a33037', dash: null, note: 'Continued high emissions bring more warming and higher coastal water.'},
  {id: 'ssp370', code: 'SSP3-7.0', label: 'High emissions', color: '#a75925', dash: '9 4', note: 'Heat and water pressures evolve differently across places.'},
  {id: 'ssp245', code: 'SSP2-4.5', label: 'Intermediate emissions', color: '#75601b', dash: '3 4', note: 'Lower emissions limit some pressures. The local curves show what remains.'},
  {id: 'ssp126', code: 'SSP1-2.6', label: 'Low emissions', color: '#157078', dash: '11 4 2 4', note: 'Stronger cuts limit warming. Local soil moisture and coastal water still vary.'},
];

const heat = {unit: '°C', fill: '#be482f', description: 'Projected mean air temperature.'};
const soil = {unit: 'kg/m²', fill: '#18796c', dry: '#986124', description: 'Projected water in the top 10 cm of soil.'};
const carbon = {title: 'Net land carbon exchange', unit: 'g C/m²/yr', signed: true, digits: 0,
  description: 'Positive values mean net uptake. Negative values mean net release.'};
const metrics = {
  globalCO2: {title: 'Global atmospheric CO₂', unit: 'ppm', digits: 0, description: 'Annual global mean concentration.'},
  californiaHeat: {...heat, title: 'California air temperature'},
  californiaSoil: {...soil, title: 'California surface soil moisture'},
  yangtzeSoil: {...soil, title: 'Yangtze River Basin surface soil moisture'},
  koreaHeat: {...heat, title: 'South Korea air temperature', fill: '#a63e63'},
  australiaHeat: {...heat, title: 'Australia air temperature', fill: '#a2512f'},
  europeSoil: {...soil, title: 'Surface soil moisture in the European study area', fill: '#46658b'},
  arcticHeat: {...heat, title: 'Arctic air temperature', fill: '#536392'},
  usWetMonths: {title: 'Wettest-month rainfall in the eastern U.S.', unit: 'mm', digits: 0, fill: '#1c6692',
    description: 'Mean precipitation total in the wettest month of the year.'},
  manilaSea: {title: 'Manila Bay relative sea level', unit: 'cm', fill: '#68439a',
    description: 'Projected median water level above the 1995–2014 local datum.'},
  amazonCarbon: carbon,
  congoCarbon: carbon,
  borneoCarbon: carbon,
};

const regions = [
  {id: 'california', name: 'California', point: [-120, 37], offset: [-12, -13], keys: ['californiaHeat', 'californiaSoil']},
  {id: 'easternUS', name: 'Eastern U.S.', point: [-80, 35], offset: [18, 21], keys: ['usWetMonths']},
  {id: 'amazon', name: 'Brazilian Amazon', point: [-61, -7], offset: [-8, 17], keys: ['amazonCarbon']},
  {id: 'congo', name: 'Congo Basin', point: [23, -1], offset: [-14, 16], keys: ['congoCarbon']},
  {id: 'europe', name: 'Europe', point: [17, 49], offset: [12, 17], keys: ['europeSoil']},
  {id: 'arctic', name: 'Arctic', point: [-19, 72], offset: [13, -8], keys: ['arcticHeat']},
  {id: 'yangtze', name: 'Yangtze Basin', point: [109, 30], offset: [-17, 14], keys: ['yangtzeSoil']},
  {id: 'korea', name: 'South Korea', point: [127.8, 36.3], offset: [16, -8], keys: ['koreaHeat']},
  {id: 'manila', name: 'Manila Bay', point: [120.97, 14.58], offset: [18, 9], keys: ['manilaSea']},
  {id: 'borneo', name: 'Borneo', point: [114, .5], offset: [-14, 16], keys: ['borneoCarbon']},
  {id: 'australia', name: 'Australia', point: [135, -27], offset: [9, 15], keys: ['australiaHeat']},
];

let year = readFutureYear(location.search);
let current = pathways[0];
let californiaMetric = 'californiaHeat';
let hovered = null;
let focused = null;
let pinned = null;
let frame = 0;

const layer = get('#projection-map');
const chart = get('#regional-chart');
const projection = d3.geoNaturalEarth1().fitExtent([[12, 3], [1188, 578]], {type: 'Sphere'});
const geoPath = d3.geoPath(projection);
const [data, world] = await Promise.all([
  d3.json(new URL('./regional-outlook.json', import.meta.url)),
  d3.json(new URL('./world.geojson', import.meta.url)),
]);
const geography = new Map(data.geography.features.map(feature => [feature.id, feature]));
geography.set('arctic', d3.geoCircle().center([0, 90]).radius(23.5)());
const chartData = Object.fromEntries(Object.entries(data.series).map(([key, runs]) => [key,
  pathways.map(pathway => {
    const raw = runs[pathway.id];
    const points = key === 'manilaSea' ? raw.map(d => ({year: d.year, value: d.median})) :
      data.years.map((period, i) => ({year: period, value: raw[i]}));
    const first = valueAt({points}, FIRST_YEAR);
    return {...pathway, points: [{year: FIRST_YEAR, value: first}, ...points.filter(d => d.year > FIRST_YEAR)]};
  }),
]));

const carbonMax = Math.max(1, d3.max(['amazonCarbon', 'congoCarbon', 'borneoCarbon']
  .flatMap(key => chartData[key].flatMap(run => run.points.map(d => Math.abs(d.value))))) ?? 0);
function valueAt(run, selectedYear) {
  const i = d3.bisector(d => d.year).left(run.points, selectedYear);
  const next = run.points[i];
  if (next?.year === selectedYear) return next.value;
  const prev = run.points[i - 1];
  return prev && next ? d3.interpolateNumber(prev.value, next.value)((selectedYear - prev.year) / (next.year - prev.year)) : null;
}

const colorRanges = new Map(Object.entries(chartData).map(([key, runs]) =>
  [key, d3.extent(runs.flatMap(run => run.points.map(d => d.value)).filter(Number.isFinite))]
));

const activeRun = key => chartData[key].find(run => run.id === current.id);
const metricFor = region => !region ? 'globalCO2' : region.id === 'california' ? californiaMetric : region.keys[0];
const activeRegion = () => hovered ?? focused ?? pinned;

function number(value, metric) {
  if (!Number.isFinite(value)) return '—';
  const precision = metric.digits ?? 1;
  const rounded = Math.abs(value) < .5 * 10 ** -precision ? 0 : value;
  return `${d3.format(`${metric.signed && rounded !== 0 ? '+' : ''},.${precision}f`)(rounded)}${metric.unit === '%' ? '' : ' '}${metric.unit}`;
}

const sphere = {type: 'Sphere'};
const defs = layer.append('defs');
defs.append('clipPath').attr('id', 'outlook-globe').append('path').datum(sphere).attr('d', geoPath);
const haze = defs.append('linearGradient').attr('id', 'outlook-haze').attr('x2', 0).attr('y2', 1);
haze.append('stop').attr('offset', '0%').attr('stop-color', '#5e5346').attr('stop-opacity', .67);
haze.append('stop').attr('offset', '65%').attr('stop-color', '#867d6e').attr('stop-opacity', 0);
const glow = defs.append('radialGradient').attr('id', 'outlook-sun').attr('cx', '.67').attr('cy', '.15').attr('r', '.44');
glow.append('stop').attr('offset', '0%').attr('stop-color', '#f6da8e').attr('stop-opacity', .68);
glow.append('stop').attr('offset', '100%').attr('stop-color', '#f6da8e').attr('stop-opacity', 0);
layer.append('path').datum(sphere).attr('class', 'outlook-ocean').attr('d', geoPath);
layer.append('g').selectAll('path').data(world.features).join('path').attr('class', 'outlook-land').attr('d', geoPath);
const atmosphere = layer.append('g').attr('clip-path', 'url(#outlook-globe)').attr('aria-hidden', 'true');
const mist = atmosphere.append('rect').attr('class', 'sky-effect').attr('width', 1200).attr('height', 580).attr('fill', 'url(#outlook-haze)');
const sunlight = atmosphere.append('rect').attr('class', 'sky-effect').attr('width', 1200).attr('height', 580).attr('fill', 'url(#outlook-sun)');

const marks = layer.append('g').attr('aria-label', 'Regional indicators').selectAll('g').data(regions, d => d.id).join('g')
  .attr('class', 'outlook-mark').attr('data-place', d => d.id).attr('role', 'button').attr('tabindex', 0)
  .on('pointerenter', (event, region) => {
    if (event.pointerType === 'touch') return;
    hovered = region;
    renderSelection();
  })
  .on('pointerleave', (_, region) => {
    if (hovered !== region) return;
    hovered = null;
    renderSelection();
  })
  .on('focus', (event, region) => {
    if (!event.currentTarget.matches(':focus-visible')) return;
    focused = region;
    renderSelection();
  })
  .on('blur', () => { focused = null; renderSelection(); })
  .on('click', (_, region) => pin(region))
  .on('keydown', (event, region) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    pin(region);
  });
marks.append('title');
marks.filter(d => geography.has(d.id)).append('path').attr('class', 'outlook-shape')
  .attr('d', d => geoPath(geography.get(d.id)));
marks.filter(d => !geography.has(d.id)).append('circle').attr('class', 'outlook-shape')
  .attr('r', 5).attr('transform', d => `translate(${projection(d.point)})`);
marks.append('circle').attr('class', 'outlook-target').attr('r', 12)
  .attr('transform', d => `translate(${projection(d.point)})`);
marks.append('text').attr('class', 'mark-name').attr('transform', ({point, offset}) => {
  const [x, y] = projection(point);
  return `translate(${x + offset[0]},${y + offset[1]})`;
}).attr('text-anchor', d => d.offset[0] < 0 ? 'end' : 'start').text(d => d.name);

get('#region-search').selectAll('option.place').data(regions).join('option').attr('class', 'place')
  .attr('value', d => d.id).text(d => d.name);
get('#region-search').on('change', event => {
  hovered = focused = null;
  pinned = regions.find(region => region.id === event.currentTarget.value) ?? null;
  renderSelection();
});
get('#trend-reset').on('click', () => {
  hovered = focused = pinned = null;
  get('#region-search').node().focus({preventScroll: true});
  renderSelection();
});

function pin(region) {
  pinned = region === pinned ? null : region;
  renderSelection();
}

function fillFor(key, value) {
  if (!Number.isFinite(value)) return '#aab2a3';
  const metric = metrics[key];
  if (metric === carbon) {
    if (value === 0) return '#aab2a3';
    const target = value > 0 ? '#b82d39' : '#282421';
    return d3.interpolateLab('#f4ead6', target)(.34 + .66 * Math.min(Math.abs(value) / carbonMax, 1));
  }
  const range = colorRanges.get(key);
  const intensity = d3.scaleLinear(range, [.16, .95]).clamp(true)(value);
  return d3.interpolateLab(metric.dry ?? '#f4ead6', metric.fill)(intensity);
}

function updateMap() {
  const ppm = valueAt(activeRun('globalCO2'), year);
  const hazeAmount = d3.scaleLinear([400, 1135], [.12, .78]).clamp(true)(ppm);
  mist.style('opacity', hazeAmount);
  sunlight.style('opacity', (1 - hazeAmount) * .78);
  get('#global-co2').text(`Global CO₂ · ${number(ppm, metrics.globalCO2)}`);
  marks.each(function(region) {
    const key = metricFor(region);
    const metric = metrics[key];
    const value = valueAt(activeRun(key), year);
    const reading = number(value, metric);
    const label = `${region.name} · ${metric.title} · ${reading}`;
    const group = d3.select(this);
    group.attr('aria-label', label).attr('data-metric', key);
    group.select('title').text(label);
    group.select('.outlook-shape').attr('fill', fillFor(key, value));
  });
}

function drawChart(metric, runs) {
  const width = Math.max(320, Math.round(chart.node().clientWidth));
  const height = Math.max(112, Math.round(chart.node().clientHeight));
  const left = width < 460 ? 47 : 57;
  const right = width - 15;
  const top = 12;
  const bottom = height - 24;
  const active = runs.find(run => run.id === current.id);
  const values = runs.flatMap(run => run.points.map(d => d.value)).filter(Number.isFinite);
  const min = d3.min(values);
  const max = d3.max(values);
  const padding = Math.max((max - min) * .06, .01);
  const domain = metric === carbon ? [Math.min(0, min - padding), Math.max(0, max + padding)] :
    [min - padding, max + padding];
  const y = d3.scaleLinear(domain, [bottom, top]).nice(4);
  const x = d3.scaleLinear([FIRST_YEAR, LAST_YEAR], [left, right]);
  chart.attr('viewBox', `0 0 ${width} ${height}`)
    .attr('aria-label', `${metric.title} over time, highlighting ${current.code}`);
  chart.selectAll('*').remove();
  chart.append('g').attr('class', 'axis trend-grid').attr('transform', `translate(${left},0)`)
    .call(d3.axisLeft(y).ticks(4).tickSize(left - right).tickFormat(d3.format('~g')));
  chart.append('g').attr('class', 'axis').attr('transform', `translate(0,${bottom})`)
    .call(d3.axisBottom(x).tickValues(width < 460 ? [FIRST_YEAR, 2040, 2060, 2080, LAST_YEAR] :
      [FIRST_YEAR, ...d3.range(2040, LAST_YEAR + 1, 10)])
      .tickFormat(d3.format('d')).tickSizeOuter(0));
  if (metric === carbon) {
    chart.append('line').attr('class', 'trend-zero').attr('x1', left).attr('x2', right).attr('y1', y(0)).attr('y2', y(0));
  }
  chart.append('line').attr('class', 'impact-guide-line').attr('x1', x(year)).attr('x2', x(year)).attr('y1', top).attr('y2', bottom);
  const line = d3.line().defined(d => Number.isFinite(d.value)).x(d => x(d.year)).y(d => y(d.value));
  chart.selectAll('.pathway-line').data([...runs.filter(run => run !== active), active]).join('path')
    .attr('class', 'pathway-line').attr('data-pathway', d => d.id).classed('active', d => d === active)
    .attr('d', d => line(d.points)).attr('fill', 'none').attr('stroke', d => d.color)
    .attr('stroke-dasharray', d => d === active ? null : d.dash)
    .attr('stroke-width', d => d === active ? 3 : 1.6).attr('opacity', d => d === active ? 1 : .6);
  const value = valueAt(active, year);
  if (Number.isFinite(value)) chart.append('circle').attr('cx', x(year)).attr('cy', y(value)).attr('r', 4).attr('fill', active.color);
}

function renderSelection() {
  const region = activeRegion();
  const key = metricFor(region);
  const metric = metrics[key];
  marks.classed('is-active', d => d === region).attr('aria-pressed', d => d === pinned);
  get('#region-search').property('value', pinned?.id ?? '');
  get('#trend-reset').property('hidden', !pinned);
  get('#trend-title').text(metric === carbon ? `${region.name} · net carbon exchange` : metric.title);
  get('#trend-description').text(`${metric.unit} · ${metric.description}`);
  const runs = chartData[key];
  const labels = get('#regional-values').selectAll('li').data(runs, d => d.id)
    .join(enter => {
      const li = enter.append('li');
      li.append('span').attr('class', 'trend-swatch');
      li.append('span').attr('class', 'trend-code');
      li.append('strong');
      return li;
    })
    .style('--scenario', d => d.color).classed('active', d => d.id === current.id)
    .attr('aria-current', d => d.id === current.id ? 'true' : null);
  labels.select('.trend-code').text(d => d.code);
  labels.select('strong').text(d => number(valueAt(d, year), metric));
  get('#regional-values').attr('aria-label', `All four pathways in ${year}`);
  drawChart(metric, runs);
}

function setYear(value) {
  year = value;
  get('#year').text(year);
  get('#projection-year').attr('aria-valuetext', String(year));
  updateMap();
  renderSelection();
}

const rail = get('.pathway-rail').selectAll('[data-scenario]').nodes();
function syncPathway() {
  frame = 0;
  let index = 0;
  for (let i = 1; i < rail.length; i++) {
    if (rail[i].getBoundingClientRect().top > innerHeight * .32) break;
    index = i;
  }
  const next = pathways[index];
  if (next === current && get('#scenario-title').text()) return;
  current = next;
  get('.pathway-layout').style('--active-pathway', current.color);
  get('#scenario-title').text(current.label);
  get('#scenario-note').text(current.note);
  get('.pathway-progress').selectAll('li').attr('aria-current', function() {
    return this.dataset.scenario === current.id ? 'step' : null;
  });
  updateMap();
  renderSelection();
}

get('#projection-year').attr('min', FIRST_YEAR).attr('max', LAST_YEAR)
  .property('value', year).on('input', event => setYear(Number(event.currentTarget.value)));
get('#california-metric').on('change', event => {
  californiaMetric = event.currentTarget.value;
  hovered = focused = null;
  pinned = regions[0];
  updateMap();
  renderSelection();
});
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !activeRegion()) return;
  hovered = focused = pinned = null;
  renderSelection();
});
get('#projection-status').text('');
window.addEventListener('scroll', () => { if (!frame) frame = requestAnimationFrame(syncPathway); }, {passive: true});
new ResizeObserver(renderSelection).observe(chart.node());
setYear(year);
syncPathway();
