import { setupCityClimate } from './city-climate.js?v=2';
import { loadClimateImpacts, setupClimateImpacts } from './climate-impacts.js';
import { readLifetimeYear } from './lifetime-year.js';

const d3=window.d3;
const root = d3.select(document.querySelector('[data-outlook]') ?? document.body);
const regional = root.attr('data-page') === 'regions';
const hasBirth = new URLSearchParams(window.location.search).has('birth');
const lifetime = !regional && hasBirth ? readLifetimeYear(window.location.search) : null;
const t = (chinese, english) => regional ? chinese : english;
const scenarios=[{id:'ssp585',label:t('很高排放的未来', 'Very high emissions'),code:'SSP5-8.5',color:'#b64035'},{id:'ssp370',label:t('高排放的未来', 'High emissions'),code:'SSP3-7.0',color:'#c56d37'},{id:'ssp245',label:t('中等排放的未来', 'Intermediate emissions'),code:'SSP2-4.5',color:'#a1893a'},{id:'ssp126',label:t('低排放的未来', 'Low emissions'),code:'SSP1-2.6',color:'#087e83'}];
const stories=[
 {id:'california',name:'加州',points:[[-120,38]],box:[-125,-114,32,42],copy:'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.'},
 {id:'india',name:'印度',points:[[78,23]],box:[68,89,7,35],copy:'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.'},
 {id:'china',name:'中国',points:[[111.5,30.5]],box:[100,122,24,35],copy:'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.'},
 {id:'amazon',name:'亚马逊',points:[[-60,-4]],box:[-74,-50,-15,5],copy:'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.'},
 {id:'southeast',name:'东南亚沿海',points:[[105.78,10.03],[125,11.25]],box:[102,127,8,22],copy:'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.'}
];
const macro=[{id:'north_america',name:t('北美', 'North America'),box:[-170,-50,15,75]},{id:'south_america',name:t('南美', 'South America'),box:[-82,-34,-56,14]},{id:'europe',name:t('欧洲', 'Europe'),box:[-15,40,35,72]},{id:'north_africa',name:t('北非', 'North Africa'),box:[-18,40,15,35]},{id:'sub_saharan',name:t('撒哈拉以南非洲', 'Sub-Saharan Africa'),box:[-18,52,-35,15]},{id:'west_asia',name:t('西亚', 'West Asia'),box:[40,65,12,50]},{id:'south_asia',name:t('南亚', 'South Asia'),box:[65,90,5,35]},{id:'east_asia',name:t('东亚', 'East Asia'),box:[90,145,20,55]},{id:'southeast_asia',name:t('东南亚', 'Southeast Asia'),box:[90,145,-10,20]},{id:'oceania',name:t('澳洲及周边', 'Oceania'),box:[110,180,-50,-10]}];
const indicators = {
  temperature: {
    name: t('气温', 'Air temperature'), unit: '°C', precision: 1, spatialLabel: t('全球', 'Global'),
    palette: t => d3.interpolateRdBu(1 - t),
    signs: [t('偏冷', 'Less warming'), t('偏暖', 'More warming')],
    note: t('气温变化覆盖陆地和海洋。', 'Temperature covers land and ocean.'),
  },
  seaLevel: {
    name: t('动态海平面', 'Dynamic sea level'), unit: 'cm', precision: 1,
    palette: t => d3.interpolatePuOr(1 - t),
    signs: [t('较低', 'Lower'), t('较高', 'Higher')],
    note: t('模型海表高度（zos）。完整的沿海海平面预测还需加入热膨胀、陆地冰融化和陆地升降等分量。', 'Dynamic sea level shows regional sea surface height changes.'),
  },
  soil: {
    name: t('表层土壤水', 'Surface soil moisture'), unit: 'kg/m²', precision: 1, spatialLabel: t('陆地', 'Land'),
    palette: d3.interpolateBrBG,
    signs: [t('较干', 'Drier'), t('较湿', 'Wetter')],
    note: t('显示有效陆地格点的表层土壤水变化。', 'Surface soil moisture covers land.'),
  },
};

let dataset = null;
let cityClimate;
let climateImpacts;
let current = 'ssp585';
let selected = 'california';
let year = lifetime?.year ?? 2070;
let cityScenario;
let comparisonScenario = 'ssp245';
let comparisonYear = 2070;
let indicator = 'temperature';
let activeGrid = null;
let cellNodes = null;
let displayValues = [];
const scales = new Map();

const map = root.select(regional ? '#map' : '#projection-map');
const legend = root.select(regional ? '#legend' : '#projection-legend');
const gap = root.select('#gap');
const projection = d3.geoNaturalEarth1().fitExtent([[10, 8], [890, 468]], {type: 'Sphere'});
const path = d3.geoPath(projection);
const sphere = {type: 'Sphere'};

map.append('path').datum(sphere).attr('d', path).attr('fill', '#e7efef');
map.append('path').datum(d3.geoGraticule10()).attr('class', 'graticule').attr('d', path);
const definitions = map.append('defs');
const landMask = definitions.append('mask').attr('id', 'mask-land')
  .attr('maskUnits', 'userSpaceOnUse').attr('x', 0).attr('y', 0).attr('width', 900).attr('height', 480);
const oceanMask = definitions.append('mask').attr('id', 'mask-ocean')
  .attr('maskUnits', 'userSpaceOnUse').attr('x', 0).attr('y', 0).attr('width', 900).attr('height', 480);
oceanMask.append('path').datum(sphere).attr('d', path).attr('fill', 'white');
const countries = map.append('g');
const cells = map.append('g');
const shores = map.append('g').attr('class', 'shorelines').attr('aria-hidden', 'true');
const impactLayer = regional ? null : map.append('g').attr('aria-label', 'Clickable climate impact areas');
const markers = map.append('g');
let hasBoundaries = false;

const valid = Number.isFinite;
const currentIndicator = () => indicators[indicator];
const differenceMode = () => root.select('#mode').property('value') === 'avoided';

function frame(id, displayYear = year) {
  const run = dataset?.scenarios[id];
  if (!run?.years.length) return null;
  const index = d3.leastIndex(run.years, value => Math.abs(value - displayYear));
  return run.frames[index];
}

function metric(record, key = indicator) {
  return key === 'temperature' ? record : record?.indicators?.[key];
}

function compare(value, high) {
  if (!valid(value) || !valid(high)) return null;
  return indicator === 'temperature' ? high - value : value - high;
}

function mapValues(record, key, difference) {
  if (!record) return [];
  if (key === 'temperature') return (difference ? record.avoidedWarming : record.grid) ?? [];
  const layer = metric(record, key);
  return (difference ? layer?.differenceFromHigh : layer?.grid) ?? [];
}

function fmt(value, signed = true) {
  const {precision, unit} = currentIndicator();
  if (!valid(value)) return t('无数据', 'No data');
  const rounded = Math.abs(value) < 0.5 * 10 ** -precision ? 0 : value;
  return `${d3.format(`${signed && rounded !== 0 ? '+' : ''}.${precision}~f`)(rounded)} ${unit}`;
}

function regionSpread(regions) {
  const validValues = Object.values(regions ?? {}).filter(valid);
  return validValues.length >= 2 ? d3.max(validValues) - d3.min(validValues) : null;
}

function signLabels(difference) {
  if (!difference) return currentIndicator().signs;
  return indicator === 'temperature' ? [t('多升温', 'More warming'), t('少升温', 'Warming avoided')] : currentIndicator().signs;
}

function colorDomain(key, difference) {
  const id = `${key}/${difference}`;
  if (!scales.has(id)) {
    // Sample across every scenario and year so scroll and age don't rescale the colors.
    const sampled = [];
    for (const run of Object.values(dataset?.scenarios ?? {})) {
      for (const record of run.frames) {
        const values = mapValues(record, key, difference);
        for (let i = 0; i < values.length; i += 11) {
          if (valid(values[i])) sampled.push(Math.abs(values[i]));
        }
      }
    }
    const limit = Math.max(key === 'temperature' ? 0.5 : 1, d3.quantile(sampled, .98) ?? 0);
    const magnitude = 10 ** Math.floor(Math.log10(limit));
    scales.set(id, Math.ceil(limit / (magnitude / 2)) * (magnitude / 2));
  }
  const bound = scales.get(id);
  return [-bound, 0, bound];
}

function axisDomain(key) {
  const id = `axis/${key}`;
  if (!scales.has(id)) {
    let lo = 0;
    let hi = 0;
    for (const run of Object.values(dataset?.scenarios ?? {})) {
      for (const record of run.frames) {
        const values = Object.values(metric(record, key)?.regions ?? {}).filter(valid);
        if (values.length) {
          lo = Math.min(lo, ...values);
          hi = Math.max(hi, ...values);
        }
      }
    }
    scales.set(id, lo === hi ? [-1, 1] : d3.scaleLinear().domain([lo, hi]).nice(5).domain());
  }
  return scales.get(id);
}

function cellPolygon(lon, lat, dx, dy) {
  const west = lon - dx / 2;
  const east = lon + dx / 2;
  const south = Math.max(-90, lat - dy / 2);
  const north = Math.min(90, lat + dy / 2);
  return {type: 'Polygon', coordinates: [[[west, south], [west, north], [east, north], [east, south], [west, south]]]};
}

function useGrid(id) {
  if (activeGrid === id || !dataset) return;
  activeGrid = id;
  const grid = dataset.grids?.[id] ?? (id === 'atmosphere' ? dataset : null);
  if (!grid) {
    cells.selectAll('path').remove();
    cellNodes = null;
    return;
  }
  const dx = Math.abs(grid.lon[1] - grid.lon[0]);
  const dy = Math.abs(grid.lat[1] - grid.lat[0]);
  const geometry = grid.lat.flatMap((lat, iy) => grid.lon.map((lon, ix) => ({
    index: iy * grid.lon.length + ix,
    shape: cellPolygon(lon, lat, dx, dy),
  })));
  cellNodes = cells.selectAll('path').data(geometry).join('path')
    .attr('d', d => path(d.shape)).attr('fill', 'transparent')
    .on('pointermove', (event, cell) => {
      const value = displayValues[cell.index];
      root.select(regional ? '#tooltip' : '#projection-tooltip')
        .style('display', 'block')
        .style('left', `${Math.max(0, Math.min(event.clientX + 12, innerWidth - 240))}px`)
        .style('top', `${Math.min(event.clientY + 12, innerHeight - 50)}px`)
        .text(t(`${year} 年 · ${currentIndicator().name} ${fmt(value)}`, `${year} · ${currentIndicator().name} ${fmt(value)}`));
    })
    .on('pointerleave', hideTooltip);
}

function hideTooltip() {
  root.select(regional ? '#tooltip' : '#projection-tooltip').style('display', 'none');
}

function selectRegion(id) {
  selected = id;
  markers.selectAll('.marker').classed('active', d => d.id === id);
  root.selectAll('#region-buttons button').classed('active', d => d.id === id).attr('aria-pressed', d => d.id === id);
  renderStory();
}

root.select('#region-year').on('input', event => { year = Number(event.target.value); render(); });
root.select('#scenario-select').on('change', event => { current = event.target.value; render(); });
root.select('#indicator').on('change', event => { indicator = event.target.value; render(); });
root.select('#mode').on('change', render);
root.select('#region-buttons').selectAll('button').data(stories).join('button')
  .text(d => d.name).on('click', (_, d) => selectRegion(d.id));
const pins = (regional ? stories : []).flatMap(story => story.points.map((point, i) => ({
  ...story, point, label: story.id === 'southeast' ? (i ? '菲律宾' : '越南') : story.name,
})));
const pin = markers.selectAll('.marker').data(pins).join('g')
  .attr('class', 'marker').attr('transform', d => `translate(${projection(d.point)})`)
  .attr('tabindex', 0).attr('role', 'button').attr('aria-label', d => `查看${d.label}`)
  .on('click', (_, d) => selectRegion(d.id))
  .on('keydown', (event, d) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      selectRegion(d.id);
    }
  });
pin.append('circle').attr('r', 5);
pin.append('text').attr('x', 9).attr('y', -8).text(d => d.label);

function renderLegend(domain, color, difference) {
  legend.selectAll('*').remove();
  const [low, , high] = domain;
  const x = d3.scaleLinear().domain([low, high]).range([110, 790]);
  legend.selectAll('rect').data(d3.range(80)).join('rect')
    .attr('x', d => 110 + d * 8.5).attr('y', 2).attr('width', 8.6).attr('height', 12)
    .attr('fill', d => color(low + (high - low) * d / 79));
  legend.append('rect')
    .attr('x', 110).attr('y', 2).attr('width', 680).attr('height', 12)
    .attr('fill', 'none').attr('stroke', '#68716b').attr('vector-effect', 'non-scaling-stroke');
  legend.append('g').attr('class', 'axis').attr('transform', 'translate(0,14)')
    .call(d3.axisBottom(x).ticks(5).tickFormat(value => fmt(value, false)));
  const [negative, positive] = signLabels(difference);
  legend.append('text').attr('x', 110).attr('y', 50).text(negative);
  legend.append('text').attr('x', 790).attr('y', 50).attr('text-anchor', 'end').text(positive);
}

function renderStory() {
  if (!regional) return;
  const story = stories.find(value => value.id === selected);
  const value = metric(frame(current))?.stories?.[selected];
  const high = metric(frame('ssp585'))?.stories?.[selected];
  const card = root.select('#region-story');
  card.selectAll('*').remove();
  card.append('h3').text(story.name);
  card.append('p').attr('class', 'numbers').text(valid(value)
    ? `${currentIndicator().name}：${fmt(value)} · 相对 SSP5-8.5${indicator === 'temperature' ? ' 少升温量' : ''} ${fmt(compare(value, high))}`
    : '这一代表区域没有该指标的有效格点。');
  card.append('p').text(story.copy);
}

function renderGap() {
  gap.selectAll('*').remove();
  const scenario = scenarios.find(item => item.id === (regional ? current : comparisonScenario));
  const displayYear = regional ? year : comparisonYear;
  const record = metric(frame(scenario.id, displayYear));
  const reference = metric(frame('ssp585', displayYear));
  const rows = macro.map(r => ({...r, value: record?.regions?.[r.id], high: reference?.regions?.[r.id]}))
    .filter(r => valid(r.value) && valid(r.high));
  root.select('#gap-heading').text(t(`各地区的${currentIndicator().name}变化`, `${currentIndicator().name} by region`));
  root.select('#gap-context').text(`${scenario.code} · ${displayYear}`);
  const summary = root.select('#gap-summary');
  if (!rows.length) {
    summary.text(t('没有可比较的区域数据。', 'No comparable regional data.'));
    return;
  }
  const x = d3.scaleLinear().domain(axisDomain(indicator)).range(regional ? [145, 375] : [141, 350]);
  const axisY = regional ? 370 : 221;
  const y = d3.scalePoint().domain(rows.map(r => r.id)).range([14, axisY - 16]);
  gap.append('g').attr('class', 'axis').attr('transform', `translate(0,${axisY})`)
    .call(d3.axisBottom(x).ticks(4).tickFormat(v => fmt(v, false)));
  gap.append('line').attr('class', 'zero-line').attr('x1', x(0)).attr('x2', x(0)).attr('y1', 4).attr('y2', axisY - 9);
  const row = gap.selectAll('.row').data(rows).join('g').attr('class', 'row')
    .attr('transform', d => `translate(0,${y(d.id)})`);
  row.append('text').attr('x', 133).attr('y', 4).attr('text-anchor', 'end').text(d => d.name);
  if (!regional && indicator === 'temperature') {
    row.append('text').attr('x', 407).attr('y', 4).attr('text-anchor', 'end').attr('class', 'gap-avoided')
      .text(d => fmt(d.high - d.value, false));
  }
  row.append('line').attr('x1', d => x(d.value)).attr('x2', d => x(d.high)).attr('stroke', '#acc7c0').attr('stroke-width', 3);
  row.append('circle').attr('cx', d => x(d.high)).attr('r', 5).attr('fill', 'none').attr('stroke', '#758382').attr('stroke-width', 2);
  row.append('circle').attr('cx', d => x(d.value)).attr('r', 4).attr('fill', scenario.color);
  row.append('title').text(d => t(`${d.name}：当前 ${fmt(d.value)}，SSP5-8.5 ${fmt(d.high)}`, `${d.name} · Selected ${fmt(d.value)} · SSP5-8.5 ${fmt(d.high)}`));
  const spread = d3.max(rows, r => r.value) - d3.min(rows, r => r.value);
  const spreadNote = rows.length > 1
    ? t(`地区最大差距 ${fmt(spread, false)}`, `Difference between the highest and lowest regional values: ${fmt(spread, false)}.`)
    : t('只有一个地区有有效数据。', 'One region has valid data.');
  summary.text(!regional && indicator === 'temperature'
    ? spreadNote + ' Values at right show warming avoided compared with SSP5-8.5.'
    : spreadNote);
}

function render() {
  const scenario = scenarios.find(s => s.id === current);
  const record = frame(current);
  const selectedMetric = metric(record);
  const high = metric(frame('ssp585'));
  const difference = differenceMode();
  const config = currentIndicator();
  const gridId = dataset?.indicators?.[indicator]?.grid ?? (indicator === 'seaLevel' ? 'ocean' : 'atmosphere');

  if (dataset) useGrid(gridId);
  hideTooltip();
  root.select('#year').text(year);
  root.select('#scenario-code').text(scenario.code);
  root.select('#scenario-title').text(scenario.label);
  const englishMetric = indicator === 'temperature'
    ? (difference ? 'Global mean warming avoided' : 'Global mean temperature change')
    : difference && config.spatialLabel ? 'Land mean difference from SSP5-8.5'
      : config.spatialLabel ? 'Land mean soil moisture change' : 'Range across selected ocean regions';
  root.select('#metric-label').text(!regional ? englishMetric : config.spatialLabel
    ? `${config.spatialLabel}平均${config.name}${difference ? (indicator === 'temperature' ? '少升温量' : '相对 SSP5-8.5 的差值') : '变化'}`
    : '各海区平均变化的最大差距');
  const headline = config.spatialLabel
    ? (difference ? compare(selectedMetric?.global, high?.global) : selectedMetric?.global)
    : regionSpread(selectedMetric?.regions);
  root.select('#global-value').text(fmt(headline, Boolean(config.spatialLabel)));

  displayValues = mapValues(record, indicator, difference);
  const warmMap = !regional && indicator === 'temperature' && !difference;
  const domain = warmMap ? [-1, 0, 9] : colorDomain(indicator, difference);
  const palette = difference && indicator === 'temperature' ? d3.interpolateBrBG : config.palette;
  const color = warmMap
    ? d3.scaleLinear([-1, 0, 2, 4, 6, 9], ['#f2e8ba', '#f9e27c', '#ffc644', '#f6862e', '#e94727', '#ac182b']).clamp(true)
    : d3.scaleDiverging(palette).domain(domain).clamp(true);
  const clip = indicator === 'soil' ? 'land' : indicator === 'seaLevel' ? 'ocean' : null;
  cells.attr('mask', hasBoundaries && clip ? `url(#mask-${clip})` : null);
  if (cellNodes) {
    cellNodes.interrupt().transition().duration(matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 110)
      .attr('fill', d => valid(displayValues[d.index]) ? color(displayValues[d.index]) : 'transparent')
      .attr('pointer-events', d => valid(displayValues[d.index]) ? 'visiblePainted' : 'none');
  }
  map.attr('aria-label', t(`${config.name}变化地图`, `World map of ${config.name.toLowerCase()} change`));
  root.select('#baseline').text(dataset && selectedMetric
    ? !regional
      ? (difference ? (indicator === 'temperature' ? 'SSP5-8.5 minus the selected pathway.' : 'Selected pathway minus SSP5-8.5.')
        : 'Relative to the shared 2015–2034 baseline.') + ' Centered 10-year average. Values outside the fixed scale use the end colors.'
      : `${difference ? (indicator === 'temperature' ? 'SSP5-8.5 减当前情景。' : '当前情景减 SSP5-8.5。') : '共同基准：SSP5-8.5 的 2015–2034 年。'} 居中十年平均，端点窗口缩短。色阶跨情景固定，极端值使用端点色。 ${config.note}`
    : t('该指标的数据尚未载入。', 'Waiting for model data.'));
  renderLegend(domain, color, difference);
  renderGap();
  renderStory();
  cityClimate?.update(scenarios.find(item => item.id === (cityScenario ?? current)), year);
  climateImpacts?.update(scenario, year);
  if (!regional) {
    const age = lifetime && year - lifetime.birth;
    const ageLabel = age < 0 ? 'Before your birth' : `Age ${age}`;
    root.select('#projection-age').property('hidden', !lifetime).text(lifetime ? ageLabel : '');
    root.select('#projection-year').property('value', year)
      .attr('aria-valuetext', lifetime ? `${year} · ${ageLabel}` : year);
    const ageLink = root.select('.future-intro .future-age-link');
    const changeAge = new URL(ageLink.attr('href'), window.location.href);
    if (lifetime) {
      changeAge.searchParams.set('birth', lifetime.birth);
      changeAge.searchParams.set('age', Math.max(0, age));
    }
    ageLink.attr('href', changeAge.href);
    root.select('#projection-age-link').attr('href', changeAge.href).text(lifetime ? 'Change age' : 'Choose age');
    root.selectAll('.pathway-progress li')
      .attr('aria-current', function () { return this.dataset.scenario === current ? 'step' : null; });
    root.selectAll('.step').classed('is-active', function () { return this.dataset.scenario === current; })
      .attr('aria-current', function () { return this.dataset.scenario === current ? 'step' : null; });
  }
}

if (!regional) {
  const sections = root.selectAll('.pathway-rail [data-scenario]').nodes();
  const switchCityPathway = root.select('#city-pathway');
  const cityPanel = root.select('#cities').node();
  const stage = root.select('.pathway-stage').node();
  const steps = root.select('#steps').node();
  const compact = matchMedia('(max-width: 820px)');
  function placeCityPanel() {
    if (compact.matches) stage.after(cityPanel);
    else steps.before(cityPanel);
  }
  placeCityPanel();
  compact.addEventListener('change', placeCityPanel);
  root.select('#projection-year').on('input', event => {
    year = Number(event.target.value);
    render();
  });
  switchCityPathway.on('change', event => {
    cityScenario = event.target.value;
    cityClimate?.update(scenarios.find(item => item.id === cityScenario), year);
  });
  root.select('#regional-pathway').on('change', event => {
    comparisonScenario = event.target.value;
    renderGap();
  });
  root.select('#regional-year').on('input', event => {
    if (event.target.validity.valid) {
      comparisonYear = event.target.valueAsNumber;
      renderGap();
    }
  });

  let queued = false;
  function chooseStep() {
    queued = false;
    const tops = sections.map(node => node.getBoundingClientRect().top);
    const active = Math.max(0, d3.bisectRight(tops, 12) - 1);
    const next = sections[active].dataset.scenario;
    if (next !== current) {
      current = next;
      if (!cityScenario) switchCityPathway.property('value', current);
      render();
    }
  }

  function queueStep() {
    if (queued) return;
    queued = true;
    window.requestAnimationFrame(chooseStep);
  }

  d3.select(window).on('scroll.scenario resize.scenario pageshow.scenario', queueStep);
  queueStep();
}

function loadData(data) {
  const atmosphereSize = data.lat?.length * data.lon?.length;
  if (!atmosphereSize || !data.scenarios) throw Error(t('缺少地图坐标或情景数据。', 'Missing map coordinates or pathways.'));
  for (const scenario of scenarios) {
    const run = data.scenarios[scenario.id];
    if (!run?.years.length || run.frames.length !== run.years.length) {
      throw Error(t(`缺少情景：${scenario.id}`, `Missing pathway ${scenario.code}.`));
    }
    for (const record of run.frames) {
      if (record.grid.length !== atmosphereSize) throw Error(t('气温格点与坐标数量不一致。', 'Temperature grid and coordinate counts differ.'));
      for (const [key, layer] of Object.entries(record.indicators ?? {})) {
        if (!layer) continue;
        const grid = data.grids?.[data.indicators[key].grid];
        if (!grid || layer.grid.length !== grid.lat.length * grid.lon.length) {
          throw Error(t(`${key} 格点与坐标数量不一致。`, `The ${key} grid and coordinate counts differ.`));
        }
      }
    }
  }
  dataset = data;
  activeGrid = null;
  scales.clear();
  root.select('#indicator').selectAll('option').property('disabled', function () {
    const key = this.value;
    return key !== 'temperature' && !Object.values(data.scenarios)
      .some(run => run.frames.some(record => record.indicators?.[key]));
  });
  root.select(regional ? '#status' : '#projection-status').text(regional ? `已载入 ${data.source || 'CESM2'}。` : '');
}

const climateRequest = d3.json(new URL('climate.json', import.meta.url)).catch(error => ({ loadError: error }));
const citiesRequest = regional ? null : d3.json(new URL('cities.json', import.meta.url)).catch(error => ({ loadError: error }));
const impactsRequest = regional ? null : loadClimateImpacts(d3);
try {
  const world = await d3.json(new URL('world.geojson', import.meta.url));
  countries.selectAll('path').data(world.features).join('path').attr('class', 'country').attr('d', path);
  shores.selectAll('path').data(world.features).join('path').attr('d', path);
  landMask.selectAll('path').data(world.features).join('path').attr('d', path).attr('fill', 'white');
  oceanMask.append('g').selectAll('path').data(world.features).join('path').attr('d', path).attr('fill', 'black');
  hasBoundaries = true;
} catch (error) {
  console.warn(t('底图加载失败', 'Could not load the basemap'), error);
}
try {
  const climate = await climateRequest;
  if (climate.loadError) throw climate.loadError;
  loadData(climate);
} catch (error) {
  root.select(regional ? '#status' : '#projection-status').text(t(`无法读取 climate.json。请运行 python build_json.py --only climate。 ${error.message}`,
    'Could not load climate.json. Run python build_json.py --only climate.'));

}
if (regional) {
  render();
  selectRegion(selected);
} else {
  const catalog = await citiesRequest;
  const sanDiego = catalog.cities?.find(city => city.id === 'san-diego');
  if (dataset && catalog.cities?.length) cityClimate = setupCityClimate(d3, root, dataset, catalog, scenarios);
  else root.select('#city-status').text('City projections will appear once the climate data and city catalog are available.');
  const location = sanDiego ? [sanDiego.lon, sanDiego.lat] : [-117.15, 32.72];
  const cityPin = markers.append('g').attr('class', 'san-diego')
    .attr('transform', `translate(${projection(location)})`);
  cityPin.append('circle').attr('class', 'pin-halo').attr('r', 6);
  cityPin.append('circle').attr('class', 'pin-ring').attr('r', 6);
  cityPin.append('text').attr('x', 12).attr('y', -8).text('San Diego');
  if (cityClimate) {
    function openSanDiego() {
      cityClimate.pickCity('san-diego');
      const picker = root.select('#city-select').node();
      picker.focus({ preventScroll: true });
      picker.scrollIntoView({ behavior: 'instant', block: 'nearest' });
    }
    cityPin.attr('role', 'button').attr('tabindex', 0).attr('aria-label', 'See San Diego’s temperature projections')
      .style('cursor', 'pointer').on('click', openSanDiego).on('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          openSanDiego();
        }
      });
  }
  render();
  climateImpacts = setupClimateImpacts(d3, root, await impactsRequest, impactLayer, projection, path, scenarios);
  climateImpacts.update(scenarios.find(scenario => scenario.id === current), year);
}
