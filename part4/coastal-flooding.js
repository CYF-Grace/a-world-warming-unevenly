const d3 = window.d3;
const disclosure = document.querySelector('#coastal-flooding');
const status = document.querySelector('#coastal-status');
const pathways = [
  { id: 'ssp126', label: 'SSP1-2.6', color: '#087e83' },
  { id: 'ssp245', label: 'SSP2-4.5', color: '#a1893a' },
  { id: 'ssp370', label: 'SSP3-7.0', color: '#c56d37' },
  { id: 'ssp585', label: 'SSP5-8.5', color: '#b64035' },
];
let loading = false;

async function loadProjections() {
  if (!disclosure.open || loading) return;
  loading = true;
  status.textContent = 'Loading local sea-level projections…';
  try {
    const data = await d3.json('./manila-sea-level.json');
    drawProjections(data);
    status.textContent = '';
    disclosure.removeEventListener('toggle', loadProjections);
  } catch (error) {
    status.textContent = 'Could not load the Manila projections. Reopen this card to try again.';
    console.error(error);
  } finally {
    loading = false;
  }
}

function drawProjections(data) {
  const series = pathways.map(pathway => ({ ...pathway, points: data.pathways[pathway.id] }));
  const year = d3.select('#coastal-year');
  const yearLabel = d3.select('#coastal-year-value');
  const svg = d3.select('#coastal-chart');
  const format = value => d3.format('.1~f')(value) + ' cm';
  const rangeLabel = point => d3.format('.1~f')(point.low) + '–' + format(point.high);
  let selected = 'ssp126';

  const x = d3.scaleLinear([2020, 2100], [60, 631]);
  const maximum = d3.max(series.flatMap(run => run.points), point => point.high);
  const y = d3.scaleLinear([0, maximum], [251, 15]).nice(5);
  svg.append('g').attr('class', 'city-grid').attr('transform', 'translate(60,0)')
    .call(d3.axisLeft(y).ticks(5).tickSize(-571).tickFormat(() => ''));
  svg.append('g').attr('class', 'axis').attr('transform', 'translate(60,0)')
    .call(d3.axisLeft(y).ticks(5).tickSizeOuter(0));
  svg.append('g').attr('class', 'axis').attr('transform', 'translate(0,251)')
    .call(d3.axisBottom(x).ticks(4).tickSizeOuter(0).tickFormat(d3.format('d')));
  svg.append('text').attr('class', 'coastal-axis-label').attr('x', 345).attr('y', 295)
    .attr('text-anchor', 'middle').text('Year');

  const ribbon = svg.append('path').attr('opacity', .19);
  const area = d3.area().x(point => x(point.year)).y0(point => y(point.low)).y1(point => y(point.high));
  const line = d3.line().x(point => x(point.year)).y(point => y(point.median));
  const lines = svg.append('g').selectAll('path').data(series).join('path')
    .attr('fill', 'none').attr('stroke', run => run.color)
    .attr('d', run => line(run.points))
    .attr('vector-effect', 'non-scaling-stroke');
  const guide = svg.append('line').attr('class', 'zero-line').attr('y1', 15).attr('y2', 251);
  const dots = svg.append('g').selectAll('circle').data(series).join('circle')
    .attr('fill', run => run.color).attr('stroke', '#fffdf7').attr('stroke-width', 1.2);

  const rows = d3.select('#coastal-pathways').selectAll('div').data(series).join('div');
  const buttons = rows.append('dt').append('button').attr('type', 'button')
    .on('click', (_, run) => { selected = run.id; update(); });
  buttons.append('span').attr('class', 'coastal-swatch').attr('aria-hidden', 'true')
    .style('background', run => run.color);
  buttons.append('span').text(run => run.label);
  const values = rows.append('dd');

  function update() {
    const displayYear = +year.property('value');
    const atYear = run => run.points.find(point => point.year === displayYear);
    const lowEmissions = atYear(series[0]);
    const veryHighEmissions = atYear(series.at(-1));
    const difference = veryHighEmissions.median - lowEmissions.median;
    const active = series.find(run => run.id === selected);

    yearLabel.property('value', displayYear);
    year.attr('aria-valuetext', displayYear);
    d3.select('#coastal-difference').text(format(Math.abs(difference)));
    d3.select('#coastal-difference-label').text(
      (difference >= 0 ? 'Less' : 'More') + ' median rise under SSP1-2.6 than SSP5-8.5 in ' + displayYear
    );
    ribbon.datum(active.points).attr('d', area).attr('fill', active.color);
    lines.attr('stroke-width', run => run.id === selected ? 2.9 : 1.5)
      .attr('opacity', run => run.id === selected ? 1 : .66);
    guide.attr('x1', x(displayYear)).attr('x2', x(displayYear));
    dots.attr('cx', x(displayYear)).attr('cy', run => y(atYear(run).median))
      .attr('r', run => run.id === selected ? 4.4 : 3.1);
    buttons.attr('aria-pressed', run => run.id === selected)
      .attr('aria-label', run => 'Show the range for ' + run.label);
    values.text(run => format(atYear(run).median))
      .append('small').text(run => run.id === selected ? rangeLabel(atYear(run)) : '');
  }

  year.on('input', update);
  update();
  document.querySelector('#coastal-evidence').hidden = false;
}

disclosure.addEventListener('toggle', loadProjections);
if (disclosure.open) loadProjections();
