import { FIRST_YEAR, LAST_YEAR, readFutureYear } from './future-year.js';
import { setupCityClimate } from './city-climate.js';
import { setupCitySearch } from './city-search.js';

const d3 = window.d3;
const root = d3.select('[data-outlook]');
const get = selector => root.select(selector);
const load = name => {
  const url = new URL(name, import.meta.url);
  if (name === './outlook-cells/index.json' || name === './outlook-cells/indiaBurnedArea.json') {
    url.searchParams.set('v', 'part3-india-restore-3');
  }
  return d3.json(url);
};
const pathways = [
  {id: 'ssp585', code: 'SSP5-8.5', color: '#9d3838', dash: null},
  {id: 'ssp370', code: 'SSP3-7.0', color: '#a45829', dash: '9 4'},
  {id: 'ssp245', code: 'SSP2-4.5', color: '#786419', dash: '3 4'},
  {id: 'ssp126', code: 'SSP1-2.6', color: '#166d75', dash: '11 4 2 4'},
];
const heat = {title: 'Air temperature', unit: '°C', range: 'tas', colors: ['#fff1be', '#e78b45', '#972b28'],
  description: 'Projected annual mean near-surface air temperature.'};
const soil = {title: 'Surface soil moisture', unit: 'kg/m²', range: 'mrsos', colors: ['#ad713e', '#efe6cb', '#24786d'],
  description: 'Projected water in the top 10 cm of soil.'};
const bareGround = {title: 'Bare-ground cover', unit: '%', range: 'drylandBareGround',
  colors: ['#37784c', '#b1b968', '#e5b438'],
  description: 'Annual mean share of the selected dryland block modeled as bare soil.'};
const cityMetrics = {
  wettestMonth: {title: 'Wettest month of the year', unit: 'mm',
    description: 'Peak monthly precipitation total each year, averaged over ten years.'},
  soilDrought: {title: 'Months with very dry topsoil', unit: 'months/year',
    description: 'Months below the 2015–2034 10th percentile for the same calendar month, averaged over ten years.'},
  relativeSeaLevel: {title: 'Nearby relative sea-level change', unit: 'cm',
    description: 'IPCC AR6 median relative to 1995–2014.'},
};
const metrics = {
  globalCO2: {title: 'Global atmospheric CO₂', unit: 'ppm', digits: 0, description: 'Annual global mean concentration.'},
  californiaHeat: heat, koreaHeat: heat, australiaHeat: heat, southernAfricaHeat: heat,
  arcticHeat: {...heat, range: 'arcticHeat'},
  californiaSoil: soil, yangtzeSoil: soil, europeSoil: soil,
  usWetMonths: {title: 'Wettest-month rainfall', unit: 'mm', digits: 0, range: 'pr',
    colors: ['#eaf4ef', '#6eaeac', '#175867'], description: 'The largest monthly precipitation total in each year.'},
  manilaSea: {title: 'Sea surface height change', unit: 'cm', signed: true, range: 'zos',
    colors: ['#e9f5ff', '#72aada', '#164f91'], description: 'Modeled sea surface height relative to the same ocean cell’s 2015–2034 reference.'},
  sahelBareGround: bareGround, centralAsiaBareGround: bareGround, gobiBareGround: bareGround,
  indiaBurnedArea: {
    title: 'Modelled burned vegetation area', unit: 'km²/year', digits: 1,
    range: 'burnedArea', nonnegative: true, colors: ['#fff1c8', '#e58a38', '#9d3027'],
    description: 'Ten-year mean annual burned area within this display block. All vegetation classes, not forest only; one CESM2 scenario simulation.',
  },
  amazonWetlands: {title: 'Wetland cover', unit: '%', range: 'amazonWetlands', digits: 2,
    colors: ['#e5f0f0', '#76aaa8', '#1d606d'],
    description: 'Annual mean share of the block the model reports as wetland.'},
  congoTreeCover: {title: 'Tree cover', unit: '%', range: 'congoTreeCover',
    colors: ['#f2ebcf', '#95af7a', '#2b5d46'],
    description: 'Annual mean share of the block covered by trees.'},
  borneoBurnedArea: {title: 'Peak monthly burned area', unit: '%', range: 'borneoBurnedArea', digits: 2,
    colors: ['#fcf0df', '#cf7664', '#882b3b'],
    description: 'The largest monthly share of the block burned each year, averaged over ten years.'},
};
const regions = [
  {id: 'california', name: 'California', point: [-120, 37], offset: [-12, -12], keys: ['californiaHeat', 'californiaSoil'],
    story: 'Warmer air can raise the demand for water. Switch to surface soil moisture and compare the local pathways to see whether the soil at a given cell also gets drier.',
    link: ['Explore California’s historical record', '../part3/california.html']},
  {id: 'easternUS', name: 'Eastern U.S.', point: [-82, 36], offset: [11, 18], keys: ['usWetMonths'],
    story: 'A wettest-month total captures how much rain can fall in the wettest part of the year. Explore inland and coastal cells to see whether their projections move together.'},
  {id: 'amazon', name: 'Brazilian Amazon', point: [-60, -7], offset: [-10, 19], keys: ['amazonWetlands'],
    story: 'Wetlands are part of the Amazon forest landscape. Deeper blue shows a larger wetland share. Compare blocks along the basin to see where the modeled wetland cover changes across the four futures.',
    link: ['Explore the Brazil analysis', '../part3/brazil.html']},
  {id: 'congo', name: 'Congo Basin', point: [22, -1], offset: [-8, 22], keys: ['congoTreeCover'],
    story: 'The four pathways make different assumptions about how people use land. Compare how much of each Congo Basin block stays covered by trees under those different futures.'},
  {id: 'southernAfrica', name: 'Southern Africa', point: [25, -26], offset: [12, 17], keys: ['southernAfricaHeat'],
    story: 'Compare annual air temperatures in the interior and along the coast. At the same block, the distance between the four curves shows how much projected heat depends on the emissions pathway.'},
  {id: 'europe', name: 'Europe', point: [17, 49], offset: [9, 21], keys: ['europeSoil'],
    story: 'Soil water depends on both incoming precipitation and water lost to the air and plants. Use the cell colors to compare wetter and drier parts of the study area.'},
  {id: 'sahel', name: 'Sahel', point: [16.7, 14.7], offset: [-11, -9], keys: ['sahelBareGround'],
    story: 'The Sahel stretches along the southern edge of the Sahara. Yellow marks a larger share of bare ground. Where the share grows over time, the model shows less surface cover.'},
  {id: 'centralAsia', name: 'Central Asia', point: [69.6, 45.3], offset: [-5, -11], keys: ['centralAsiaBareGround'],
    story: 'These blocks cover the northern and southern Central Asian desert ecoregions. Compare their bare-ground trajectories to see how the amount of exposed soil changes under each pathway.'},
  {id: 'gobi', name: 'Gobi drylands', point: [102.1, 41.3], offset: [10, -14], keys: ['gobiBareGround'],
    story: 'This study area includes the Eastern Gobi desert steppe and the Alashan semi-desert. Green marks less bare ground. A block’s trend shows how surface cover changes across the four futures.'},
  {id: 'arctic', name: 'Arctic', point: [-26, 73], offset: [12, -10], keys: ['arcticHeat'],
    story: 'The Arctic grid includes land and ocean. Comparing cells across the cap shows how unevenly Arctic warming can unfold.'},
  {id: 'yangtze', name: 'Yangtze Basin', point: [108, 30], offset: [-13, 15], keys: ['yangtzeSoil'],
    story: 'Surface soil water shapes the conditions plants grow in. Follow the basin from upstream to downstream and see how the projected trajectories differ.',
    link: ['Explore the basin’s historical record', '../part3/china/index.html']},
  {id: 'india', name: 'India', point: [79, 22], offset: [10, -9], keys: ['indiaBurnedArea'],
    story: 'Fire can damage vegetation, livelihoods and air quality in places we care about. Select an Indian grid block to compare modelled burned vegetation area under all four pathways. Each line follows that block, not the country total. Block values add the burned areas of their native cells. The estimate includes all vegetation and fire classes; absolute area is not a fire-risk score.',
    link: ['Explore India’s historical forest-only fire record', '../part3/india.html']},
  {id: 'korea', name: 'South Korea', point: [127.8, 36.3], offset: [13, -8], keys: ['koreaHeat'],
    story: 'Coastal and inland parts of South Korea sit across the climate grid. Compare their temperatures here, or click Seoul’s city dot to place its projected warming alongside other cities.'},
  {id: 'manila', name: 'Manila Bay waters', point: [119.7, 14.5], offset: [15, 12], keys: ['manilaSea'],
    story: 'Darker blues indicate higher modeled sea surface height changes in the waters around Manila Bay. The ocean grid shows offshore change in blocks of up to nine ocean cells.',
    link: ['Explore IPCC projections for coastal relative sea level', 'https://sealevel.nasa.gov/data_tools/17/']},
  {id: 'borneo', name: 'Borneo', point: [114, .5], offset: [-11, 19], keys: ['borneoBurnedArea'],
    story: 'Darker red marks a larger burned share in the peak fire month. The curves show how that share changes as each pathway combines different climate and land-use conditions.'},
  {id: 'australia', name: 'Australia', point: [135, -27], offset: [8, 18], keys: ['australiaHeat'],
    story: 'Select interior and coastal cells to see how a shared emissions pathway plays out across different parts of Australia.'},
];
const mapCityIds = new Set(['los-angeles', 'new-york', 'sao-paulo', 'london', 'lagos', 'delhi', 'seoul', 'tokyo', 'sydney']);
const overviewStory = 'When we cut emissions, the benefits come to the places you care about. Choose a place to see what changes across the four pathways. Gray tiles show CO₂ relative to the global average by latitude, and muted colors preview each region’s indicator.';

const layer = get('#projection-map');
const chart = get('#regional-chart');
const sphere = {type: 'Sphere'};
const projection = d3.geoNaturalEarth1();
const geoPath = d3.geoPath(projection);
const [data, world, index, catalog, co2, drylands, cityExtras] = await Promise.all([
  load('./regional-outlook.json'), load('./world.geojson'), load('./outlook-cells/index.json'), load('./cities.json'),
  load('./outlook-cells/co2.json'), load('./dryland-regions.geojson'),
  load('./outlook-cells/city-extras.json').catch(error => {
    console.error('Could not load supplementary city projections:', error);
    return {cities: {}};
  }),
]);
const geography = new Map([...data.geography.features, ...drylands.features]
  .map(feature => [feature.id, feature.geometry]));
geography.set('arctic', d3.geoCircle().center([0, 90]).radius(23.5)());
for (const [place, shape] of Object.entries(index.smallRegions)) geography.set(place, shape);
const cities = catalog.cities.map(city => ({...city, point: [city.lon, city.lat]}));
const globalRuns = pathways.map(pathway => ({
  ...pathway, points: co2.years.map((year, i) => ({year, value: co2.runs[pathway.id].global[i]})),
}));
const gridCache = new Map();
const makeScale = metric => {
  const [low, high] = index.ranges[metric.range];
  return d3.scaleLinear([low, (low + high) / 2, high], metric.colors)
    .interpolate(d3.interpolateLab).clamp(true);
};
const scales = new Map([...new Set(Object.values(metrics))]
  .filter(metric => metric.range)
  .map(metric => [metric, makeScale(metric)]));
const co2Ink = '#3b424e';
const co2Base = d3.scaleLinear([400, 1135], [.15, .36]).clamp(true);
const co2Contrast = d3.scaleLinear([-10, 0, 10], [-.12, 0, .24]).clamp(true);
const co2Opacity = (mean, departure) => co2Base(mean) + co2Contrast(departure);
const co2LegendColor = d3.interpolateRgb(layer.style('--map-paper').trim(), co2Ink);
const co2Anomaly = {unit: 'ppm', digits: 1, signed: true};
let year = readFutureYear(location.search);
let current = pathways[0];
let californiaMetric = 'californiaHeat';
let pinned = null;
let hovered = null;
let focused = null;
let cell = null;
let hoveredCell = null;
let zoomed = false;
let frame = 0;
let gridFrame = 0;
let projectionRevision = 0;
let scrollIndex = -1;
let cityPromise;
let cityClimate;

function reading(value, metric) {
  if (!Number.isFinite(value)) return '—';
  const digits = metric.digits ?? 1;
  const rounded = Math.abs(value) < .5 * 10 ** -digits ? 0 : value;
  const sign = metric.signed && rounded !== 0 ? '+' : '';
  return d3.format(`${sign},.${digits}f`)(rounded) + ' ' + metric.unit;
}

function coordinates([lon, lat]) {
  const coord = (value, positive, negative) => `${Math.abs(value).toFixed(2)}°${value < 0 ? negative : positive}`;
  return `${coord(lat, 'N', 'S')}, ${coord(lon, 'E', 'W')}`;
}

const selectedRegion = () => (pinned ? pinned.region : hovered ?? focused);
const selectedCity = () => pinned?.city;
const metricFor = region => region.id === 'california' ? californiaMetric : region.keys[0];
const currentValue = run => run.points[year - FIRST_YEAR].value;

function co2Tile(west, east, south, north) {
  // Short edges along parallels keep the globe grid aligned with the source latitude bands.
  const longitudeStep = 5;
  const longitudes = d3.range(west, east, longitudeStep).concat(east);
  return {type: 'Polygon', coordinates: [[
    ...longitudes.map(lon => [lon, north]),
    ...longitudes.slice().reverse().map(lon => [lon, south]),
    [west, north],
  ]]};
}

const describeLatitude = value => value === 0 ? '0°' : Math.abs(value) + '°' + (value < 0 ? 'S' : 'N');
const defs = layer.append('defs');
const globe = layer.append('path').datum(sphere).attr('class', 'outlook-ocean');
const land = layer.append('g').selectAll('path').data(world.features).join('path').attr('class', 'outlook-land');
const co2Layer = layer.append('g').attr('class', 'outlook-co2').attr('aria-label', 'Atmospheric CO₂ by latitude band');
const co2Bands = co2Layer.selectAll('g').data(co2.bands).join('g').attr('class', 'outlook-co2-band');
co2Bands.append('title');
const co2Paths = co2Bands.selectAll('path').data(([south, north]) => {
  const longitudeWidth = 10;
  return d3.pairs([south, (south + north) / 2, north]).flatMap(([bottom, top]) =>
    d3.range(-180, 180, longitudeWidth).map(west => co2Tile(west, west + longitudeWidth, bottom, top))
  );
}).join('path').attr('class', 'outlook-co2-tile').attr('fill', co2Ink);
const marks = layer.append('g').attr('aria-label', 'Regions').selectAll('g').data(regions).join('g')
  .attr('class', 'outlook-mark').attr('data-place', region => region.id).attr('role', 'button').attr('tabindex', 0)
  .on('pointerenter', (event, region) => {
    if (pinned || event.pointerType === 'touch') return;
    hovered = region;
    hoveredCell = null;
    render();
  })
  .on('pointerleave', (_, region) => {
    if (hovered !== region) return;
    hovered = hoveredCell = null;
    render();
  })
  .on('focus', (event, region) => {
    if (pinned || !event.currentTarget.matches(':focus-visible')) return;
    focused = region;
    render();
  })
  .on('blur', () => { focused = null; render(); });
const nextClip = id => 'outlook-cell-clip-' + id;
const clips = defs.selectAll('clipPath').data(regions).join('clipPath').attr('id', region => nextClip(region.id))
  .append('path');
marks.append('path').attr('class', 'outlook-shape');
marks.append('g').attr('class', 'outlook-cells').attr('clip-path', region => `url(#${nextClip(region.id)})`);
marks.append('path').attr('class', 'outlook-outline');
marks.append('circle').attr('class', 'outlook-target').attr('r', 11);
marks.append('text').attr('class', 'mark-name')
  .attr('text-anchor', region => region.offset[0] < 0 ? 'end' : 'start').text(region => region.name);

const cityLayer = layer.append('g').attr('class', 'outlook-cities').attr('aria-label', 'Cities');
const cityMarks = cityLayer.selectAll('g').data(cities).join('g')
  .attr('class', 'outlook-city').attr('data-city', city => city.id).attr('tabindex', 0)
  .attr('role', 'button').attr('aria-label', city => city.name + ' city warming');
cityMarks.append('circle').attr('class', 'outlook-target city-target').attr('r', 7.5);
cityMarks.append('circle').attr('class', 'city-pin').attr('r', 4.5);
cityMarks.append('text').attr('class', 'city-label')
  .attr('x', city => city.id === 'seoul' ? -9 : 8)
  .attr('y', -8).attr('text-anchor', city => city.id === 'seoul' ? 'end' : 'start')
  .text(city => city.name);
cityMarks.append('title').text(city => city.name);

function clickable(selection, action) {
  selection.on('click', (event, item) => {
    event.stopPropagation();
    action(item);
  }).on('keydown', (event, item) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    action(item);
  });
}

function pinRegion(region, index = null) {
  if (pinned?.region !== region) zoomed = false;
  pinned = {region};
  hovered = focused = hoveredCell = null;
  cell = index;
  drawBase();
  render();
}

function pinCity(city) {
  pinned = {city};
  hovered = focused = hoveredCell = cell = null;
  zoomed = false;
  drawBase();
  render();
}

function clear() {
  pinned = hovered = focused = hoveredCell = cell = null;
  zoomed = false;
  drawBase();
  render();
}

clickable(marks, region => pinRegion(region, hoveredCell ?? (region === pinned?.region ? cell : null)));
clickable(cityMarks, pinCity);
layer.on('click', clear);
get('#trend-reset').on('click', clear);
get('#map-zoom').on('click', () => {
  zoomed = !zoomed;
  drawBase();
  render();
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && (pinned || hovered || focused)) clear();
});

const syncCitySearch = setupCitySearch(root, cities, pinCity);
get('#california-metric').on('change', event => {
  californiaMetric = event.currentTarget.value;
  cell = null;
  render();
});
get('#cell-select').on('change', event => pinRegion(pinned.region, Number(event.currentTarget.value)));

function drawBase() {
  const region = pinned?.region;
  projection.fitExtent(zoomed ? [[55, 40], [945, 480]] : [[12, 6], [988, 512]],
    zoomed ? geography.get(region.id) : sphere);
  globe.attr('d', geoPath);
  land.attr('d', geoPath);
  co2Paths.attr('d', geoPath);
  projectionRevision++;
  clips.attr('d', item => geoPath(geography.get(item.id)));
  marks.attr('display', item => zoomed && item !== region ? 'none' : null);
  const regionPath = item => geoPath(geography.get(item.id));
  marks.select('.outlook-shape').attr('d', regionPath);
  marks.select('.outlook-outline').attr('d', regionPath);
  marks.select('.outlook-target').attr('transform', item => `translate(${projection(item.point)})`)
    .attr('display', zoomed ? 'none' : null);
  marks.select('.mark-name').attr('transform', item => {
    const [x, y] = projection(item.point);
    return `translate(${x + item.offset[0]},${y + item.offset[1]})`;
  }).attr('display', zoomed ? 'none' : null);
  cityMarks.attr('transform', city => `translate(${projection(city.point)})`);
}

function requestGrid(key) {
  const entry = {status: 'loading'};
  gridCache.set(key, entry);
  load(`./outlook-cells/${key}.json`).then(grid => {
    if (key === 'indiaBurnedArea') {
      const n = grid.blocks?.length;
      if (!n || grid.blocks.some(block => !block.center || !block.geometry) || grid.metadata?.unit !== 'km²/year' ||
          grid.years?.join(',') !== index.years.join(',') ||
          pathways.some(p => grid.runs?.[p.id]?.length !== n || grid.runs[p.id].some(row =>
            row.length !== index.years.length || row.some(v => !Number.isFinite(v) || v < 0)))) {
        throw new Error('The India burned-vegetation dataset is incomplete or incompatible.');
      }
    }
    Object.assign(entry, grid, {status: 'ready'});
  }).catch(error => {
    entry.status = 'error';
    console.error('Could not load model cells:', key, error);
  }).finally(() => {
    if (gridFrame) return;
    gridFrame = requestAnimationFrame(() => {
      gridFrame = 0;
      render();
    });
  });
  return entry;
}

function drawCells(region, cellIndex) {
  marks.select('.outlook-cells').each(function(item) {
    const active = item === region;
    const key = metricFor(item);
    const entry = gridCache.get(key);
    const show = entry?.status === 'ready' && (!zoomed || active);
    const scale = scales.get(metrics[key]);
    d3.select(this).selectAll('path').data(show ? entry.blocks : []).join('path')
      .attr('class', 'outlook-cell').classed('is-context', !active)
      .classed('is-current', (_, i) => active && cellIndex === i)
      .attr('data-cell', (_, i) => i)
      .attr('d', block => {
        if (block.projectionRevision !== projectionRevision) {
          block.projectedPath = geoPath(block.geometry);
          block.projectionRevision = projectionRevision;
        }
        return block.projectedPath;
      })
      .attr('fill', (_, i) => {
        const value = entry.runs[current.id][i][year - FIRST_YEAR];
        const shade = Number.isFinite(value) ? scale(value) : '#d3d3cb';
        return active ? shade : d3.interpolateLab('#dedbd3', shade)(.32);
      })
      .on('pointerenter', function(event) {
        if (!active || pinned || event.pointerType === 'touch') return;
        const nextCell = Number(this.dataset.cell);
        if (hoveredCell !== nextCell) {
          hoveredCell = nextCell;
          render();
        }
      })
      .on('click', function(event) {
        if (!active) return;
        event.stopPropagation();
        pinRegion(item, Number(this.dataset.cell));
      });
  });
}

function drawLegend(metric, city, ppm) {
  const label = get('#map-key-label');
  const ramp = get('.map-ramp');
  const domain = scales.get(metric)?.domain();
  if (city) {
    ramp.property('hidden', true);
    label.text('City dots · select to compare warming');
  } else if (domain) {
    ramp.property('hidden', false).style('background', `linear-gradient(to right, ${metric.colors.join(', ')})`);
    const low = reading(domain[0], metric);
    const high = reading(domain[2], metric);
    label.text(metric === bareGround ? '0% bare ground (green) to 100% (yellow)' : `≤ ${low} to ≥ ${high}`);
  } else {
    const colors = co2Contrast.domain().map(departure => co2LegendColor(co2Opacity(ppm, departure)));
    ramp.property('hidden', false).style('background', `linear-gradient(to right, ${colors.join(', ')})`);
    label.text('CO₂ vs. global mean (−10 to +10 ppm) · Faint colors mark regional indicators');
  }
}

function drawChart(metric, runs, plot = chart, valueKey = get('#regional-values')) {
  const width = Math.max(220, Math.round(plot.node().clientWidth));
  const height = Math.max(160, Math.round(plot.node().clientHeight));
  const left = 51, right = width - 14, top = 15, bottom = height - 29;
  const values = runs.flatMap(run => run.points.map(point => point.value)).filter(Number.isFinite);
  const [min, max] = values.length ? d3.extent(values) : [0, 1];
  const padding = Math.max((max - min) * .09, .01);
  const y = d3.scaleLinear([metric.nonnegative ? 0 : min - padding, max + padding], [bottom, top]).nice(5);
  const x = d3.scaleLinear([FIRST_YEAR, LAST_YEAR], [left, right]);
  plot.attr('viewBox', `0 0 ${width} ${height}`)
    .attr('aria-label', `${metric.title} over time, highlighting ${current.code}`);
  plot.selectAll('*').remove();
  plot.append('g').attr('class', 'axis trend-grid').attr('transform', `translate(${left},0)`)
    .call(d3.axisLeft(y).ticks(5).tickSize(left - right).tickFormat(d3.format('~g')));
  plot.append('g').attr('class', 'axis').attr('transform', `translate(0,${bottom})`)
    .call(d3.axisBottom(x).tickValues(width < 400 ? [FIRST_YEAR, 2050, 2075, LAST_YEAR] :
      [FIRST_YEAR, 2040, 2060, 2080, LAST_YEAR]).tickFormat(d3.format('d')).tickSizeOuter(0));
  if (metric.range === 'burnedArea') {
    plot.append('text').attr('class', 'india-fire-axis-unit').attr('x', left).attr('y', 10)
      .attr('font-size', 10).attr('fill', '#555d51').text('km²/year');
  }
  plot.append('line').attr('class', 'impact-guide-line').attr('x1', x(year)).attr('x2', x(year)).attr('y1', top).attr('y2', bottom);
  const line = d3.line().defined(point => Number.isFinite(point.value)).x(point => x(point.year)).y(point => y(point.value));
  const active = runs.find(run => run.id === current.id);
  plot.selectAll('.pathway-line').data([...runs.filter(run => run !== active), active]).join('path')
    .attr('class', 'pathway-line').attr('data-pathway', run => run.id)
    .attr('d', run => line(run.points)).attr('fill', 'none').attr('stroke', run => run.color)
    .attr('stroke-dasharray', run => run === active ? null : run.dash)
    .attr('stroke-width', run => run === active ? 2.8 : 1.6).attr('opacity', run => run === active ? 1 : .66);
  if (Number.isFinite(currentValue(active))) {
    plot.append('circle').attr('cx', x(year)).attr('cy', y(currentValue(active))).attr('r', 4).attr('fill', active.color);
  }

  const labels = valueKey.selectAll('li').data(runs, run => run.id).join(enter => {
    const item = enter.append('li');
    item.append('span').attr('class', 'trend-swatch');
    item.append('span').attr('class', 'trend-code');
    item.append('strong');
    return item;
  }).style('--scenario', run => run.color).classed('active', run => run === active)
    .attr('aria-current', run => run === active ? 'true' : null);
  labels.select('.trend-code').text(run => run.code);
  labels.select('strong').text(run => reading(currentValue(run), metric));
  valueKey.attr('aria-label', `All four pathways in ${year}`);
}

function drawCityExtra(city) {
  const entry = cityExtras.cities[city.id];
  get('#city-extra').property('hidden', !entry);
  if (!entry) return;

  const metric = cityMetrics[entry.metric];
  get('#city-extra-title').text(metric.title);
  const location = entry.station ? entry.station + ' · ' : coordinates(entry.point) + ' model cell · ';
  get('#city-extra-description').text(location + metric.description);
  const runs = pathways.map(pathway => ({
    ...pathway,
    points: cityExtras.years.map((year, i) => ({year, value: entry.runs[pathway.id][i]})),
  }));
  drawChart(metric, runs, get('#city-extra-chart'), get('#city-extra-values'));
}

function displayCity(city) {
  get('#trend-title').text(`${city.name} · air temperature change`);
  if (!cityPromise) {
    cityPromise = load('./outlook-cells/cities.json').then(series => {
      cityClimate = setupCityClimate(d3, root, null, catalog, pathways, {
        series,
        onCityChange(id) {
          const next = cities.find(item => item.id === id);
          if (selectedCity() && selectedCity() !== next) pinCity(next);
        },
      });
      if (selectedCity()) render();
    }).catch(error => {
      cityPromise = null;
      get('#trend-description').text('Could not load city projections. Select a city to try again.');
      console.error(error);
    });
  }
  const description = 'Change from the 2015–2034 grid-cell average. Dot area shows estimated metro population.';
  get('#trend-description').text(cityClimate ? description : 'Loading city projections…');
  if (cityClimate) {
    cityClimate.pickCity(city.id);
    cityClimate.update(current, year);
  }
}

function render() {
  const region = selectedRegion();
  const city = selectedCity();
  const key = region ? metricFor(region) : 'globalCO2';
  const metric = metrics[key];
  const entry = region ? gridCache.get(key) ?? requestGrid(key) : null;
  const ready = entry?.status === 'ready';
  const cellIndex = ready ? (pinned ? cell : hoveredCell) ??
    d3.leastIndex(entry.blocks, block => d3.geoDistance(region.point, block.center)) : null;
  const ppm = currentValue(globalRuns.find(run => run.id === current.id));
  const bandValues = co2.runs[current.id].bands[year - FIRST_YEAR];
  co2Layer.classed('is-suppressed', Boolean(region)).attr('aria-hidden', region ? 'true' : null);
  co2Bands.attr('fill-opacity', (_, i) => co2Opacity(ppm, bandValues[i] - ppm));
  co2Bands.select('title').text(([south, north], i) => {
    const value = bandValues[i];
    return `${describeLatitude(south)} – ${describeLatitude(north)} · ${reading(value, {unit: 'ppm', digits: 1})} (${reading(value - ppm, co2Anomaly)} vs. global mean)`;
  });

  marks.classed('is-active', item => item === region).attr('aria-label', item => item.name)
    .attr('aria-pressed', item => item === pinned?.region);
  marks.select('.outlook-outline').attr('visibility', item => item === region ? null : 'hidden');
  cityLayer.classed('has-selection', Boolean(city));
  cityMarks.classed('is-active', item => item === city).attr('aria-pressed', item => item === city)
    .attr('display', item => zoomed || (!mapCityIds.has(item.id) && item !== city) ? 'none' : null);
  if (city) cityMarks.filter(item => item === city).raise();
  drawCells(region, cellIndex);
  get('#map-mode').text(region ? region.name + ' · ' + metric.title : 'Global CO₂ · ' + reading(ppm, metrics.globalCO2));
  get('#map-zoom').property('hidden', !pinned?.region || !ready || region?.id === 'arctic')
    .text(zoomed ? 'Show world map' : 'Zoom to blocks');
  drawLegend(metric, city, ppm);
  syncCitySearch(city ?? null);
  get('#trend-reset').property('hidden', !pinned);
  get('#trend-context').text(`${current.code} · ${year}${region && pinned ? ' · Pinned' : ''}`);
  get('#outlook-lines').property('hidden', Boolean(city || region && !ready));
  get('#city-charts').property('hidden', !city);
  get('#cell-controls').property('hidden', !pinned?.region || !ready);
  get('#california-control').property('hidden', region?.id !== 'california');
  get('#california-metric').property('value', californiaMetric);
  if (ready && pinned?.region) {
    get('#cell-select').selectAll('option').data(entry.blocks).join('option')
      .attr('value', (_, i) => i).text(block => coordinates(block.center));
    get('#cell-select').property('value', cellIndex);
  }

  const storyTitle = region?.name ?? (city ? 'How to read the city comparison' : 'Reading the CO₂ map');
  get('#story-title').text(storyTitle);
  get('#story-text').text(region?.story ?? (city ?
    'Dots farther right represent more warming in the selected year and pathway. The temperature chart follows the selected city under all four pathways.' :
    overviewStory));
  get('#story-link').property('hidden', !region?.link).attr('href', region?.link?.[1] ?? null).text(region?.link?.[0] ?? '');

  get('#story-reading').property('hidden', true).text('');
  if (city) {
    displayCity(city);
    drawCityExtra(city);
  } else {
    get('#trend-title').text(metric.title);
    const status = entry?.status === 'error' ? 'Grid data could not load.' : 'Loading grid blocks…';
    get('#trend-description').text(region ? (ready ? `${coordinates(entry.blocks[cellIndex].center)} · ${entry.blocks[cellIndex].members} model ${entry.blocks[cellIndex].members === 1 ? 'cell' : 'cells'}. ${metric.description}` : status)
      : metric.description);
    if (!region || ready) {
      const runs = region ? pathways.map(pathway => ({...pathway,
        points: index.years.map((year, i) => ({year, value: entry.runs[pathway.id][cellIndex][i]})),
      })) : globalRuns;
      drawChart(metric, runs);
      const value = currentValue(runs.find(run => run.id === current.id));
      const low = currentValue(runs.find(run => run.id === 'ssp126'));
      const high = currentValue(runs.find(run => run.id === 'ssp585'));
      if (!region) {
        const [minimum, maximum] = d3.extent(bandValues);
        get('#story-reading').property('hidden', false)
          .text(`In ${year} under ${current.code}, latitude bands range from ${reading(minimum, metric)} to ${reading(maximum, metric)}.`);
      } else if (Number.isFinite(value)) {
        const summary = `This block is projected at ${reading(value, metric)} in ${year} under ${current.code}.`;
        let comparison = '';
        if (metric.unit === '%') {
          const finite = runs.filter(run => Number.isFinite(currentValue(run)));
          const least = d3.least(finite, currentValue);
          const most = d3.greatest(finite, currentValue);
          if (least && most && reading(currentValue(least), metric) !== reading(currentValue(most), metric)) {
            comparison = ` The four pathways range from ${reading(currentValue(least), metric)} under ${least.code} to ${reading(currentValue(most), metric)} under ${most.code}.`;
          }
        } else {
          const difference = Number.isFinite(low) && Number.isFinite(high) ? high - low : 0;
          if (Math.abs(difference) >= .5 * 10 ** -(metric.digits ?? 1)) {
            comparison = ` SSP5-8.5 is ${reading(Math.abs(difference), {...metric, signed: false})} ${difference > 0 ? 'higher' : 'lower'} than SSP1-2.6.`;
          }
        }
        get('#story-reading').property('hidden', false).text(summary + comparison);
      }
    }
  }
}

function setPathway(next) {
  current = next;
  get('.pathway-layout').style('--active-pathway', current.color);
  get('.pathway-options').selectAll('button').attr('aria-pressed', function() {
    return this.dataset.scenario === current.id;
  });
  render();
}

const rail = get('.pathway-rail').selectAll('[data-scenario]').nodes();
function syncPathway() {
  frame = 0;
  if (!rail[0].offsetHeight) return;
  let next = 0;
  for (let i = 1; i < rail.length; i++) {
    if (rail[i].getBoundingClientRect().top > innerHeight * .32) break;
    next = i;
  }
  if (next !== scrollIndex) {
    scrollIndex = next;
    setPathway(pathways[next]);
  }
}

get('.pathway-options').selectAll('button').on('click', function() {
  setPathway(pathways.find(pathway => pathway.id === this.dataset.scenario));
});
get('#projection-year').attr('min', FIRST_YEAR).attr('max', LAST_YEAR).property('value', year)
  .on('input', event => {
    year = Number(event.currentTarget.value);
    get('#year').text(year);
    render();
  });
get('#year').text(year);
get('#projection-status').text('');
for (const region of regions) requestGrid(metricFor(region));
drawBase();
setPathway(current);
syncPathway();
window.addEventListener('scroll', () => {
  if (!frame) frame = requestAnimationFrame(syncPathway);
}, {passive: true});
let chartWidth = 0;
new ResizeObserver(([entry]) => {
  const width = entry.contentRect.width;
  if (width && width !== chartWidth) {
    chartWidth = width;
    render();
  }
}).observe(get('.outlook-trend').node());
