import { setupWildlife } from './yangtze-wildlife.js?v=4';

const d3 = window.d3;
const fixed = d3.format('.1f');

const fields = [
  { key: 'temperature', short: 'Near-surface air temperature', unit: '°C', low: '#ddc294', high: '#a04626' },
  { key: 'runoff', short: 'Runoff', unit: 'mm/JJA', high: '#32788f' },
  { key: 'soil', short: 'Surface soil water', unit: 'kg/m²', high: '#147d81' },
  { key: 'transpiration', short: 'Transpiration', unit: 'mm/JJA', high: '#397351' },
];

function legendScale(group, field, scale, index, defs) {
  const gradientId = `section-${field.key}`;
  const row = group.append('g').attr('transform', `translate(0,${35 + index * 41})`);
  row.append('text').attr('class', 'key-label').attr('y', 0).text(field.short);
  if (field.key === 'temperature') {
    const ramp = defs.append('linearGradient').attr('id', gradientId);
    ramp.append('stop').attr('stop-color', field.low);
    ramp.append('stop').attr('offset', '100%').attr('stop-color', field.high);
    row.append('rect').attr('class', 'key-ramp').attr('y', 7).attr('width', 152).attr('height', 6)
      .attr('fill', `url(#${gradientId})`);
  } else {
    const symbol = row.append('g').attr('stroke', field.high).attr('fill', 'none');
    const marks = {
      runoff: ['M3,15 V10 H18 V15', 'M26,15 V4 H41 V15'],
      soil: ['M3,10 a5,5 0 1,0 10,0 a5,5 0 1,0 -10,0 M4,13 H12',
        'M22,10 a5,5 0 1,0 10,0 a5,5 0 1,0 -10,0 M23,8 H31 M22,10 H32 M23,12 H31'],
      transpiration: ['M8,15 V9 l-2,2 M8,9 l2,2', 'M26,15 V3 l-2,2 M26,3 l2,2'],
    };
    symbol.selectAll('path').data(marks[field.key]).join('path').attr('d', d => d);
    const channel = { runoff: 'Water height', soil: 'Filled fraction', transpiration: 'Arrow length' };
    row.append('text').attr('class', 'key-tick').attr('x', 50).attr('y', 13).text(channel[field.key]);
  }
  const endpoints = scale.domain();
  row.append('text').attr('class', 'key-tick').attr('y', 25).text(endpoints[0]);
  row.append('text').attr('class', 'key-tick').attr('y', 25).attr('x', 152)
    .attr('text-anchor', 'end').text(`${endpoints[1]} ${field.unit}`);
}

export function setupCrossSection(svg, ranges, onChoose, onYear) {
  const groundPath = 'M12,194 L235,187 Q263,190 282,232 L301,299 Q313,326 348,327 L430,327 Q473,326 492,275 L515,226 Q530,200 549,200 L709,207 L709,409 L12,409 Z';
  const waterPath = 'M264,178 H555 L515,226 L492,275 Q473,326 430,327 L348,327 Q313,326 301,299 L282,232 Z';
  const defs = svg.append('defs');
  defs.append('clipPath').attr('id', 'section-channel').append('path').attr('d', waterPath);
  const scale = (key, range) => d3.scaleLinear(ranges[key], range).clamp(true);

  function interactive(key, label) {
    const group = svg.append('g').attr('class', 'scene-target').attr('data-scene-key', key)
      .attr('role', 'button').attr('tabindex', 0).attr('aria-label', `Explore ${label}`).attr('aria-controls', 'effect-panel')
      .on('click', () => onChoose(key))
      .on('keydown', event => {
        if (event.key === ' ' || event.key === 'Enter') {
          event.preventDefault();
          onChoose(key);
        }
      });
    group.append('title').text(`Explore ${label}`);
    return group;
  }

  svg.append('rect').attr('x', 12).attr('y', 10).attr('width', 697).attr('height', 399).attr('rx', 5)
    .attr('fill', '#f4f4eb');
  const ground = interactive('temperature', 'near-surface air temperature');
  const groundFill = ground.append('path').attr('d', groundPath).attr('class', 'scene-focus');
  ground.append('path').attr('d', 'M14,385 H706 M14,360 H706').attr('fill', 'none')
    .attr('stroke', '#654223').attr('opacity', 0.16);
  const groundLabel = ground.append('text').attr('x', 493).attr('y', 347).attr('class', 'ground-label');
  ground.append('path').attr('d', 'M536,223 h148').attr('class', 'heat-highlight').attr('stroke-width', 9);
  const airLabel = ground.append('text').attr('x', 542).attr('y', 241).attr('class', 'scene-label');

  const root = svg.append('g').attr('class', 'diagram-tree').attr('aria-hidden', 'true');
  root.append('path').attr('class', 'tree-roots').attr('d',
    'M168,176 L168,200 C166,218 148,229 125,237 Q108,242 94,240 M157,222 Q155,234 151,248 M168,200 C184,220 207,215 224,235 M169,197 Q178,223 178,251 Q174,274 189,284 M123,237 Q115,259 116,277 M108,241 Q87,253 77,276 M211,224 Q237,241 253,255 M185,270 Q204,280 220,292');
  root.append('path').attr('class', 'tree-crown').attr('d',
    'M88,154 C72,117 105,98 127,108 C133,74 178,73 193,99 C219,87 246,104 246,129 C274,157 242,179 212,173 C197,192 159,189 145,178 C122,191 98,180 88,154 Z');
  root.append('path').attr('class', 'tree-branch').attr('d', 'M169,207 V158 Q166,141 149,129 M169,164 Q180,148 197,139');
  root.append('text').attr('x', 27).attr('y', 172).attr('class', 'scene-note').text('Leaves & roots');

  const transpiration = interactive('transpiration', 'plant transpiration');
  transpiration.append('rect').attr('class', 'mark-hit').attr('x', 91).attr('y', 23)
    .attr('width', 199).attr('height', 91);
  const arrows = transpiration.append('g').selectAll('path').data([108, 135, 162, 189, 216, 243]).join('path')
    .attr('class', 'vapor-arrow');
  const transpirationLabel = transpiration.append('text').attr('class', 'scene-label').attr('x', 105).attr('y', 33);

  const runoff = interactive('runoff', 'total runoff');
  runoff.append('path').attr('d', waterPath).attr('class', 'channel-bed scene-focus');
  const fill = runoff.append('g').attr('clip-path', 'url(#section-channel)');
  const water = fill.append('rect').attr('x', 260).attr('width', 295).attr('fill', '#4e91a1');
  const waterline = fill.append('path').attr('d', 'M260,0 H555').attr('class', 'waterline');
  const swimming = fill.append('g').attr('class', 'river-species')
    .on('click', event => { event.stopPropagation(); onChoose('wildlife'); });
  const habitat = interactive('wildlife', 'river wildlife records');
  habitat.append('rect').attr('class', 'mark-hit').attr('x', 385).attr('y', 126).attr('width', 143).attr('height', 30);
  habitat.append('text').attr('x', 394).attr('y', 144).attr('class', 'scene-label').text('River wildlife');
  const wildlife = setupWildlife(swimming, habitat.append('g').attr('class', 'bank-species'), onYear);
  const runoffLabel = runoff.append('text').attr('class', 'scene-label').attr('x', 398).attr('y', 175)
    .attr('text-anchor', 'middle');

  const soil = interactive('soil', 'surface soil moisture');
  soil.append('rect').attr('class', 'mark-hit').attr('x', 19).attr('y', 224)
    .attr('width', 260).attr('height', 131);
  const positions = [
    { x: 53, y: 254 }, { x: 94, y: 240, root: 'M8,0 Q4,1 -2,3' },
    { x: 124, y: 259 }, { x: 151, y: 250, root: 'M3,-9 Q1,-4 -1,3' },
    { x: 179, y: 254, root: 'M0,-9 Q-3,-3 -4,3' }, { x: 224, y: 235, root: 'M-5,-7 Q0,-4 3,2' },
    { x: 254, y: 257, root: 'M-7,-4 Q-2,-4 2,1' },
    { x: 54, y: 305 }, { x: 77, y: 279, root: 'M2,-9 Q-1,-5 -4,1' },
    { x: 116, y: 282, root: 'M0,-9 Q4,-4 3,3' }, { x: 143, y: 307 },
    { x: 191, y: 288, root: 'M-6,-8 Q-1,-5 1,3' }, { x: 222, y: 297, root: 'M-4,-7 Q-2,-5 2,3' },
    { x: 263, y: 306 },
  ];
  const radius = 10.5;
  const vessels = soil.selectAll('g').data(positions).join('g')
    .attr('class', 'soil-vessel').attr('transform', d => `translate(${d.x},${d.y})`);
  const moistureClips = defs.selectAll('clipPath.moisture').data(positions).join('clipPath')
    .attr('class', 'moisture').attr('id', (_, i) => `soil-vessel-${i}`);
  moistureClips.append('circle').attr('r', radius);
  vessels.append('circle').attr('r', radius).attr('class', 'vessel-shell');
  const moisture = vessels.append('rect').attr('x', -radius).attr('width', radius * 2)
    .attr('clip-path', (_, i) => `url(#soil-vessel-${i})`).attr('fill', '#287e8c');
  vessels.filter(d => d.root).append('path').attr('class', 'root-tip').attr('d', d => d.root);
  const soilLabel = soil.append('text').attr('x', 27).attr('y', 346).attr('class', 'ground-label');

  const atmosphere = interactive('co2', 'atmospheric carbon dioxide');
  atmosphere.append('rect').attr('class', 'mark-hit').attr('x', 317).attr('y', 29).attr('width', 215).attr('height', 40);
  const co2Label = atmosphere.append('text').attr('x', 325).attr('y', 53).attr('class', 'scene-label');

  const scales = {
    temperature: scale('temperature', [fields[0].low, fields[0].high]),
    runoff: scale('runoff', [301, 206]),
    soil: scale('soil', [0, 1]),
    transpiration: scale('transpiration', [12, 54]),
  };
  const key = svg.append('g').attr('class', 'chart-key').attr('transform', 'translate(550,20)')
    .attr('pointer-events', 'none');
  key.append('rect').attr('x', -10).attr('y', -8).attr('width', 174).attr('height', 193).attr('rx', 5);
  key.append('text').attr('class', 'key-title').attr('y', 12).text('Cross-section scales');
  fields.forEach((field, i) => legendScale(key, field, scales[field.key], i, defs));

  return (values, selected, year) => {
    svg.selectAll('.scene-target').attr('aria-pressed', function () {
      return String(this.dataset.sceneKey === selected);
    });
    groundFill.attr('fill', scales.temperature(values.temperature));
    ground.select('.heat-highlight').attr('stroke', d3.color(scales.temperature(values.temperature)).darker(0.45));
    groundLabel.text('Color shows air temperature');
    airLabel.text(`Air ${fixed(values.temperature)} °C`);
    co2Label.text(Number.isFinite(values.co2) ? `Global CO₂ ${fixed(values.co2)} ppm` : 'Global atmospheric CO₂');
    const top = scales.runoff(values.runoff);
    water.attr('y', top).attr('height', 326 - top);
    waterline.attr('transform', `translate(0,${top})`);
    wildlife(year, top);
    runoffLabel.text(`Runoff ${fixed(values.runoff)} mm`);
    const fillHeight = scales.soil(values.soil) * radius * 2;
    moisture.attr('y', radius - fillHeight).attr('height', fillHeight);
    soilLabel.text(`Topsoil water ${fixed(values.soil)} kg/m²`);
    const tip = 102 - scales.transpiration(values.transpiration);
    arrows.attr('d', x => `M${x},102 V${tip} m-3,5 l3,-5 3,5`);
    transpirationLabel.text(`Transpiration ${fixed(values.transpiration)} mm`);
  };
}
