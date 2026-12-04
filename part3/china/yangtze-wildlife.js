const d3 = window.d3;

const species = [
  {
    id: 'baiji', name: 'Baiji', color: '#dce6e2', line: '#415c62',
    habitat: 'Main river', last: 2002, milestone: 'Last verified in 2002. None found in the 2006 survey.',
    link: 'https://iucn-csg.org/baiji/', x: 345, float: .53,
    outline: 'M-33,0 L-17,-4 Q-14,-9 -3,-11 Q4,-13 9,-9 L15,-13 L18,-8 Q24,-6 29,-1 L39,-5 L36,0 L40,3 L29,3 Q21,8 12,8 L3,14 L0,9 Q-10,8 -17,3 L-33,3 Z',
    detail: 'M-15,-1 Q-6,-3 0,1 M10,7 L15,5', eye: [-10, -4],
  },
  {
    id: 'paddlefish', name: 'Chinese paddlefish', color: '#8da498', line: '#3e5852',
    habitat: 'Main river', last: 2003, milestone: 'Last confirmed in 2003. Estimated extinction in 2005–2010.',
    link: 'https://pubmed.ncbi.nlm.nih.gov/31911255/', x: 459, float: .56,
    outline: 'M-38,3 Q-32,-1 -14,-3 Q-3,-10 10,-7 L16,-12 L20,-6 Q25,-6 29,-3 L38,-12 L36,0 L40,6 L29,3 Q20,10 9,9 L-4,15 L-7,9 Q-13,7 -16,4 L-38,5 Z',
    detail: 'M-8,-3 Q-5,2 -8,5 M-2,3 Q9,0 20,1', eye: [-10, -2],
  },
  {
    id: 'porpoise', name: 'Yangtze finless porpoise', color: '#365b64', line: '#263f46',
    habitat: 'River and connected lakes', last: null, milestone: 'Still recorded in basin surveys',
    link: 'https://english.ihb.cas.cn/sy/202303/t20230308_327967.html', x: 402, float: .63,
    outline: 'M-23,1 Q-22,-7 -13,-10 Q-4,-14 9,-10 Q24,-7 28,-1 L39,-5 L36,0 L39,4 L28,4 Q20,9 12,9 L5,14 L1,10 Q-13,10 -21,5 Z',
    detail: 'M-20,2 Q-12,3 -8,1 M2,8 Q8,9 11,6', eye: [-14, -4],
  },
  {
    id: 'crane', name: 'Siberian crane', color: '#f5f0dc', line: '#585c57',
    habitat: 'Poyang Lake wintering grounds', last: null, milestone: 'Still winters in the lower basin',
    link: 'https://savingcranes.org/species/siberian-crane/', x: 514, y: 222,
    outline: 'M-26,-29 Q-15,-39 -4,-33 Q1,-34 1,-41 L0,-51 Q0,-60 6,-61 Q15,-62 15,-56 L28,-53 L15,-51 Q12,-45 9,-43 Q12,-35 9,-28 Q2,-19 -11,-22 L-28,-24 Z',
    detail: 'M-8,-23 L-9,-9 -13,-1 -7,-1 M-3,-22 L1,-12 -1,-2 5,-2 M-23,-27 Q-12,-27 -4,-30',
    eye: [10, -56],
  },
];

function drawGlyph(parent, item) {
  parent.append('path').attr('d', item.outline).attr('fill', item.color)
    .attr('stroke', item.line).attr('stroke-width', 1.2).attr('stroke-linejoin', 'round');
  parent.append('path').attr('d', item.detail).attr('fill', 'none')
    .attr('stroke', item.line).attr('stroke-width', .95).attr('stroke-linecap', 'round');
  if (item.id === 'crane') {
    parent.append('path').attr('d', 'M6,-60 Q14,-63 16,-56 L14,-53 L8,-55 Z').attr('fill', '#9b4841');
  }
  parent.append('circle').attr('cx', item.eye[0]).attr('cy', item.eye[1]).attr('r', 1.1)
    .attr('fill', item.id === 'porpoise' ? '#e5f0e8' : '#253b40');
}

export function setupWildlife(water, bank, onYear) {
  const rows = d3.select('#wildlife-rows').selectAll('tr').data(species, item => item.id).join('tr')
    .attr('data-wildlife-row', item => item.id);
  const names = rows.append('th').attr('scope', 'row');
  const icons = names.append('svg').attr('viewBox', item => item.id === 'crane' ? '-30 -66 65 67' : '-42 -19 85 38')
    .attr('aria-hidden', 'true');
  icons.each(function (item) { drawGlyph(d3.select(this), item); });
  names.append('span').text(item => item.name);
  rows.append('td').attr('class', 'wildlife-habitat').text(item => item.habitat);
  const records = rows.append('td').attr('class', 'wildlife-record');
  records.append('a').attr('href', item => item.link).text(item => item.milestone);
  records.filter(item => item.last !== null).append('button').attr('type', 'button')
    .attr('aria-label', item => `Show the first displayed year after the last ${item.name} record`)
    .text(item => `See ${item.last + 1}`).on('click', (_, item) => onYear(item.last + 1));
  const status = rows.append('td').attr('class', 'wildlife-status');

  function figures(layer, items) {
    const group = layer.selectAll('g').data(items, item => item.id).join('g')
      .attr('class', 'habitat-species').attr('data-species', item => item.id)
      .attr('role', 'img').attr('aria-label', item => item.name);
    group.append('title').text(item => item.name);
    group.each(function (item) { drawGlyph(d3.select(this), item); });
    return group;
  }
  const swimming = figures(water, species.filter(item => item.float));
  const onBank = figures(bank, species.filter(item => !item.float));
  onBank.attr('transform', item => `translate(${item.x},${item.y}) scale(.75)`);

  return (year, waterTop) => {
    const remains = item => item.last === null || year <= item.last;
    swimming.attr('transform', item => `translate(${item.x},${waterTop + (326 - waterTop) * item.float}) scale(.65)`)
      .attr('display', item => remains(item) ? null : 'none');
    rows.classed('record-ended', item => !remains(item));
    status.text(item => remains(item) ? 'Shown' : 'After last record');
    d3.select('#wildlife-year').text(year);
  };
}

export function setupWildlifeTimeline(svg, years, onYear) {
  const x = d3.scaleLinear(years, [151, 426]);
  const records = species.filter(item => item.last !== null);
  const y = d3.scalePoint(records.map(item => item.id), [48, 92]);
  svg.append('g').attr('class', 'axis').attr('transform', 'translate(0,122)')
    .call(d3.axisBottom(x).ticks(4).tickFormat(d3.format('d')).tickSizeOuter(0));
  const guide = svg.append('line').attr('class', 'chart-focus').attr('y1', 23).attr('y2', 122);
  const rows = svg.selectAll('g.wildlife-milestone').data(records).join('g')
    .attr('class', 'wildlife-milestone').attr('transform', item => `translate(0,${y(item.id)})`)
    .attr('role', 'button').attr('tabindex', 0).attr('aria-label', item => `${item.name}, last verified in ${item.last}`)
    .on('click', (_, item) => onYear(item.last))
    .on('keydown', (event, item) => {
      if (event.key === ' ' || event.key === 'Enter') {
        event.preventDefault();
        onYear(item.last);
      }
    });
  rows.append('rect').attr('class', 'chart-hitbox').attr('x', 6).attr('y', -16).attr('width', 426).attr('height', 32);
  rows.append('text').attr('x', 12).attr('dy', '.35em').text(item => item.name);
  rows.append('line').attr('x1', 151).attr('x2', 426).attr('stroke', '#dedfd3');
  rows.append('circle').attr('cx', item => x(item.last)).attr('r', 5).attr('fill', '#a64830');
  rows.append('text').attr('x', item => x(item.last) - 8).attr('y', -7)
    .attr('class', 'hydro-year').attr('text-anchor', 'end').text(item => item.last);
  return year => guide.attr('x1', x(year)).attr('x2', x(year));
}
