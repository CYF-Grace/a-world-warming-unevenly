const d3 = window.d3;

const species = [
  {
    id: 'baiji', name: 'Baiji', color: '#dce6e2', line: '#415c62',
    habitat: 'Main river', last: 2002, year: 2006, date: '2006 survey',
    record: 'No Baiji found during the 2006 survey.', x: 345, float: .53,
    outline: 'M-33,0 L-17,-4 Q-14,-9 -3,-11 Q4,-13 9,-9 L15,-13 L18,-8 Q24,-6 29,-1 L39,-5 L36,0 L40,3 L29,3 Q21,8 12,8 L3,14 L0,9 Q-10,8 -17,3 L-33,3 Z',
    detail: 'M-15,-1 Q-6,-3 0,1 M10,7 L15,5', eye: [-10, -4],
  },
  {
    id: 'paddlefish', name: 'Chinese paddlefish', color: '#8da498', line: '#3e5852',
    habitat: 'Main river', last: 2003, year: 2008, range: [2005, 2010], date: '2005–10 estimate',
    record: 'Extinction estimated between 2005 and 2010. Select to show summer 2008 within that interval.', x: 459, float: .56,
    outline: 'M-38,3 Q-32,-1 -14,-3 Q-3,-10 10,-7 L16,-12 L20,-6 Q25,-6 29,-3 L38,-12 L36,0 L40,6 L29,3 Q20,10 9,9 L-4,15 L-7,9 Q-13,7 -16,4 L-38,5 Z',
    detail: 'M-8,-3 Q-5,2 -8,5 M-2,3 Q9,0 20,1', eye: [-10, -2],
  },
  {
    id: 'porpoise', name: 'Yangtze finless porpoise', color: '#365b64', line: '#263f46',
    habitat: 'River and lakes', last: null, year: 2012, date: '2012 decline',
    record: 'The population fell from about 1,800 in 2006 to 1,040 in the 2012 survey. The species survives.',
    x: 402, float: .63,
    outline: 'M-23,1 Q-22,-7 -13,-10 Q-4,-14 9,-10 Q24,-7 28,-1 L39,-5 L36,0 L39,4 L28,4 Q20,9 12,9 L5,14 L1,10 Q-13,10 -21,5 Z',
    detail: 'M-20,2 Q-12,3 -8,1 M2,8 Q8,9 11,6', eye: [-14, -4],
  },
];

function drawGlyph(parent, item) {
  parent.append('path').attr('d', item.outline).attr('fill', item.color)
    .attr('stroke', item.line).attr('stroke-width', 1.2).attr('stroke-linejoin', 'round');
  parent.append('path').attr('d', item.detail).attr('fill', 'none')
    .attr('stroke', item.line).attr('stroke-width', .95).attr('stroke-linecap', 'round');
  parent.append('circle').attr('cx', item.eye[0]).attr('cy', item.eye[1]).attr('r', 1.1)
    .attr('fill', item.id === 'porpoise' ? '#e5f0e8' : '#253b40');
}

export function setupWildlife(water) {
  const swimming = water.selectAll('g').data(species, item => item.id).join('g')
    .attr('class', 'habitat-species').attr('data-species', item => item.id)
    .attr('role', 'img').attr('aria-label', item => item.name);
  swimming.append('title').text(item => item.name);
  swimming.each(function (item) { drawGlyph(d3.select(this), item); });
  return (year, waterTop) => {
    swimming.attr('transform', item => `translate(${item.x},${waterTop + (326 - waterTop) * item.float}) scale(.65)`)
      .attr('display', item => item.last === null || year <= item.last ? null : 'none');
  };
}

export function setupWildlifeMarkers(onYear) {
  const rail = d3.select('#wildlife-dates');
  const years = [2000, 2015];
  const x = d3.scaleLinear(years, [25, 875]);
  rail.append('line').attr('x1', x(years[0])).attr('x2', x(years[1])).attr('y1', 5).attr('y2', 5);
  const guide = rail.append('line').attr('class', 'wildlife-guide').attr('y1', 0).attr('y2', 12);
  const groups = rail.selectAll('g').data(species).join('g');
  groups.append('path').attr('d', (item, i) => {
    const middle = item.range ? d3.mean(item.range) : item.year;
    return `M${x(middle)},5 L${(i + .5) * 300},24`;
  });
  groups.filter(item => !item.range).append('circle').attr('cx', item => x(item.year)).attr('cy', 5).attr('r', 3.4);
  groups.filter(item => item.range).append('line').attr('class', 'wildlife-range')
    .attr('x1', item => x(item.range[0])).attr('x2', item => x(item.range[1])).attr('y1', 5).attr('y2', 5);
  const buttons = d3.select('#wildlife-icons').selectAll('button').data(species).join('button')
    .attr('type', 'button').attr('data-event', item => item.id)
    .attr('title', item => item.record).attr('aria-label', item => `${item.name}, ${item.habitat}. ${item.record}`)
    .on('click', (_, item) => onYear(item.year));
  const icons = buttons.append('svg').attr('viewBox', '-42 -19 85 38').attr('aria-hidden', 'true');
  icons.each(function (item) { drawGlyph(d3.select(this), item); });
  buttons.append('strong').text(item => item.name);
  buttons.append('span').attr('class', 'wildlife-habitat').text(item => item.habitat);
  buttons.append('small').text(item => item.date);
  return year => {
    guide.attr('x1', x(year)).attr('x2', x(year)).attr('display', year >= years[0] && year <= years[1] ? null : 'none');
    buttons.attr('aria-current', item => item.year === year ? 'date' : null);
  };
}
